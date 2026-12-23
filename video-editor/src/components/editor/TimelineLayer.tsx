import { VideoClip } from '@/store/useEditorStore';
import { ClipElement } from './ClipElement';

interface TimelineLayerProps {
  layerIndex: number;
  clips: VideoClip[];
  selectedClipId: string | null;
  pxPerSecond: number;
  onSelectClip: (id: string) => void;
  onDragStart: (e: React.MouseEvent, clip: VideoClip) => void;
  onLayerClick: (e: React.MouseEvent) => void;
}

export function TimelineLayer({
  layerIndex,
  clips,
  selectedClipId,
  pxPerSecond,
  onSelectClip,
  onDragStart,
  onLayerClick,
}: TimelineLayerProps) {
  const layerClips = clips.filter((c) => c.layer === layerIndex);

  return (
    <div
      className="relative h-14 w-full bg-zinc-800/20 rounded border border-zinc-800/40 group hover:bg-zinc-800/30 transition-colors"
      onMouseDown={onLayerClick}
    >
      <div className="absolute left-2 top-1 text-[9px] text-zinc-600 font-bold uppercase tracking-widest pointer-events-none">
        L-{layerIndex}
      </div>

      {layerClips.map((clip) => (
        <ClipElement
          key={clip.id}
          clip={clip}
          isSelected={selectedClipId === clip.id}
          pxPerSecond={pxPerSecond}
          onSelect={() => onSelectClip(clip.id)}
          onDragStart={(e) => onDragStart(e, clip)}
        />
      ))}
    </div>
  );
}
