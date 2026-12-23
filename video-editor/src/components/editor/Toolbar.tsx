'use client';
import { useState } from 'react';
import { useEditorStore } from '@/store/useEditorStore';
import { getActiveClip } from '@/utils/videoUtils';
import { Play, Pause, RotateCcw, Scissors, ZoomIn, ZoomOut, Monitor } from 'lucide-react';
import ExportButton from './exportButton';
import CanvasModal from './CanvasModal';

export default function Toolbar() {
  const [canvasModalOpen, setCanvasModalOpen] = useState(false);
  const { 
    pxPerSecond, setPxPerSecond, isPlaying, togglePlay,
    setCurrentTime, clips, currentTime, splitClip,
    selectedClipId,
    layersCount, addLayer, removeLayer,
  } = useEditorStore();

  const handleSplit = () => {
    const selectedClip = clips.find(c => c.id === selectedClipId);
    
    const isOverSelected = selectedClip && 
      currentTime >= selectedClip.startTime && 
      currentTime <= selectedClip.startTime + selectedClip.duration;

    if (isOverSelected) splitClip(selectedClip.id, currentTime);
  }

  const hasClips = clips.length > 0;

  return (
    <div className="flex items-center justify-between w-full px-4 h-full">
      <div className="flex items-center gap-2">
        <button
          onClick={togglePlay}
          disabled={!hasClips}
          className="p-2 hover:bg-zinc-800 rounded-lg transition-colors disabled:opacity-30"
          title={isPlaying ? "Pause" : "Play"}
        >
          {isPlaying ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
        </button>

        <button
          onClick={() => setCurrentTime(0)}
          disabled={!hasClips}
          className="p-2 hover:bg-zinc-800 rounded-lg transition-colors disabled:opacity-30"
          title="At start"
        >
          <RotateCcw size={20} />
        </button>

        <div className="w-px h-6 bg-zinc-800 mx-2" />

        <button
          onClick={() => setCanvasModalOpen(true)}
          className="p-2 hover:bg-zinc-800 rounded-lg transition-colors"
          title="Project canvas"
        >
          <Monitor size={18} />
        </button>

        <div className="flex items-center gap-2">
          <button
            onClick={addLayer}
            className="p-2 hover:bg-zinc-800 rounded-lg transition-colors"
            title="Add layer"
          >
            +
          </button>
          <button
            onClick={removeLayer}
            disabled={layersCount <= 1}
            className="p-2 hover:bg-zinc-800 rounded-lg transition-colors disabled:opacity-30"
            title="Remove layer"
          >
            -
          </button>
          <span className="text-[11px] text-zinc-400 font-mono ml-1">L:{layersCount}</span>
        </div>

        <button
          onClick={handleSplit}
          disabled={!hasClips}
          className="flex items-center gap-2 px-3 py-1.5 hover:bg-zinc-800 rounded-lg transition-colors disabled:opacity-30 text-sm font-medium"
          title="Cut"
        >
          <Scissors size={18} />
          <span className="hidden sm:inline">Cut</span>
        </button>
      </div>

      <CanvasModal
        isOpen={canvasModalOpen}
        onClose={() => setCanvasModalOpen(false)}
      />

      <ExportButton />
      
      <div className="flex items-center gap-3 bg-zinc-900/50 px-3 py-1.5 rounded-full border border-zinc-800">
        <ZoomOut size={14} className="text-zinc-500" />
        <input 
          type="range" 
          min="0.5" 
          max="400" 
          step="0.1"
          value={pxPerSecond}
          onChange={(e) => setPxPerSecond(parseFloat(e.target.value))}
          className="w-24 h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-blue-500"
        />
        <ZoomIn size={14} className="text-zinc-500" />
        <span className="text-[10px] text-zinc-400 font-mono w-10 text-right">
          {Math.round((pxPerSecond / 50) * 100)}%
        </span>
      </div>
    </div>
  );
}