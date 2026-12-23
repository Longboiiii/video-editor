import { startTransition, useEffect, useRef } from 'react';

const PLAYBACK_UPDATE_INTERVAL_MS = 1000 / 30;

interface UsePlaybackAnimationProps {
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  onTimeUpdate: (time: number) => void;
  onPlaybackEnd: () => void;
}

export function usePlaybackAnimation({
  isPlaying,
  currentTime,
  duration,
  onTimeUpdate,
  onPlaybackEnd,
}: UsePlaybackAnimationProps) {
  const requestRef = useRef<number>(undefined);
  const lastTimeRef = useRef<number>(undefined);
  const playheadTimeRef = useRef(currentTime);
  const durationRef = useRef(duration);
  const isPlayingRef = useRef(isPlaying);
  const onTimeUpdateRef = useRef(onTimeUpdate);
  const onPlaybackEndRef = useRef(onPlaybackEnd);
  const elapsedSinceCommitRef = useRef(0);

  useEffect(() => {
    playheadTimeRef.current = currentTime;
    elapsedSinceCommitRef.current = 0;
  }, [currentTime]);

  useEffect(() => {
    durationRef.current = duration;
  }, [duration]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
    lastTimeRef.current = undefined;
  }, [isPlaying]);

  useEffect(() => {
    onTimeUpdateRef.current = onTimeUpdate;
  }, [onTimeUpdate]);

  useEffect(() => {
    onPlaybackEndRef.current = onPlaybackEnd;
  }, [onPlaybackEnd]);

  const animate = (time: number) => {
    if (lastTimeRef.current !== undefined && isPlayingRef.current) {
      const deltaTimeMs = time - lastTimeRef.current;
      elapsedSinceCommitRef.current += deltaTimeMs;
      playheadTimeRef.current += deltaTimeMs / 1000;
      const nextTime = playheadTimeRef.current;

      if (nextTime >= durationRef.current) {
        onPlaybackEndRef.current();
      } else {
        if (elapsedSinceCommitRef.current >= PLAYBACK_UPDATE_INTERVAL_MS) {
          elapsedSinceCommitRef.current = 0;
          startTransition(() => {
            onTimeUpdateRef.current(nextTime);
          });
        }
      }
    }
    lastTimeRef.current = time;
    requestRef.current = requestAnimationFrame(animate);
  };

  useEffect(() => {
    requestRef.current = requestAnimationFrame(animate);
    return () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  }, []);
}
