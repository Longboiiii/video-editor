import path from 'path';
import { spawn } from 'child_process';
import { mkdir, writeFile } from 'fs/promises';
import { randomUUID } from 'crypto';
import ffmpegStatic from 'ffmpeg-static';
import { DEFAULT_AUDIO_BITRATE, DEFAULT_CANVAS_BASE_SIZE, FORMAT_INFO, ExportOptions, getCanvasDimensionsFromPreset } from '@/utils/exportOptions';
import { RenderJob, RenderRequestPayload } from '@/types/render';
import { buildFilterComplex } from './renderFilters';
import { getClipTimelineDuration } from '@/utils/clipTiming';
import { getClipInputArgs } from '@/utils/mediaInput';

const jobs = new Map<string, RenderJob>();

function nowIso(): string {
  return new Date().toISOString();
}

function parseFfmpegTimeToSeconds(value: string): number {
  const [h, m, s] = value.split(':');
  if (!h || !m || !s) return 0;
  return Number(h) * 3600 + Number(m) * 60 + Number(s);
}

function resolveClipPath(url: string): string {
  if (url.startsWith('/')) {
    return path.join(process.cwd(), 'public', url.replace(/^\//, ''));
  }
  throw new Error(`Unsupported clip URL for server rendering: ${url}`);
}

function buildCodecArgs(options: ExportOptions): string[] {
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

function updateJob(id: string, patch: Partial<RenderJob>): void {
  const current = jobs.get(id);
  if (!current) return;
  jobs.set(id, {
    ...current,
    ...patch,
    updatedAt: nowIso(),
  });
}

export function createRenderJob(payload: RenderRequestPayload): RenderJob {
  const id = randomUUID();
  const job: RenderJob = {
    id,
    status: 'queued',
    progress: 0,
    createdAt: nowIso(),
    updatedAt: nowIso(),
    options: payload.options,
    message: 'Queued',
  };

  jobs.set(id, job);

  void runRenderJob(id, payload);
  return job;
}

export function getRenderJob(id: string): RenderJob | null {
  return jobs.get(id) ?? null;
}

async function runRenderJob(jobId: string, payload: RenderRequestPayload): Promise<void> {
  try {
    const { clips, options } = payload;
    if (!clips.length) {
      updateJob(jobId, { status: 'failed', error: 'No clips to render', message: 'Failed' });
      return;
    }

    const sorted = [...clips].sort((a, b) => a.layer - b.layer);
    const duration = Math.max(...sorted.map((c) => c.startTime + getClipTimelineDuration(c)));
    const { width, height } = getCanvasDimensionsFromPreset(options.canvasPreset ?? '16:9', DEFAULT_CANVAS_BASE_SIZE);
    const formatInfo = FORMAT_INFO[options.format];

    const rendersDir = path.join(process.cwd(), 'public', 'renders');
    await mkdir(rendersDir, { recursive: true });

    const outputName = `${jobId}.${formatInfo.ext}`;
    const outputPath = path.join(rendersDir, outputName);

    const filterComplex = buildFilterComplex(sorted, duration, width, height);
    console.log('[render] filter_complex:', filterComplex);
    // Compute integer overlay values that FFmpeg will use so we can debug parity
    function rotateBoundsSize(w: number, h: number, deg: number) {
      const rad = (deg * Math.PI) / 180;
      const cw = Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad));
      const ch = Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad));
      return { width: cw, height: ch };
    }

    type ComputedOverlayDebug = {
      clipIndex: number;
      id: string;
      sourceWidth: number;
      sourceHeight: number;
      croppedWidth: number;
      croppedHeight: number;
      rotatedWidth: number;
      rotatedHeight: number;
      overlayW: number;
      overlayH: number;
      overlayX: number;
      overlayY: number;
    };

    const computedOverlays: ComputedOverlayDebug[] = [];
    sorted.forEach((clip, i) => {
      if (clip.mediaType === 'audio') return;
      const sw = clip.sourceWidth ?? 0;
      const sh = clip.sourceHeight ?? 0;
      if (!sw || !sh) return;

      const cropLeft = clip.cropLeft ?? 0;
      const cropRight = clip.cropRight ?? 0;
      const cropTop = clip.cropTop ?? 0;
      const cropBottom = clip.cropBottom ?? 0;
      const scale = (clip.scale ?? 100) / 100;
      const rotation = clip.rotation ?? 0;
      const posX = clip.positionX ?? 50;
      const posY = clip.positionY ?? 50;

      const croppedW = Math.max(2, sw * (1 - cropLeft / 100 - cropRight / 100));
      const croppedH = Math.max(2, sh * (1 - cropTop / 100 - cropBottom / 100));

      const rotated = rotateBoundsSize(croppedW, croppedH, rotation);

      const overlay_w = Math.max(2, Math.floor(rotated.width * scale));
      const overlay_h = Math.max(2, Math.floor(rotated.height * scale));

      const overlay_x = Math.round(width * (posX / 100) - overlay_w / 2 + overlay_w * (cropLeft - cropRight) / 200);
      const overlay_y = Math.round(height * (posY / 100) - overlay_h / 2 + overlay_h * (cropTop - cropBottom) / 200);

      computedOverlays.push({
        clipIndex: i,
        id: clip.id,
        sourceWidth: sw,
        sourceHeight: sh,
        croppedWidth: Math.round(croppedW),
        croppedHeight: Math.round(croppedH),
        rotatedWidth: Math.round(rotated.width),
        rotatedHeight: Math.round(rotated.height),
        overlayW: overlay_w,
        overlayH: overlay_h,
        overlayX: overlay_x,
        overlayY: overlay_y,
      });
    });

    const debugJson = {
      jobId,
      canvas: { width, height },
      duration,
      options,
      filterComplex,
      computedOverlays,
    };

    const debugText = [
      `jobId=${jobId}`,
      `canvas=${width}x${height}`,
      `duration=${duration}`,
      `options=${JSON.stringify(options, null, 2)}`,
      '',
      filterComplex,
      '',
      '# computed overlay values (integers the renderer will use)',
      ...computedOverlays.flatMap((entry) => [
        `clip=${entry.clipIndex} id=${entry.id} source=${entry.sourceWidth}x${entry.sourceHeight} cropped=${entry.croppedWidth}x${entry.croppedHeight} rotated=${entry.rotatedWidth}x${entry.rotatedHeight}`,
        `overlay_w=${entry.overlayW} overlay_h=${entry.overlayH} overlay_x=${entry.overlayX} overlay_y=${entry.overlayY}`,
      ]),
      '',
    ].join('\n');

    await writeFile(path.join(rendersDir, `${jobId}.debug.txt`), debugText, 'utf8');
    await writeFile(path.join(rendersDir, `${jobId}.debug.json`), JSON.stringify(debugJson, null, 2), 'utf8');

    const args = [
      '-y',
      ...sorted.flatMap((clip) => getClipInputArgs(clip, resolveClipPath(clip.url))),
      '-filter_complex', filterComplex,
      '-map', '[vout]',
      '-map', '[outa]',
      ...buildCodecArgs(options),
      outputPath,
    ];

    updateJob(jobId, { status: 'processing', message: 'Rendering', progress: 1 });

    const ffmpegBinary = process.env.FFMPEG_PATH || ffmpegStatic || 'ffmpeg';
    const ffmpeg = spawn(ffmpegBinary, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    const stderrChunks: Buffer[] = [];

    ffmpeg.stderr.on('data', async (buffer) => {
      stderrChunks.push(Buffer.from(buffer));
      const text = buffer.toString();
      const match = text.match(/time=(\d{2}:\d{2}:\d{2}\.\d{2})/);
      if (match && duration > 0) {
        const seconds = parseFfmpegTimeToSeconds(match[1]);
        const progress = Math.max(1, Math.min(99, Math.round((seconds / duration) * 100)));
        updateJob(jobId, { progress, message: 'Rendering' });
      }
    });

    ffmpeg.on('error', (err) => {
      updateJob(jobId, {
        status: 'failed',
        error: `Failed to start ffmpeg: ${err.message}`,
        message: 'Failed',
      });
    });

    ffmpeg.on('close', (code) => {
      if (code === 0) {
        updateJob(jobId, {
          status: 'completed',
          progress: 100,
          message: 'Completed',
          outputPath,
          downloadUrl: `/renders/${outputName}`,
        });
      } else {
        const stderr = Buffer.concat(stderrChunks).toString('utf8').trim();
        const details = stderr ? stderr.split(/\r?\n/).slice(-6).join(' | ') : '';
        updateJob(jobId, {
          status: 'failed',
          message: 'Failed',
          error: details ? `ffmpeg exited with code ${code}: ${details}` : `ffmpeg exited with code ${code}`,
        });
      }
    });
  } catch (error) {
    updateJob(jobId, {
      status: 'failed',
      message: 'Failed',
      error: error instanceof Error ? error.message : 'Unknown render error',
    });
  }
}
