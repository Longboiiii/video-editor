import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';
import { VideoClip } from '@/store/useEditorStore';
import { DEFAULT_AUDIO_BITRATE, DEFAULT_CANVAS_BASE_SIZE, ExportOptions, FORMAT_INFO, getCanvasDimensionsFromPreset } from './exportOptions';
import { calculateChunks, renderChunk, concatenateChunks } from './chunkRender';
import { buildAtempoFilter, getClipSpeed, getClipTimelineDuration } from './clipTiming';
import { buildClipTransformFilters } from './clipTransform';
import { getClipInputArgs, getClipInputFileName } from './mediaInput';

let ffmpeg: FFmpeg | null = null;
let logHandler: ((e: any) => void) | null = null;
let progressHandler: ((e: any) => void) | null = null;

// Initialize FFmpeg with memory limits
async function initFFmpeg(): Promise<FFmpeg> {
  if (ffmpeg && ffmpeg.loaded) {
    return ffmpeg;
  }

  if (!ffmpeg) ffmpeg = new FFmpeg();

  const baseURL = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/umd';
  await ffmpeg.load({
    coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
    wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm'),
  });

  return ffmpeg;
}

// Clean up FFmpeg and free memory
async function cleanupFFmpeg(): Promise<void> {
  if (!ffmpeg) return;

  try {
    // Remove event listeners
    if (logHandler) ffmpeg.off('log', logHandler);
    if (progressHandler) ffmpeg.off('progress', progressHandler);
    logHandler = null;
    progressHandler = null;

    // Unload to free memory
    if (ffmpeg.loaded) {
      ffmpeg = null;
    }
  } catch (e) {
    // If FFmpeg is stuck, just nullify it
    ffmpeg = null;
  }

  // Force garbage collection hint
  if (typeof gc !== 'undefined') gc();
}

export const renderVideo = async (
  clips: VideoClip[],
  options: ExportOptions,
  onProgress: (p: number) => void
) => {
  // Note: previous heuristic preflight removed — allow export and rely on
  // measured browser memory / user judgement. Keep a duration calc for later.
  const duration = Math.max(...clips.map((c) => c.startTime + getClipTimelineDuration(c)));

  onProgress(0.01); // Signal start

  const ffmpegInstance = await initFFmpeg();

  // Add event handlers
  logHandler = ({ message }: any) => console.log('FFmpeg:', message);
  progressHandler = ({ progress }: any) => onProgress(progress);
  
  ffmpegInstance.on('log', logHandler);
  ffmpegInstance.on('progress', progressHandler);

  const inputFiles: string[] = [];
  let audioInputCount = 0;

  try {
    onProgress(0.05); // 5% - starting

    const sortedClips = [...clips].sort((a, b) => a.layer - b.layer);

    // Write input files
    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i];
      const fileName = getClipInputFileName(clip);
      const fileData = await fetchFile(clip.url);
      await ffmpegInstance.writeFile(fileName, fileData);
      inputFiles.push(fileName);
      
      // Update progress based on file writing
      onProgress(0.05 + (i / clips.length) * 0.15);
    }

    onProgress(0.2); // 20% - files loaded
    const { width, height } = getCanvasDimensionsFromPreset(options.canvasPreset ?? '16:9', DEFAULT_CANVAS_BASE_SIZE);
    const formatInfo = FORMAT_INFO[options.format];
    
    let filterComplex = `color=s=${width}x${height}:d=${duration}:c=black [canvas]; `;
    let currentVideoInput = "canvas";
    let audioLabels = "";

    sortedClips.forEach((clip, i) => {
      const vLabel = `v${i}`;
      const aLabel = `a${i}`;
      const outVLabel = `outv${i}`;
      const speed = getClipSpeed(clip);
      if (clip.mediaType !== 'audio') {
        const transform = buildClipTransformFilters(clip, width, height);

        filterComplex += `[${i}:v] trim=start=${clip.startOffset}:duration=${clip.duration},${transform.filter},setpts=(PTS-STARTPTS)/${speed}+(${clip.startTime}/TB) [${vLabel}]; `;

        filterComplex += `[${currentVideoInput}][${vLabel}] overlay=x=${transform.overlayX}:y=${transform.overlayY}:eof_action=pass [${outVLabel}]; `;
        currentVideoInput = outVLabel;
      }

      if (clip.mediaType !== 'image') {
        const delayMs = Math.floor(clip.startTime * 1000);
        filterComplex += `[${i}:a] ` +
          `atrim=start=${clip.startOffset}:duration=${clip.duration},` +
          `asetpts=PTS-STARTPTS,` +
          `${buildAtempoFilter(speed)},` +
          `adelay=${delayMs}|${delayMs} [${aLabel}]; `;
        
        audioLabels += `[${aLabel}]`;
        audioInputCount += 1;
      }
    });

    if (audioInputCount > 0) {
      filterComplex += `${audioLabels} amix=inputs=${audioInputCount}:duration=longest [outa]`;
    } else {
      filterComplex += `anullsrc=r=44100:cl=stereo,atrim=0:${duration} [outa]`;
    }

    filterComplex = filterComplex.trim().replace(/;$/, '');
    console.debug('[export] filter_complex:', filterComplex);

    // Build codec-specific args
    const codecArgs = getCodecArgs(options);
    
    const outputFile = `output.${formatInfo.ext}`;
    const args = [
      ...sortedClips.flatMap((clip) => getClipInputArgs(clip, getClipInputFileName(clip))),
      '-filter_complex', filterComplex,
      '-map', `[${currentVideoInput}]`, 
      '-map', '[outa]',
      ...codecArgs,
      outputFile,
    ];

    const exitCode = await ffmpegInstance.exec(args);
    if (exitCode !== 0) throw new Error("FFmpeg execution failed");

    onProgress(0.95); // 95% - rendering complete

    const data = await ffmpegInstance.readFile(outputFile);
    const dataCopy = new Uint8Array(data as Uint8Array).slice();

    const blob = new Blob([dataCopy], { type: formatInfo.mimeType });
    
    onProgress(0.98); // 98% - finalizing

    return blob;

  } catch (error) {
    // Re-throw with context
    if (error instanceof Error) {
      throw new Error(`Export failed: ${error.message}`);
    }
    throw error;

  } finally {
    // Cleanup files
    for (const file of inputFiles) {
      try {
        await ffmpegInstance.deleteFile(file);
      } catch (e) {
        console.warn(`Failed to delete ${file}`);
      }
    }

    try {
      await ffmpegInstance.deleteFile(`output.${FORMAT_INFO[options.format].ext}`);
    } catch (e) {
      console.warn('Failed to delete output file');
    }

    onProgress(0.99); // 99% - cleanup complete

    // Unload FFmpeg to free memory after export completes
    await cleanupFFmpeg();
  }
};

/**
 * Render video using segment-based chunking to reduce memory usage.
 * Splits timeline into 30-second chunks, renders each independently,
 * then concatenates the results. Only one chunk is in memory at a time.
 */
export const renderVideoChunked = async (
  clips: VideoClip[],
  options: ExportOptions,
  onProgress: (p: number) => void
) => {
  if (clips.length === 0) {
    throw new Error('No clips to render');
  }

  const duration = Math.max(...clips.map((c) => c.startTime + getClipTimelineDuration(c)));
  const CHUNK_DURATION_SEC = 30; // Render 30-second chunks
  const chunks = calculateChunks(duration, CHUNK_DURATION_SEC);

  onProgress(0.01); // Signal start

  const ffmpegInstance = await initFFmpeg();

  // Add event handlers
  logHandler = ({ message }: any) => console.log('FFmpeg:', message);
  progressHandler = ({ progress }: any) => onProgress(progress);

  ffmpegInstance.on('log', logHandler);
  ffmpegInstance.on('progress', progressHandler);

  try {
    onProgress(0.05); // 5% - starting

    const sortedClips = [...clips].sort((a, b) => a.layer - b.layer);

    // Render each chunk
    for (let chunkIdx = 0; chunkIdx < chunks.length; chunkIdx++) {
      const chunk = chunks[chunkIdx];

      // Find clips that overlap this chunk
      const clipsInChunk = sortedClips.filter(
        (clip) =>
          clip.startTime < chunk.endTime &&
          clip.startTime + getClipTimelineDuration(clip) > chunk.startTime
      );

      console.log(`Rendering chunk ${chunkIdx + 1}/${chunks.length} (${chunk.startTime.toFixed(1)}s - ${chunk.endTime.toFixed(1)}s)`);

      await renderChunk(ffmpegInstance, sortedClips, chunk, options, clipsInChunk);

      // Update progress per chunk
      const chunkProgress = 0.1 + (chunkIdx / chunks.length) * 0.8;
      onProgress(chunkProgress);
    }

    onProgress(0.9); // 90% - all chunks rendered, now concatenating

    // Concatenate all chunks
    const blob = await concatenateChunks(ffmpegInstance, chunks, options);

    onProgress(0.99); // 99% - complete

    return blob;
  } catch (error) {
    // Re-throw with context
    if (error instanceof Error) {
      throw new Error(`Chunked export failed: ${error.message}`);
    }
    throw error;
  } finally {
    onProgress(1.0);
    // Unload FFmpeg to free memory after export completes
    await cleanupFFmpeg();
  }
};

// Helper to generate codec-specific FFmpeg args
function getCodecArgs(options: ExportOptions): string[] {
  const formatInfo = FORMAT_INFO[options.format];
  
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
        '-preset', options.quality === 'veryslow' ? '3' : options.quality === 'slow' ? '2' : '1',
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