import 'dotenv/config';
import { spawn } from 'child_process';
import path from 'path';
import { mkdir, unlink, writeFile } from 'fs/promises';
import { Worker } from 'bullmq';
import ffmpegStatic from 'ffmpeg-static';
import { pool } from './db';
import { RenderJobData } from './queue';
import { DEFAULT_AUDIO_BITRATE, DEFAULT_CANVAS_BASE_SIZE, FORMAT_INFO, getCanvasDimensionsFromPreset } from '@/utils/exportOptions';
import { buildFilterComplex } from './renderFilters';
import { getClipTimelineDuration } from '@/utils/clipTiming';

const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
const rendersDir = path.join(process.cwd(), 'public', 'renders');

function buildCodecArgs(options: RenderJobData['options']) {
  switch (options.format) {
    case 'mp4':
      return [
        '-c:v', 'libx264',
        '-preset', options.quality,
        '-c:a', 'aac',
        '-b:a', `${DEFAULT_AUDIO_BITRATE}k`,
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
      ];
    case 'webm':
      return [
        '-c:v', 'libvpx-vp9',
        '-cpu-used', options.quality === 'ultrafast' ? '8' : options.quality === 'fast' ? '6' : options.quality === 'medium' ? '4' : options.quality === 'slow' ? '2' : '1',
        '-c:a', 'libopus',
        '-b:a', `${DEFAULT_AUDIO_BITRATE}k`,
      ];
    case 'mov':
      return [
        '-c:v', 'libx264',
        '-preset', options.quality,
        '-c:a', 'aac',
        '-b:a', `${DEFAULT_AUDIO_BITRATE}k`,
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
      ];
    default:
      return [];
  }
}

function resolveClipPath(url: string): string {
  if (url.startsWith('/')) {
    return path.join(process.cwd(), 'public', url.replace(/^\//, ''));
  }
  throw new Error(`Unsupported clip URL for server rendering: ${url}`);
}

function parseFfmpegTime(value: string): number {
  const [h, m, s] = value.split(':');
  if (!h || !m || !s) return 0;
  return Number(h) * 3600 + Number(m) * 60 + Number(s);
}

async function renderVideo(jobData: RenderJobData): Promise<string> {
  const { jobId, clips, options } = jobData;
  const sorted = [...clips].sort((a, b) => a.layer - b.layer);
  const duration = Math.max(...sorted.map((c) => c.startTime + getClipTimelineDuration(c)));
  const { width, height } = getCanvasDimensionsFromPreset(options.canvasPreset ?? '16:9', DEFAULT_CANVAS_BASE_SIZE);
  const formatInfo = FORMAT_INFO[options.format as keyof typeof FORMAT_INFO];

  await mkdir(rendersDir, { recursive: true });

  const outputName = `${jobId}.${formatInfo.ext}`;
  const outputPath = path.join(rendersDir, outputName);

  const filterComplex = buildFilterComplex(sorted, duration, width, height);
  const codecArgs = buildCodecArgs(options);

  await writeFile(
    path.join(rendersDir, `${jobId}.debug.txt`),
    [
      `jobId=${jobId}`,
      `canvas=${width}x${height}`,
      `duration=${duration}`,
      `options=${JSON.stringify(options, null, 2)}`,
      '',
      filterComplex,
      '',
    ].join('\n'),
    'utf8'
  );

  const args = [
    '-y',
    ...sorted.flatMap((clip) => ['-i', resolveClipPath(clip.url)]),
    '-filter_complex', filterComplex,
    '-map', '[vout]',
    '-map', '[outa]',
    ...codecArgs,
    outputPath,
  ];

  return new Promise((resolve, reject) => {
    const ffmpegBinary = process.env.FFMPEG_PATH || ffmpegStatic || 'ffmpeg';
    const ffmpeg = spawn(ffmpegBinary, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let currentProgress = 0;
    const stderrChunks: Buffer[] = [];

    ffmpeg.stderr.on('data', async (buffer) => {
      stderrChunks.push(Buffer.from(buffer));
      const text = buffer.toString();
      const match = text.match(/time=(\d{2}:\d{2}:\d{2}\.\d{2})/);
      if (match && duration > 0) {
        const seconds = parseFfmpegTime(match[1]);
        currentProgress = Math.max(1, Math.min(99, Math.round((seconds / duration) * 100)));

        await pool.query(
          'UPDATE render_jobs SET progress = $1, message = $2, updated_at = NOW() WHERE id = $3',
          [currentProgress, 'Rendering', jobId]
        );
      }
    });

    ffmpeg.on('error', (err) => {
      reject(new Error(`FFmpeg error: ${err.message}`));
    });

    ffmpeg.on('close', async (code) => {
      if (code === 0) {
        resolve(outputPath);
      } else {
        const stderr = Buffer.concat(stderrChunks).toString('utf8').trim();
        const details = stderr ? stderr.split(/\r?\n/).slice(-6).join(' | ') : '';
        reject(new Error(details ? `FFmpeg exited with code ${code}: ${details}` : `FFmpeg exited with code ${code}`));
      }
    });
  });
}

async function start() {
  try {
    const worker = new Worker('video-render', async (job) => {
      const jobData = job.data as RenderJobData;
      console.log(`Processing render job: ${jobData.jobId}`);

      try {
        await pool.query(
          'UPDATE render_jobs SET status = $1, message = $2, updated_at = NOW() WHERE id = $3',
          ['processing', 'Rendering started', jobData.jobId]
        );

        const outputPath = await renderVideo(jobData);
        const downloadUrl = `/renders/${path.basename(outputPath)}`;

        await pool.query(
          'UPDATE render_jobs SET status = $1, progress = $2, message = $3, download_url = $4, updated_at = NOW() WHERE id = $5',
          ['completed', 100, 'Completed', downloadUrl, jobData.jobId]
        );

        console.log(`✓ Render job completed: ${jobData.jobId}`);
        return { success: true };
      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : 'Unknown render error';
        console.error(`✗ Render job failed: ${jobData.jobId}`, errorMsg);

        await pool.query(
          'UPDATE render_jobs SET status = $1, message = $2, error = $3, updated_at = NOW() WHERE id = $4',
          ['failed', 'Failed', errorMsg, jobData.jobId]
        );

        throw error;
      }
    }, {
      connection: { url: redisUrl },
      concurrency: 1,
    });

    console.log('\n✓ Render worker started');
    console.log('  Listening for jobs on "video-render" queue\n');

    worker.on('failed', (job, err) => {
      console.error(`Job ${job?.id} failed:`, err?.message);
    });
  } catch (error) {
    console.error('Failed to start worker:', error);
    process.exit(1);
  }
}

start();
