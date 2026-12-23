import { useEffect, useRef, RefObject } from 'react';
import { VideoClip } from '@/store/useEditorStore';
import { getClipSpeed } from '@/utils/clipTiming';

interface UseVideoSyncProps {
  mediaRef?: RefObject<HTMLMediaElement | null>;
  videoRef?: RefObject<HTMLVideoElement | null>;
  activeClip: VideoClip | undefined | null;
  currentTime: number;
  isPlaying: boolean;
}

export function useVideoSync({
  mediaRef,
  videoRef,
  activeClip,
  currentTime,
  isPlaying,
}: UseVideoSyncProps) {
  const previousCurrentTimeRef = useRef<number | undefined>(undefined);
  const previousClipIdRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const media = mediaRef?.current ?? videoRef?.current;
    if (!media || !activeClip) return;

    const speed = getClipSpeed(activeClip);
    const correctFileTime = activeClip.startOffset + (currentTime - activeClip.startTime) * speed;
    const nextVolume = Math.max(0, Math.min(1, activeClip.volume ?? 1));
    const previousCurrentTime = previousCurrentTimeRef.current;
    const previousClipId = previousClipIdRef.current;
    const clipChanged = previousClipId !== activeClip.id;
    const timeJump = previousCurrentTime === undefined ? 0 : Math.abs(currentTime - previousCurrentTime);
    const shouldSeek = clipChanged || !isPlaying || timeJump > 0.25;

    media.volume = nextVolume;
    media.playbackRate = speed;

    if (shouldSeek && Math.abs(media.currentTime - correctFileTime) > 0.05) {
      media.currentTime = correctFileTime;
    }

    if (isPlaying) {
      if (media.paused) {
        media.play().catch(() => {});
      }
    } else if (!media.paused) {
      media.pause();
    }

    previousCurrentTimeRef.current = currentTime;
    previousClipIdRef.current = activeClip.id;
  }, [activeClip, isPlaying, currentTime, mediaRef, videoRef]);
}
