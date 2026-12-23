import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile } from '@ffmpeg/util';
import { VideoClip } from '@/store/useEditorStore';
import { DEFAULT_AUDIO_BITRATE, DEFAULT_CANVAS_BASE_SIZE, ExportOptions, FORMAT_INFO, getCanvasDimensionsFromPreset } from './exportOptions';
import { buildAtempoFilter, getClipSpeed, getClipTimelineDuration } from './clipTiming';
import { buildClipTransformFilters } from './clipTransform';
import { getClipInputArgs, getClipInputFileName } from './mediaInput';

export interface RenderChunk {
  id: number;
  startTime: number;
  endTime: number;
  duration: number;
}

/**
 * Calculate chunk boundaries for segmented rendering.
 * Splits the timeline into fixed-duration segments to keep memory usage low.
 * @param totalDuration Total duration of the video in seconds
 * @param chunkDurationSec Duration of each chunk in seconds (default: 30)
 * @returns Array of chunk definitions
 */
export function calculateChunks(totalDuration: number, chunkDurationSec: number = 30): RenderChunk[] {
  const chunks: RenderChunk[] = [];
  let id = 0;
  let currentTime = 0;

  while (currentTime < totalDuration) {
    const endTime = Math.min(currentTime + chunkDurationSec, totalDuration);
    chunks.push({
      id,
      startTime: currentTime,
      endTime,
      duration: endTime - currentTime,
    });
    currentTime = endTime;
    id++;
  }

  return chunks;
}

/**
 * Build filter_complex for a single chunk that overlays clips within that time range
 */
function buildChunkFilterComplex(
  clips: VideoClip[],
  chunk: RenderChunk,
  width: number,
  height: number
): string {
  // Find clips that overlap with this chunk
  const overlappingClips = clips.filter(
    (clip) =>
      clip.startTime < chunk.endTime &&
      clip.startTime + getClipTimelineDuration(clip) > chunk.startTime
  );

  if (overlappingClips.length === 0) {
    return `color=s=${width}x${height}:d=${chunk.duration}:c=black [vout]; anullsrc=r=44100:cl=stereo,atrim=0:${chunk.duration} [aout]`;
  }

  let filterComplex = `color=s=${width}x${height}:d=${chunk.duration}:c=black [canvas]; `;
  let currentVideoInput = 'canvas';
  let audioLabels = '';
  let audioInputCount = 0;

  overlappingClips.forEach((clip, i) => {
    // Calculate relative times within the chunk
    const clipStartInChunk = Math.max(0, clip.startTime - chunk.startTime);
    const speed = getClipSpeed(clip);

    const vLabel = `v${i}`;
    const aLabel = `a${i}`;
    const outVLabel = `outv${i}`;
    if (clip.mediaType !== 'audio') {
      const transform = buildClipTransformFilters(clip, width, height);

      // Inputs are pre-trimmed in the demux step, so only scale and place them.
      filterComplex += `[${i}:v] ${transform.filter},setpts=(PTS-STARTPTS)/${speed}+(${clipStartInChunk}/TB) [${vLabel}]; `;

      filterComplex += `[${currentVideoInput}][${vLabel}] overlay=x=${transform.overlayX}:y=${transform.overlayY}:eof_action=pass [${outVLabel}]; `;
      currentVideoInput = outVLabel;
    }

    if (clip.mediaType !== 'image') {
      // Audio: delay to align within chunk
      const audioDelayMs = Math.floor(clipStartInChunk * 1000);
      filterComplex += `[${i}:a] asetpts=PTS-STARTPTS,${buildAtempoFilter(speed)},adelay=${audioDelayMs}|${audioDelayMs} [${aLabel}]; `;

      audioLabels += `[${aLabel}]`;
      audioInputCount += 1;
    }
  });

  // Map final video output to [vout]
  filterComplex += `[${currentVideoInput}] format=yuv420p [vout]; `;

  if (audioInputCount > 0) {
    filterComplex += `${audioLabels} amix=inputs=${audioInputCount}:duration=longest [aout]`;
  } else {
    filterComplex += `anullsrc=r=44100:cl=stereo,atrim=0:${chunk.duration} [aout]`;
  }

  return filterComplex;
}

/**
 * Render a single chunk
 */
export async function renderChunk(
  ffmpegInstance: FFmpeg,
  clips: VideoClip[],
  chunk: RenderChunk,
  options: ExportOptions,
  clipsInChunk: VideoClip[]
): Promise<{ videoFile: string; audioFile: string }> {
  const { width, height } = getCanvasDimensionsFromPreset(options.canvasPreset ?? '16:9', DEFAULT_CANVAS_BASE_SIZE);
  const formatInfo = FORMAT_INFO[options.format];

  // Write input files for clips in this chunk
  const inputFiles: string[] = [];
  const inputArgs: string[] = [];
  for (let i = 0; i < clipsInChunk.length; i++) {
    const clip = clipsInChunk[i];
    const fileName = getClipInputFileName(clip, `chunk_${chunk.id}_input`);
    const fileData = await fetchFile(clip.url);
    await ffmpegInstance.writeFile(fileName, fileData);
    inputFiles.push(fileName);

    const overlapStart = Math.max(clip.startTime, chunk.startTime);
    const speed = getClipSpeed(clip);
    const overlapEnd = Math.min(clip.startTime + getClipTimelineDuration(clip), chunk.endTime);
    const sourceSeek = clip.startOffset + Math.max(0, overlapStart - clip.startTime) * speed;
    const sourceDuration = Math.max(0, overlapEnd - overlapStart) * speed;

    if (clip.mediaType === 'image') {
      inputArgs.push(...getClipInputArgs(clip, fileName));
    } else {
      inputArgs.push('-ss', `${sourceSeek}`, '-t', `${sourceDuration}`, ...getClipInputArgs(clip, fileName));
    }
  }

  // Build filter complex for this chunk
  const filterComplex = buildChunkFilterComplex(clipsInChunk, chunk, width, height);

  // Build codec args
  const codecArgs = [
    '-c:v', 'libx264',
    '-preset', options.quality,
    '-pix_fmt', 'yuv420p',
    '-c:a', 'aac',
    '-b:a', `${DEFAULT_AUDIO_BITRATE}k`,
  ];

  // Render video and audio for this chunk
  const videoFile = `chunk_${chunk.id}_video.mp4`;
  const audioFile = `chunk_${chunk.id}_audio.aac`;

  const videoArgs = [
    ...inputArgs,
    '-filter_complex', filterComplex,
    '-map', '[vout]',
    '-map', '[aout]',
    ...codecArgs,
    '-y',
    videoFile,
  ];

  const exitCode = await ffmpegInstance.exec(videoArgs);
  if (exitCode !== 0) {
    throw new Error(`FFmpeg chunk ${chunk.id} rendering failed`);
  }

 

  // Cleanup input files
  for (const file of inputFiles) {
    try {
      await ffmpegInstance.deleteFile(file);
    } catch (e) {
      console.warn(`Failed to delete ${file}`);
    }
  }

 return { videoFile, audioFile: videoFile };
}

/**
 * Concatenate multiple video chunks into a single output file
 */
export async function concatenateChunks(
  ffmpegInstance: FFmpeg,
  chunks: RenderChunk[],
  options: ExportOptions
): Promise<Blob> {
  const formatInfo = FORMAT_INFO[options.format];

  // Create concat demuxer file list
  let concatFileList = '';
  for (const chunk of chunks) {
    concatFileList += `file 'chunk_${chunk.id}_video.mp4'\n`;
  }

  const concatFileName = 'concat_list.txt';
  const concatData = new TextEncoder().encode(concatFileList);
  await ffmpegInstance.writeFile(concatFileName, concatData);

  // Concatenate videos
  const outputFile = `output.${formatInfo.ext}`;
  const concatArgs = [
    '-f', 'concat',
    '-safe', '0',
    '-i', concatFileName,
    '-c', 'copy',
    outputFile,
  ];

  const exitCode = await ffmpegInstance.exec(concatArgs);
  if (exitCode !== 0) {
    throw new Error('Video concatenation failed');
  }

  // Read output
  const data = await ffmpegInstance.readFile(outputFile);
  const dataCopy = new Uint8Array(data as Uint8Array).slice();
  const blob = new Blob([dataCopy], { type: formatInfo.mimeType });

  // Cleanup
  try {
    await ffmpegInstance.deleteFile(concatFileName);
    await ffmpegInstance.deleteFile(outputFile);
    for (const chunk of chunks) {
      await ffmpegInstance.deleteFile(`chunk_${chunk.id}_video.mp4`);
      try {
        await ffmpegInstance.deleteFile(`chunk_${chunk.id}_audio.aac`);
      } catch (e) {
        // audio may not exist
      }
    }
  } catch (e) {
    console.warn('Cleanup warning:', e);
  }

  return blob;
}
