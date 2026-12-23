import { RefObject } from 'react';

interface UseTimelineSeekProps {
  containerRef: RefObject<HTMLDivElement | null>;
  pxPerSecond: number;
  duration: number;
  onSeek: (time: number) => void;
}

export function useTimelineSeek({
  containerRef,
  pxPerSecond,
  duration,
  onSeek,
}: UseTimelineSeekProps) {
  const handleSeek = (e: React.MouseEvent) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const scrollLeft = containerRef.current.scrollLeft;
    const x = e.clientX - rect.left + scrollLeft;
    const newTime = x / pxPerSecond;
    onSeek(Math.max(0, Math.min(newTime, duration)));
  };

  return { handleSeek };
}
