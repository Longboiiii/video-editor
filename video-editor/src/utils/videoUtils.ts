import { VideoClip } from '@/store/useEditorStore';
import { getClipEndTime } from '@/utils/clipTiming';

export const isAudioClip = (clip: Pick<VideoClip, 'mediaType'>): boolean => clip.mediaType === 'audio';
export const isImageClip = (clip: Pick<VideoClip, 'mediaType'>): boolean => clip.mediaType === 'image';
export const hasAudioTrack = (clip: Pick<VideoClip, 'mediaType'>): boolean => clip.mediaType !== 'audio' && clip.mediaType !== 'image';

export const getActiveClips = (clips: VideoClip[], currentTime: number): VideoClip[] => {
  return clips
    .filter((c) => currentTime >= c.startTime && currentTime <= getClipEndTime(c))
    .sort((a, b) => a.layer - b.layer);
};

export const getActiveClip = (clips: VideoClip[], currentTime: number): VideoClip | undefined => {
  const activeClips = getActiveClips(clips, currentTime);
  return activeClips[activeClips.length - 1];
};