'use client';

import { useEffect } from 'react';
import { X } from 'lucide-react';
import { useEditorStore } from '@/store/useEditorStore';
import { CANVAS_PRESET_INFO, type CanvasPreset, getCanvasDimensionsFromPreset } from '@/utils/exportOptions';

interface CanvasModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const PRESETS: CanvasPreset[] = ['1:1', '3:4', '4:3', '16:9', '9:16', '21:9'];

const PREVIEW_BOX = {
  width: 140,
  height: 84,
};

function getPreviewFrameStyle(ratio: number): React.CSSProperties {
  const boxRatio = PREVIEW_BOX.width / PREVIEW_BOX.height;

  if (ratio >= boxRatio) {
    return {
      width: `${PREVIEW_BOX.width}px`,
      height: `${Math.round(PREVIEW_BOX.width / ratio)}px`,
    };
  }

  return {
    width: `${Math.round(PREVIEW_BOX.height * ratio)}px`,
    height: `${PREVIEW_BOX.height}px`,
  };
}

export default function CanvasModal({ isOpen, onClose }: CanvasModalProps) {
  const { canvasPreset, setCanvasPreset } = useEditorStore();

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[5000] flex items-center justify-center bg-black/60 p-3 sm:p-4"
      onMouseDown={onClose}
      role="presentation"
    >
      <div
        className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950 shadow-2xl"
        onMouseDown={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Project canvas settings"
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-zinc-500">Project canvas</p>
            <h2 className="text-lg font-semibold text-white">Choose aspect ratio</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-2 text-zinc-400 transition-colors hover:bg-zinc-900 hover:text-white"
            aria-label="Close canvas settings"
          >
            <X size={18} />
          </button>
        </div>

        <div className="grid flex-1 gap-3 overflow-y-auto p-4 sm:grid-cols-2 sm:p-5">
          {PRESETS.map((preset) => {
            const info = CANVAS_PRESET_INFO[preset];
            const { width, height } = getCanvasDimensionsFromPreset(preset);
            const isSelected = canvasPreset === preset;

            return (
              <button
                key={preset}
                type="button"
                onClick={() => setCanvasPreset(preset)}
                className={[
                  'rounded-xl border p-4 text-left transition-all',
                  isSelected
                    ? 'border-blue-500 bg-blue-500/10 ring-1 ring-blue-500/40'
                    : 'border-zinc-800 bg-zinc-900/60 hover:border-zinc-700 hover:bg-zinc-900',
                ].join(' ')}
              >
                <div className="mb-2 flex h-24 items-center justify-center overflow-hidden rounded-lg border border-zinc-800 bg-black/70">
                  <div
                    className="relative overflow-hidden rounded-md border border-zinc-700 bg-black shadow-inner"
                    style={getPreviewFrameStyle(info.ratio)}
                  >
                    <div className="absolute inset-0 bg-gradient-to-br from-sky-500/25 via-zinc-900 to-amber-500/15" />
                    <div className="absolute inset-2 rounded border border-white/10" />
                  </div>
                </div>
                  <div className="flex items-center justify-between gap-2">
                  <div>
                      <p className="text-sm font-semibold text-white">{info.label}</p>
                    <p className="text-xs text-zinc-500">{preset}</p>
                  </div>
                  <div className="text-right text-xs text-zinc-400">
                    <p className="font-mono">{width}x{height}</p>
                    {isSelected ? <p className="text-blue-300">Selected</p> : null}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="border-t border-zinc-800 px-4 py-3 text-xs text-zinc-500 sm:px-5">
          The canvas ratio controls the preview frame and render output dimensions.
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-zinc-800 px-4 py-3 sm:px-5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-200 transition-colors hover:bg-zinc-900"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}