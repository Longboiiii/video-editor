'use client';
import { useState } from 'react';
import { useEditorStore } from '@/store/useEditorStore';
import { MIN_CLIP_DURATION } from '@/utils/clipTiming';
import {
  DEFAULT_CLIP_CROP,
  DEFAULT_CLIP_POSITION,
  DEFAULT_CLIP_ROTATION,
  DEFAULT_CLIP_SCALE,
  clampClipCrop,
} from '@/utils/clipTransform';
import { Upload, Volume2, VolumeX, Scissors, Gauge, Move, RotateCw, Crop } from 'lucide-react';

const BACKEND_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
const DEFAULT_IMAGE_DURATION = 5;

function loadVideoMetadata(url: string): Promise<{ duration: number; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.onloadedmetadata = () => resolve({
      duration: video.duration || DEFAULT_IMAGE_DURATION,
      width: video.videoWidth || 1,
      height: video.videoHeight || 1,
    });
    video.onerror = () => reject(new Error('Failed to read video metadata'));
    video.src = url;
  });
}

function loadImageMetadata(url: string): Promise<{ duration: number; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({
      duration: DEFAULT_IMAGE_DURATION,
      width: image.naturalWidth || 1,
      height: image.naturalHeight || 1,
    });
    image.onerror = () => reject(new Error('Failed to read image metadata'));
    image.src = url;
  });
}

export default function MediaLibrary() {
  const {
    addClip,
    currentTime,
    clips,
    layersCount,
    canvasPreset,
    selectedClipId,
    setSelectedClipId,
    updateClipVolume,
    updateClipSpeed,
    updateClipStartOffset,
    updateClipDuration,
    updateClipTransform,
  } = useEditorStore();
  const [uploading, setUploading] = useState(false);
  const [extractingAudio, setExtractingAudio] = useState(false);
  const activeClip = clips.find((clip) => clip.id === selectedClipId) ?? null;
  const activeOpacity = activeClip?.opacity ?? 1;

  const updateOpacity = (nextValue: number) => {
    if (!activeClip || activeClip.mediaType === 'audio') return;
    const clamped = Math.max(0, Math.min(1, nextValue));
    updateClipTransform(activeClip.id, { opacity: clamped });
  };

  const handleExtractAudio = async () => {
    if (!activeClip || activeClip.mediaType === 'audio' || activeClip.mediaType === 'image') return;

    setExtractingAudio(true);

    try {
      const response = await fetch(`${BACKEND_URL}/api/extract-audio`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clip: activeClip }),
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({ error: 'Audio extraction failed' }));
        throw new Error(err.error || 'Audio extraction failed');
      }

      const extracted = await response.json() as { url: string; name?: string };
      const audioClip = addClip({
        url: extracted.url,
        name: extracted.name || `${activeClip.name} audio`,
        startTime: activeClip.startTime,
        startOffset: activeClip.startOffset,
        duration: activeClip.duration,
        layer: Math.min(activeClip.layer + 1, Math.max(0, layersCount - 1)),
        volume: activeClip.volume ?? 1,
        opacity: 1,
        speed: activeClip.speed ?? 1,
        sourceDuration: activeClip.sourceDuration ?? activeClip.duration,
        mediaType: 'audio',
      });

      setSelectedClipId(audioClip.id);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Audio extraction failed';
      alert(`Extract audio failed: ${message}`);
    } finally {
      setExtractingAudio(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    const localUrl = URL.createObjectURL(file);
    const isImage = file.type.startsWith('image/');

    try {
      const metadata = isImage ? await loadImageMetadata(localUrl) : await loadVideoMetadata(localUrl);

      const formData = new FormData();
      formData.append('file', file);

      const uploadRes = await fetch(`${BACKEND_URL}/api/upload`, {
        method: 'POST',
        body: formData,
      });

      if (!uploadRes.ok) {
        const err = await uploadRes.json().catch(() => ({ error: 'Upload failed' }));
        throw new Error(err.error || 'Upload failed');
      }

      const uploaded = await uploadRes.json() as { url: string };

      addClip({
        url: uploaded.url,
        name: file.name,
        startTime: currentTime,
        startOffset: 0,
        duration: metadata.duration,
        layer: 0,
        sourceDuration: metadata.duration,
        sourceWidth: metadata.width,
        sourceHeight: metadata.height,
        mediaType: isImage ? 'image' : 'video',
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Upload failed';
      alert(`Import failed: ${message}`);
    } finally {
      setUploading(false);
      URL.revokeObjectURL(localUrl);
      e.target.value = '';
    }
  };

  return (
    <div className="h-full overflow-y-auto p-4 space-y-4">
      <h2 className="text-sm font-bold mb-4 uppercase text-zinc-500">Media</h2>

      {activeClip ? (
        <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-4 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-wide text-zinc-500">Active clip</p>
              <p className="text-sm font-semibold text-zinc-100 break-all">{activeClip.name}</p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedClipId(null)}
              className="text-xs text-zinc-400 hover:text-zinc-200 transition-colors"
            >
              Deselect
            </button>
          </div>

          {activeClip.mediaType !== 'audio' && activeClip.mediaType !== 'image' ? (
            <button
              type="button"
              onClick={handleExtractAudio}
              disabled={extractingAudio}
              className="inline-flex items-center justify-center rounded-md border border-amber-700 bg-amber-950/40 px-3 py-2 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-900/50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {extractingAudio ? 'Extracting...' : 'Extract audio'}
            </button>
          ) : null}

          <div className="space-y-2">
            <div className="space-y-2 rounded-md border border-zinc-800 bg-zinc-950/50 p-3">
              {activeClip.mediaType !== 'image' ? (
                <>
                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span className="flex items-center gap-1">
                      <Scissors size={14} />
                      Trim start
                    </span>
                    <span className="font-mono text-zinc-300">{activeClip.startOffset.toFixed(2)}s</span>
                  </div>
                  <input
                    type="number"
                    min="0"
                    max={Math.max(0, (activeClip.sourceDuration ?? activeClip.duration) - MIN_CLIP_DURATION)}
                    step="0.1"
                    aria-label="Trim start"
                    value={activeClip.startOffset}
                    onChange={(e) => updateClipStartOffset(activeClip.id, parseFloat(e.target.value) || 0)}
                    className="w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none transition-colors focus:border-blue-500"
                  />
                </>
              ) : null}

              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span className="flex items-center gap-1">
                  <Scissors size={14} />
                  Trim length
                </span>
                <span className="font-mono text-zinc-300">{activeClip.duration.toFixed(2)}s</span>
              </div>
              <input
                type="number"
                min="0.1"
                step="0.1"
                aria-label="Trim length"
                value={activeClip.duration}
                onChange={(e) => updateClipDuration(activeClip.id, parseFloat(e.target.value) || 0.1)}
                className="w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none transition-colors focus:border-blue-500"
              />
            </div>

            {activeClip.mediaType !== 'audio' ? (
              <div className="space-y-3 rounded-md border border-zinc-800 bg-zinc-950/50 p-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span>Opacity</span>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="1"
                        aria-label="Opacity percent"
                        value={Math.round(activeOpacity * 100)}
                        onChange={(e) => {
                          const parsed = Number.parseInt(e.target.value, 10);
                          if (Number.isNaN(parsed)) return;
                          updateOpacity(parsed / 100);
                        }}
                        className="w-16 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-right text-xs text-zinc-100 outline-none transition-colors focus:border-blue-500"
                      />
                      <span className="text-zinc-500">%</span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="1"
                    aria-label="Opacity"
                    value={Math.round(activeOpacity * 100)}
                    onChange={(e) => updateOpacity(Number.parseInt(e.target.value, 10) / 100)}
                    className="w-full accent-blue-500"
                  />
                </div>

                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span className="flex items-center gap-1">
                    <Move size={14} />
                    Position X
                  </span>
                  <span className="font-mono text-zinc-300">{Math.round(activeClip.positionX ?? DEFAULT_CLIP_POSITION)}%</span>
                </div>
                <input
                  type="range"
                  min="-100"
                  max="200"
                  step="1"
                  aria-label="Position X"
                  value={activeClip.positionX ?? DEFAULT_CLIP_POSITION}
                  onChange={(e) => updateClipTransform(activeClip.id, { positionX: parseFloat(e.target.value) })}
                  className="w-full accent-blue-500"
                />

                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span className="flex items-center gap-1">
                    <Move size={14} />
                    Position Y
                  </span>
                  <span className="font-mono text-zinc-300">{Math.round(activeClip.positionY ?? DEFAULT_CLIP_POSITION)}%</span>
                </div>
                <input
                  type="range"
                  min="-100"
                  max="200"
                  step="1"
                  aria-label="Position Y"
                  value={activeClip.positionY ?? DEFAULT_CLIP_POSITION}
                  onChange={(e) => updateClipTransform(activeClip.id, { positionY: parseFloat(e.target.value) })}
                  className="w-full accent-blue-500"
                />

                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span className="flex items-center gap-1">
                    <Crop size={14} />
                    Size
                  </span>
                  <span className="font-mono text-zinc-300">{Math.round(activeClip.scale ?? DEFAULT_CLIP_SCALE)}%</span>
                </div>
                <input
                  type="range"
                  min="10"
                  max="400"
                  step="1"
                  aria-label="Size"
                  value={activeClip.scale ?? DEFAULT_CLIP_SCALE}
                  onChange={(e) => updateClipTransform(activeClip.id, { scale: parseInt(e.target.value, 10) })}
                  className="w-full accent-blue-500"
                />

                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span className="flex items-center gap-1">
                    <RotateCw size={14} />
                    Rotation
                  </span>
                  <span className="font-mono text-zinc-300">{Math.round(activeClip.rotation ?? DEFAULT_CLIP_ROTATION)}°</span>
                </div>
                <input
                  type="range"
                  min="-180"
                  max="180"
                  step="1"
                  aria-label="Rotation"
                  value={activeClip.rotation ?? DEFAULT_CLIP_ROTATION}
                  onChange={(e) => updateClipTransform(activeClip.id, { rotation: parseInt(e.target.value, 10) })}
                  className="w-full accent-blue-500"
                />

                <div className="grid grid-cols-2 gap-3">
                  {[
                    ['Crop left', 'cropLeft'],
                    ['Crop right', 'cropRight'],
                    ['Crop top', 'cropTop'],
                    ['Crop bottom', 'cropBottom'],
                  ].map(([label, key]) => {
                    const value = activeClip[key as keyof typeof activeClip] ?? DEFAULT_CLIP_CROP;
                    return (
                      <div key={label} className="space-y-2">
                        <div className="flex items-center justify-between text-xs text-zinc-400">
                          <span>{label}</span>
                          <span className="font-mono text-zinc-300">{Math.round(Number(value))}%</span>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max="45"
                          step="1"
                          value={value as number}
                          onChange={(e) => {
                            const next = clampClipCrop(parseInt(e.target.value, 10));
                            updateClipTransform(activeClip.id, { [key]: next } as any);
                          }}
                          className="w-full accent-blue-500"
                        />
                      </div>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => updateClipTransform(activeClip.id, {
                    positionX: DEFAULT_CLIP_POSITION,
                    positionY: DEFAULT_CLIP_POSITION,
                    scale: DEFAULT_CLIP_SCALE,
                    rotation: DEFAULT_CLIP_ROTATION,
                    cropLeft: DEFAULT_CLIP_CROP,
                    cropRight: DEFAULT_CLIP_CROP,
                    cropTop: DEFAULT_CLIP_CROP,
                    cropBottom: DEFAULT_CLIP_CROP,
                  })}
                  className="inline-flex items-center justify-center rounded-md border border-zinc-700 px-3 py-2 text-xs font-semibold text-zinc-200 transition-colors hover:bg-zinc-800"
                >
                  Reset canvas transforms
                </button>
              </div>
            ) : null}

            <div className="space-y-2 rounded-md border border-zinc-800 bg-zinc-950/50 p-3">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span className="flex items-center gap-1">
                  <Gauge size={14} />
                  Speed
                </span>
                <span className="font-mono text-zinc-300">{(activeClip.speed ?? 1).toFixed(2).replace(/\.00$/, '')}x</span>
              </div>
              <input
                type="range"
                min="0.25"
                max="4"
                step="0.05"
                aria-label="Speed"
                value={activeClip.speed ?? 1}
                onChange={(e) => updateClipSpeed(activeClip.id, parseFloat(e.target.value))}
                className="w-full accent-blue-500"
              />
            </div>

            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span className="flex items-center gap-1">
                <Volume2 size={14} />
                Volume
              </span>
              <span className="font-mono text-zinc-300">{Math.round((activeClip.volume ?? 1) * 100)}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="200"
              step="1"
              aria-label="Volume"
              value={Math.round((activeClip.volume ?? 1) * 100)}
              onChange={(e) => updateClipVolume(activeClip.id, parseInt(e.target.value, 10) / 100)}
              className="w-full accent-blue-500"
            />
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => updateClipVolume(activeClip.id, 1)}
                className="inline-flex items-center gap-1 rounded-md border border-zinc-700 px-2 py-1 text-xs text-zinc-300 hover:bg-zinc-800 transition-colors"
              >
                <VolumeX size={12} />
                Reset
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-dashed border-zinc-700 rounded-lg cursor-pointer hover:bg-zinc-800 transition-colors">
        <div className="flex flex-col items-center justify-center pt-5 pb-6">
          <Upload className="w-8 h-8 mb-2 text-zinc-500" />
          <p className="text-xs text-zinc-500">{uploading ? 'Uploading...' : 'Click to upload media'}</p>
        </div>
        <input type="file" className="hidden" accept="video/*,image/*" onChange={handleFileChange} disabled={uploading} />
      </label>
    </div>
  );
}