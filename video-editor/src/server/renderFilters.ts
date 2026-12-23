import { RenderClip } from '@/types/render';
import { buildAtempoFilter, getClipSpeed } from '@/utils/clipTiming';
import { buildClipTransformFilters } from '@/utils/clipTransform';
import { hasAudioTrack } from '@/utils/videoUtils';

export function buildFilterComplex(
  clips: RenderClip[],
  duration: number,
  width: number,
  height: number
): string {
  let filterComplex = `color=s=${width}x${height}:d=${duration}:c=black [canvas]; `;
  let currentVideoInput = 'canvas';
  let audioLabels = '';
  let audioInputCount = 0;

  clips.forEach((clip, i) => {
    const aLabel = `a${i}`;
    const volume = clip.volume ?? 1;
    const speed = getClipSpeed(clip);
    const isAudioOnly = clip.mediaType === 'audio';

    if (!isAudioOnly) {
      const vLabel = `v${i}`;
      const outVLabel = `outv${i}`;
      const transform = buildClipTransformFilters(clip, width, height);

      filterComplex += `[${i}:v] trim=start=${clip.startOffset}:duration=${clip.duration},${transform.filter},setpts=(PTS-STARTPTS)/${speed}+(${clip.startTime}/TB) [${vLabel}]; `;

      filterComplex += `[${currentVideoInput}][${vLabel}] overlay=x=${transform.overlayX}:y=${transform.overlayY}:eof_action=pass [${outVLabel}]; `;
      currentVideoInput = outVLabel;
    }

    if (hasAudioTrack(clip) || isAudioOnly) {
      const delayMs = Math.floor(clip.startTime * 1000);
      filterComplex += `[${i}:a] ` +
        `atrim=start=${clip.startOffset}:duration=${clip.duration},` +
        `asetpts=PTS-STARTPTS,` +
        `${buildAtempoFilter(speed)},` +
        `volume=${volume},` +
        `adelay=${delayMs}|${delayMs} [${aLabel}]; `;

      audioLabels += `[${aLabel}]`;
      audioInputCount += 1;
    }
  });

  filterComplex += `[${currentVideoInput}] format=yuv420p [vout]; `;

  if (audioInputCount > 0) {
    filterComplex += `${audioLabels} amix=inputs=${audioInputCount}:duration=longest [outa]`;
  } else {
    filterComplex += `anullsrc=r=44100:cl=stereo,atrim=0:${duration} [outa]`;
  }

  return filterComplex.trim().replace(/;$/, '');
}
