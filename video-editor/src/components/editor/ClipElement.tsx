import { VideoClip } from '@/store/useEditorStore';

interface ClipElementProps {
  clip: VideoClip;
  isSelected: boolean;
  pxPerSecond: number;
  onSelect: () => void;
  onDragStart: (e: React.MouseEvent) => void;
}

export function ClipElement({
  clip,
  isSelected,
  pxPerSecond,
  onSelect,
  onDragStart,
}: ClipElementProps) {
  return (
    <div
      onMouseDown={onDragStart}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      className={`absolute h-full rounded border flex items-center px-2 text-[11px] font-medium transition-all cursor-move overflow-hidden select-none ${
        isSelected
          ? 'bg-blue-500 border-white ring-2 ring-blue-400/50 z-30 shadow-lg shadow-blue-500/20'
          : 'bg-zinc-700 border-zinc-600 text-zinc-300 z-20 hover:bg-zinc-600'
      }`}
      style={{
        left: clip.startTime * pxPerSecond,
        width: clip.duration * pxPerSecond,
      }}
    >
      <span className="truncate">{clip.name}</span>
    </div>
  );
}
