'use client';
import { useRef, useCallback, useState, useEffect } from 'react';
import { useEditorStore } from '@/store/useEditorStore';
import { useTimelineKeyboard } from '@/hooks/useTimelineKeyboard';
import { useClipDragAndDrop } from '@/hooks/useClipDragAndDrop';
import { useTimelineSeek } from '@/hooks/useTimelineSeek';
import { Playhead } from './Playhead';
import { getClipEndTime, getClipSpeed, getClipTimelineDuration } from '@/utils/clipTiming';

const RULER_HEIGHT = 32;
const LAYER_HEIGHT = 56;
const LAYER_GAP = 4;
const TIMELINE_MIN_WIDTH = 1200;
const HANDLE_WIDTH = 8;

type ResizeEdge = 'start' | 'end';

function TimelinePlayheadOverlay({
  pxPerSecond,
  timelineHeight,
}: {
  pxPerSecond: number;
  timelineHeight: number;
}) {
  const currentTime = useEditorStore((state) => state.currentTime);

  return (
    <div className="absolute inset-0 pointer-events-none" style={{ height: timelineHeight }}>
      <Playhead currentTime={currentTime} pxPerSecond={pxPerSecond} />
    </div>
  );
}



export default function Timeline() {
  const { 
    pxPerSecond, selectedClipId, setSelectedClipId, 
    removeClip, 
    setCurrentTime, duration, clips, 
    updateClipPosition, recalculateDuration, layersCount, setPxPerSecond,
    updateClipStartOffset, updateClipDuration,
  } = useEditorStore();

  const containerRef = useRef<HTMLDivElement>(null);
  const [visibleStart, setVisibleStart] = useState(0);
  const [visibleEnd, setVisibleEnd] = useState(() => Math.max(duration, TIMELINE_MIN_WIDTH / pxPerSecond));
  const rafRef = useRef<number | null>(null);
  const layers = Array.from({ length: layersCount }).map((_, i) =>
    layersCount - 1 - i
  );

  useTimelineKeyboard({
    selectedClipId,
    onDeleteClip: removeClip,
  });

  const { handleDragStart } = useClipDragAndDrop({
    pxPerSecond,
    onUpdateClipPosition: updateClipPosition,
    onRecalculateDuration: recalculateDuration,
    layersCount,
  });

  const handleResizeStart = useCallback((e: React.MouseEvent, clip: typeof clips[number], edge: ResizeEdge) => {
    e.stopPropagation();
    e.preventDefault();

    const startX = e.clientX;
    const originalStartOffset = clip.startOffset;
    const speed = getClipSpeed(clip);

    const onMouseMove = (moveEvent: MouseEvent) => {
      const deltaSeconds = (moveEvent.clientX - startX) / pxPerSecond;

      if (edge === 'start') {
        const nextStartOffset = Math.max(0, originalStartOffset + deltaSeconds * speed);
        updateClipStartOffset(clip.id, nextStartOffset);
        return;
      }

      const nextTimelineDuration = Math.max(0.1, getClipTimelineDuration(clip) + deltaSeconds);
      const nextDuration = Math.max(0.1, nextTimelineDuration * speed);
      updateClipDuration(clip.id, nextDuration);
    };

    const onMouseUp = () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      recalculateDuration();
    };

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  }, [pxPerSecond, recalculateDuration, updateClipDuration, updateClipStartOffset]);

  const { handleSeek } = useTimelineSeek({
    containerRef,
    pxPerSecond,
    duration,
    onSeek: setCurrentTime,
  });

  const timelineWidth = Math.max(duration * pxPerSecond, TIMELINE_MIN_WIDTH);
  const rowHeight = LAYER_HEIGHT + LAYER_GAP;
  const tracksHeight = rowHeight * layers.length;
  const timelineHeight = RULER_HEIGHT + tracksHeight;

  // visible range handling (viewport culling)
  const updateVisibleRange = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const scrollLeft = el.scrollLeft;
    const width = el.clientWidth || 1;
    const start = scrollLeft / pxPerSecond;
    const end = (scrollLeft + width) / pxPerSecond;
    setVisibleStart(Math.max(0, start));
    setVisibleEnd(Math.min(duration, end));
  }, [pxPerSecond, duration]);

  const handleScroll = useCallback(() => {
    if (rafRef.current != null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      updateVisibleRange();
    });
  }, [updateVisibleRange]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    updateVisibleRange();
    el.addEventListener('scroll', handleScroll, { passive: true });
    const ro = new ResizeObserver(() => updateVisibleRange());
    ro.observe(el);
    return () => {
      el.removeEventListener('scroll', handleScroll as any);
      ro.disconnect();
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [handleScroll, updateVisibleRange]);

  // Alt+wheel zoom (non-passive listener to allow preventDefault)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      if (!e.altKey) return;
      // Alt held: prevent vertical scroll and perform centered zoom
      e.preventDefault();
      const delta = e.deltaY;

      // reduce sensitivity and clamp factor to avoid huge jumps
      const rawFactor = Math.exp(-delta * 0.001);
      const factor = Math.max(0.5, Math.min(2, rawFactor));

      const minPx = 0.5;
      const maxPx = 400;
      const newPx = Math.max(minPx, Math.min(maxPx, pxPerSecond * factor));

      const rect = el.getBoundingClientRect();
      const cursorOffsetX = e.clientX - rect.left;
      const prevScrollLeft = el.scrollLeft;
      const cursorGlobalX = prevScrollLeft + cursorOffsetX;
      const timeAtCursor = cursorGlobalX / pxPerSecond;

      setPxPerSecond(newPx);

      // Adjust scrollLeft so the same time stays under the cursor; clamp to max scroll
      requestAnimationFrame(() => {
        const desired = Math.max(0, timeAtCursor * newPx - cursorOffsetX);
        const maxScroll = Math.max(0, duration * newPx - el.clientWidth);
        const newScrollLeft = Math.min(desired, maxScroll);
        el.scrollLeft = newScrollLeft;
        updateVisibleRange();
      });
    };

    el.addEventListener('wheel', onWheel as EventListener, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel as any);
    };
  }, [pxPerSecond, setPxPerSecond, updateVisibleRange]);

  return (
    <div
      ref={containerRef}
      className="relative h-full bg-zinc-950 overflow-x-auto overflow-y-auto border-t border-zinc-800"
    >
      <div style={{ position: 'relative', width: timelineWidth, minHeight: timelineHeight }}>
        {/* Sticky ruler svg */}
        <div style={{ position: 'sticky', top: 0, zIndex: 20 }}>
          <svg
            width={timelineWidth}
            height={RULER_HEIGHT}
            className="block"
            onMouseDown={(e) => {
              handleSeek(e as unknown as React.MouseEvent);
            }}
          >
            <rect x="0" y="0" width={timelineWidth} height={RULER_HEIGHT} fill="rgba(24,24,27,0.7)" />

            {
              (() => {
                // Choose a "nice" major tick step in seconds based on pxPerSecond
                const niceSteps = [
                  0.001, 0.002, 0.005,
                  0.01, 0.02, 0.05,
                  0.1, 0.2, 0.5,
                  1, 2, 5,
                  10, 30, 60, 120, 300,
                ];
                const minTickPx = 60; // desired pixel spacing for major ticks
                let majorStep = niceSteps[niceSteps.length - 1];
                for (const s of niceSteps) {
                  if (s * pxPerSecond >= minTickPx) {
                    majorStep = s;
                    break;
                  }
                }

                // Determine minor subdivisions so minor tick spacing ~20px
                const minorDesiredPx = 20;
                const majorPx = majorStep * pxPerSecond;
                const minorPerMajor = Math.max(1, Math.floor(majorPx / minorDesiredPx));
                const minorStep = majorStep / minorPerMajor;

                const labelMinPx = 100; // minimum px between labels (major labels)
                const labelEvery = Math.max(1, Math.round(labelMinPx / (majorStep * pxPerSecond)));

                // compute start/end minor index based on visible range to avoid generating all ticks
                const startIndex = Math.max(0, Math.floor(visibleStart / minorStep) - 1);
                const endIndex = Math.ceil(visibleEnd / minorStep) + 1;

                const nodes: React.ReactNode[] = [];
                let majorIndex = Math.floor(startIndex / minorPerMajor);
                let lastLabel: string | null = null;
                for (let i = startIndex; i <= endIndex; i++) {
                  const t = i * minorStep;
                  const x = t * pxPerSecond;
                  const isMajor = i % minorPerMajor === 0;
                  const tickHeight = isMajor ? 12 : 6;

                  let label: string | null = null;
                  if (isMajor && (majorIndex % labelEvery === 0)) {
                    // decimals for fractional display based on minorStep
                    const decimals = Math.max(0, Math.min(3, Math.ceil(-Math.log10(minorStep))));
                    // Format label: use HH:MM:SS / MM:SS(.sss) / Ns(.sss) / ms
                    if (t >= 3600) {
                      const hh = Math.floor(t / 3600);
                      const mm = Math.floor((t % 3600) / 60).toString().padStart(2, '0');
                      const ss = Math.floor(t % 60).toString().padStart(2, '0');
                      label = `${hh}:${mm}:${ss}`;
                    } else if (t >= 60) {
                      const mm = Math.floor(t / 60);
                      const sec = t % 60;
                      if (minorStep < 1) {
                        const secondsStr = sec.toFixed(decimals).padStart(2 + (decimals ? 1 + decimals : 0), '0');
                        label = `${mm}:${secondsStr}`;
                      } else {
                        const ss = Math.floor(sec).toString().padStart(2, '0');
                        label = `${mm}:${ss}`;
                      }
                    } else if (t >= 1) {
                      // show fractional seconds when zoomed in: e.g. 1.25s
                      if (minorStep < 1) {
                        label = `${t.toFixed(decimals)}s`;
                      } else {
                        label = `${Math.round(t)}s`;
                      }
                    } else {
                      // sub-second: show ms (e.g., 250ms)
                      label = `${Math.round(t * 1000)}ms`;
                    }
                    // suppress duplicate labels (e.g., many ticks within same second)
                    if (label === lastLabel) label = null;
                  }

                  nodes.push(
                    <g key={`tick-${i}`}>
                      <line
                        x1={x}
                        y1={RULER_HEIGHT - tickHeight}
                        x2={x}
                        y2={RULER_HEIGHT}
                        stroke="#3f3f46"
                        strokeWidth={1}
                      />
                      {label && (
                        <text
                          x={x + 4}
                          y={RULER_HEIGHT - 2}
                          fill="#71717a"
                          fontSize="10"
                          fontFamily="monospace"
                        >
                          {label}
                        </text>
                      )}
                    </g>
                  );

                  if (isMajor) {
                    majorIndex++;
                    if (label) lastLabel = label;
                  }
                }

                return nodes;
              })()
            }
          </svg>
        </div>

        {/* Tracks svg (scrollable under the sticky ruler) */}
        <svg
          width={timelineWidth}
          height={tracksHeight}
          className="block"
          onMouseDown={(e) => {
            handleSeek(e as unknown as React.MouseEvent);
          }}
        >
          <rect x="0" y="0" width={timelineWidth} height={tracksHeight} fill="#09090b" />

          {layers.map((layerIndex, rowIndex) => {
            const layerY = rowIndex * rowHeight;

            return (
              <g key={layerIndex}>
                <rect
                  x="0"
                  y={layerY}
                  width={timelineWidth}
                  height={LAYER_HEIGHT}
                  fill={rowIndex % 2 === 0 ? 'rgba(39,39,42,0.25)' : 'rgba(39,39,42,0.15)'}
                  stroke="#27272a"
                  strokeWidth={1}
                />
                <text
                  x={8}
                  y={layerY + 12}
                  fill="#52525b"
                  fontSize="9"
                  fontWeight="700"
                  textAnchor="start"
                  fontFamily="monospace"
                >
                  L-{layerIndex}
                </text>

                {clips
                  .filter((clip) =>
                    clip.layer === layerIndex &&
                    getClipEndTime(clip) >= visibleStart &&
                    clip.startTime <= visibleEnd
                  )
                  .map((clip) => {
                    const clipX = clip.startTime * pxPerSecond;
                    const clipWidth = Math.max(12, getClipTimelineDuration(clip) * pxPerSecond);
                    const isAudioClip = clip.mediaType === 'audio';
                    const clipHeight = isAudioClip ? 24 : LAYER_HEIGHT - 6;
                    const clipOffsetY = isAudioClip ? Math.floor((LAYER_HEIGHT - 6 - clipHeight) / 2) : 0;
                    const clipSelected = selectedClipId === clip.id;
                    const clipFill = isAudioClip
                      ? (clipSelected ? '#f59e0b' : '#a16207')
                      : (clipSelected ? '#3b82f6' : '#3f3f46');
                    const clipStroke = clipSelected ? '#ffffff' : '#52525b';
                    const textFill = clipSelected ? '#ffffff' : '#d4d4d8';
                    const speed = getClipSpeed(clip);
                    const hasResizeRoom = clipWidth > 28;

                    return (
                      <g
                        key={clip.id}
                        transform={`translate(${clipX}, ${layerY + 3})`}
                        onMouseDown={(e) => handleDragStart(e as unknown as React.MouseEvent, clip)}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedClipId(clip.id);
                        }}
                        className="cursor-move"
                      >
                        <rect
                          x={0}
                          y={clipOffsetY}
                          width={clipWidth}
                          height={clipHeight}
                          rx={6}
                          fill={clipFill}
                          stroke={clipStroke}
                          strokeWidth={1}
                        />
                        <text
                          x={10}
                          y={clipOffsetY + clipHeight / 2 + 4}
                          fill={textFill}
                          fontSize="11"
                          fontWeight="500"
                          fontFamily="inherit"
                        >
                          {clip.name}
                        </text>
                        {speed !== 1 ? (
                          <text
                            x={10}
                            y={clipOffsetY + clipHeight / 2 + 18}
                            fill={textFill}
                            fontSize="9"
                            fontFamily="monospace"
                            opacity={0.8}
                          >
                            {speed.toFixed(2).replace(/\.00$/, '')}x
                          </text>
                        ) : null}

                        {isAudioClip ? (
                          <text
                            x={clipWidth - 10}
                            y={clipOffsetY + 14}
                            fill={textFill}
                            fontSize="8"
                            fontWeight="700"
                            textAnchor="end"
                            fontFamily="monospace"
                            opacity={0.9}
                          >
                            AUDIO
                          </text>
                        ) : null}

                        {hasResizeRoom ? (
                          <g>
                            <rect
                              data-testid={`clip-resize-start-${clip.id}`}
                              x={0}
                              y={clipOffsetY}
                              width={HANDLE_WIDTH}
                              height={clipHeight}
                              rx={6}
                              fill="rgba(255,255,255,0.08)"
                              className="cursor-ew-resize"
                              onMouseDown={(e) => handleResizeStart(e as unknown as React.MouseEvent, clip, 'start')}
                            />
                            <rect
                              data-testid={`clip-resize-end-${clip.id}`}
                              x={clipWidth - HANDLE_WIDTH}
                              y={clipOffsetY}
                              width={HANDLE_WIDTH}
                              height={clipHeight}
                              rx={6}
                              fill="rgba(255,255,255,0.08)"
                              className="cursor-ew-resize"
                              onMouseDown={(e) => handleResizeStart(e as unknown as React.MouseEvent, clip, 'end')}
                            />
                          </g>
                        ) : null}
                      </g>
                    );
                  })}
              </g>
            );
          })}
        </svg>

        <TimelinePlayheadOverlay pxPerSecond={pxPerSecond} timelineHeight={timelineHeight} />
      </div>

    </div>
  );
}
