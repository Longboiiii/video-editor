interface TimelineRulerProps {
  duration: number;
  pxPerSecond: number;
}

export function TimelineRuler({ duration, pxPerSecond }: TimelineRulerProps) {
  return (
    <div className="h-8 border-b border-zinc-800 bg-zinc-900/50 sticky top-0 z-40 pointer-events-none">
      {[...Array(Math.ceil(duration))].map((_, i) => (
        <div
          key={i}
          className="absolute border-l border-zinc-700 h-3 bottom-0 text-[10px] text-zinc-500 pl-1"
          style={{ left: i * pxPerSecond }}
        >
          {i}s
        </div>
      ))}
    </div>
  );
}
