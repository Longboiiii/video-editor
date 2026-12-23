import { VideoClip } from '@/store/useEditorStore';

interface UseClipDragAndDropProps {
  pxPerSecond: number;
  onUpdateClipPosition: (id: string, newTime: number, newLayer: number) => void;
  onRecalculateDuration: () => void;
  layersCount: number;
}

export function useClipDragAndDrop({
  pxPerSecond,
  onUpdateClipPosition,
  onRecalculateDuration,
  layersCount,
}: UseClipDragAndDropProps) {
  const handleDragStart = (e: React.MouseEvent, clip: VideoClip) => {
    e.stopPropagation();

    const startX = e.clientX;
    const startY = e.clientY;
    const originalStartTime = clip.startTime;
    const originalLayer = clip.layer;

    // Throttle updates using requestAnimationFrame: store latest values and apply once per frame
    let latestTime = originalStartTime;
    let latestLayer = originalLayer;
    let rafId: number | null = null;
    let moved = false;

    const flush = () => {
      if (moved) {
        onUpdateClipPosition(clip.id, latestTime, latestLayer);
        moved = false;
      }
      if (rafId != null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const onMouseMove = (moveEvent: MouseEvent) => {
      const deltaX = moveEvent.clientX - startX;
      const deltaTime = deltaX / pxPerSecond;
      const newTime = Math.max(0, originalStartTime + deltaTime);

      const deltaY = moveEvent.clientY - startY;
      const layerChange = Math.round(deltaY / 60);
      const newLayer = Math.max(0, Math.min(layersCount - 1, originalLayer - layerChange));

      latestTime = newTime;
      latestLayer = newLayer;
      moved = true;

      if (rafId == null) {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          if (moved) {
            onUpdateClipPosition(clip.id, latestTime, latestLayer);
            moved = false;
          }
        });
      }
    };

    const onMouseUp = () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      // ensure final position is applied
      flush();

      onRecalculateDuration();
    };

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  };

  return { handleDragStart };
}
