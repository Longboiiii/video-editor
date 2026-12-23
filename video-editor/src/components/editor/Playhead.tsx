interface PlayheadProps {
  currentTime: number;
  pxPerSecond: number;
}

export function Playhead({ currentTime, pxPerSecond }: PlayheadProps) {
  return (
    <div
      className="absolute top-0 bottom-0 w-px bg-red-500 z-50 pointer-events-none"
      style={{ left: currentTime * pxPerSecond }}
    >
      <div className="w-3 h-3 bg-red-500 rounded-full -ml-1.5 shadow-md shadow-red-900/50" />
    </div>
  );
}
