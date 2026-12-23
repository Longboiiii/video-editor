'use client';
import { useState } from 'react';
import { ExportOptions, DEFAULT_EXPORT_OPTIONS, FORMAT_INFO, QUALITY_INFO, VideoFormat, VideoQuality } from '@/utils/exportOptions';
import { X, AlertCircle } from 'lucide-react';
import { VideoClip } from '@/store/useEditorStore';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onExport: (options: ExportOptions) => void;
  isLoading: boolean;
  clips: VideoClip[];
  currentDuration: number;
}

export function ExportModal({ isOpen, onClose, onExport, isLoading, clips, currentDuration }: ExportModalProps) {
  const [options, setOptions] = useState<ExportOptions>(DEFAULT_EXPORT_OPTIONS);

  if (!isOpen) return null;
  const handleExport = () => {
    onExport(options);
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-6 w-full max-w-md max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-lg font-bold text-white">Export Settings</h2>
          <button
            onClick={onClose}
            disabled={isLoading}
            className="p-1 hover:bg-zinc-800 rounded disabled:opacity-50"
          >
            <X size={20} />
          </button>
        </div>

        <div className="space-y-5">
          {/* Filename */}
          <div>
            <label className="block text-sm font-medium text-zinc-300 mb-2">
              Filename
            </label>
            <input
              type="text"
              value={options.filename}
              onChange={(e) => setOptions({ ...options, filename: e.target.value })}
              disabled={isLoading}
              className="w-full bg-zinc-800 border border-zinc-700 rounded px-3 py-2 text-sm text-white placeholder-zinc-500 disabled:opacity-50"
              placeholder="my_movie"
            />
          </div>

          {/* Format */}
          <div>
            <label className="block text-sm font-medium text-zinc-300 mb-2">
              Format
            </label>
            <select
              value={options.format}
              onChange={(e) => setOptions({ ...options, format: e.target.value as VideoFormat })}
              disabled={isLoading}
              className="w-full bg-zinc-800 border border-zinc-700 rounded px-3 py-2 text-sm text-white disabled:opacity-50"
            >
              {Object.entries(FORMAT_INFO).map(([format, info]) => (
                <option key={format} value={format}>
                  {format.toUpperCase()} - {info.mimeType}
                </option>
              ))}
            </select>
          </div>

          {/* Quality */}
          <div>
            <label className="block text-sm font-medium text-zinc-300 mb-2">
              Quality / Speed
            </label>
            <select
              value={options.quality}
              onChange={(e) => setOptions({ ...options, quality: e.target.value as VideoQuality })}
              disabled={isLoading}
              className="w-full bg-zinc-800 border border-zinc-700 rounded px-3 py-2 text-sm text-white disabled:opacity-50"
            >
              {Object.entries(QUALITY_INFO).map(([quality, info]) => (
                <option key={quality} value={quality}>
                  {info.label} ({info.estimatedTime})
                </option>
              ))}
            </select>
          </div>

        </div>

        {/* Buttons */}
        <div className="flex gap-3 mt-6">
          <button
            onClick={onClose}
            disabled={isLoading}
            className="flex-1 px-4 py-2 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 rounded-lg font-medium transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleExport}
            disabled={isLoading || !options.filename.trim()}
            className="flex-1 px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg font-medium text-white transition-colors"
          >
            {isLoading ? 'Exporting...' : 'Export'}
          </button>
        </div>
      </div>
    </div>
  );
}
