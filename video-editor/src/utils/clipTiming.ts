import type { VideoClip } from '@/store/useEditorStore';

export const DEFAULT_CLIP_SPEED = 1;
export const MIN_CLIP_SPEED = 0.25;
export const MAX_CLIP_SPEED = 4;
export const MIN_CLIP_DURATION = 0.1;

const clamp = (value: number, min: number, max: number): number => {
  return Math.max(min, Math.min(max, value));
};

export function getClipSpeed(clip: Pick<VideoClip, 'speed'>): number {
  return clip.speed ?? DEFAULT_CLIP_SPEED;
}

export function getClipSourceDuration(clip: Pick<VideoClip, 'duration' | 'sourceDuration'>): number {
  return clip.sourceDuration ?? clip.duration;
}

export function getClipTimelineDuration(clip: Pick<VideoClip, 'duration' | 'sourceDuration' | 'speed'>): number {
  const speed = getClipSpeed(clip);
  return clip.duration / speed;
}

export function getClipEndTime(clip: Pick<VideoClip, 'startTime' | 'duration' | 'sourceDuration' | 'speed'>): number {
  return clip.startTime + getClipTimelineDuration(clip);
}

export function clampClipStartOffset(clip: Pick<VideoClip, 'duration' | 'sourceDuration'>, startOffset: number): number {
  const sourceDuration = getClipSourceDuration(clip);
  const maxStartOffset = Math.max(0, sourceDuration - MIN_CLIP_DURATION);
  return clamp(startOffset, 0, maxStartOffset);
}

export function clampClipDuration(clip: Pick<VideoClip, 'duration' | 'startOffset' | 'sourceDuration' | 'mediaType'>, duration: number): number {
  if (clip.mediaType === 'image') {
    return Math.max(MIN_CLIP_DURATION, duration);
  }

  const sourceDuration = getClipSourceDuration(clip);
  const maxDuration = Math.max(MIN_CLIP_DURATION, sourceDuration - clip.startOffset);
  return clamp(duration, MIN_CLIP_DURATION, maxDuration);
}

export function clampClipSpeed(speed: number): number {
  return clamp(speed, MIN_CLIP_SPEED, MAX_CLIP_SPEED);
}

export function buildAtempoFilter(speed: number): string {
  if (speed <= 0 || speed === 1) {
    return 'atempo=1';
  }

  const filters: string[] = [];
  let remaining = speed;

  while (remaining > 2) {
    filters.push('atempo=2');
    remaining /= 2;
  }

  while (remaining < 0.5) {
    filters.push('atempo=0.5');
    remaining /= 0.5;
  }

  const finalValue = Number(remaining.toFixed(6));
  filters.push(`atempo=${finalValue}`);

  return filters.join(',');
}