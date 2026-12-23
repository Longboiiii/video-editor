import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { v4 as uuid } from 'uuid';
import {
  clampClipDuration,
  clampClipSpeed,
  clampClipStartOffset,
  MIN_CLIP_DURATION,
  getClipTimelineDuration,
} from '@/utils/clipTiming';
import type { CanvasPreset } from '@/utils/exportOptions';

export interface VideoClip {
  id: string;
  url: string;
  startTime: number;
  startOffset: number;
  duration: number;
  name: string;
  layer: number;
  volume?: number;
  opacity?: number;
  speed?: number;
  sourceDuration?: number;
  sourceWidth?: number;
  sourceHeight?: number;
  mediaType?: 'video' | 'audio' | 'image';
  positionX?: number;
  positionY?: number;
  scale?: number;
  rotation?: number;
  cropLeft?: number;
  cropRight?: number;
  cropTop?: number;
  cropBottom?: number;
}

type ClipboardClip = Omit<VideoClip, 'id'>;

// Editor data state (clips and timing)
interface EditorData {
  clips: VideoClip[];
  currentTime: number;
  duration: number;
  clipboardClip: ClipboardClip | null;
}

// UI state (selection, zoom)
interface EditorUI {
  selectedClipId: string | null;
  pxPerSecond: number;
  isPlaying: boolean;
  layersCount: number;
  canvasPreset: CanvasPreset;
}

interface EditorState extends EditorData, EditorUI {
  // Editor data actions
  setCurrentTime: (time: number) => void;
  addClip: (clip: Omit<VideoClip, 'id'>) => VideoClip;
  removeClip: (id: string) => void;
  splitClip: (id: string, time: number) => void;
  updateClipStart: (id: string, newStart: number) => void;
  updateClipPosition: (id: string, newStart: number, newLayer: number) => void;
  updateClipVolume: (id: string, volume: number) => void;
  updateClipSpeed: (id: string, speed: number) => void;
  updateClipTransform: (
    id: string,
    transform: Partial<Pick<VideoClip, 'positionX' | 'positionY' | 'scale' | 'rotation' | 'cropLeft' | 'cropRight' | 'cropTop' | 'cropBottom' | 'opacity'>>
  ) => void;
  copyClip: (id: string) => void;
  pasteClipboard: () => void;
  updateClipStartOffset: (id: string, startOffset: number) => void;
  updateClipDuration: (id: string, duration: number) => void;
  recalculateDuration: () => void;
  // Layer management
  addLayer: () => void;
  removeLayer: () => void;
  // UI actions
  setSelectedClipId: (id: string | null) => void;
  setPxPerSecond: (val: number) => void;
  setCanvasPreset: (preset: CanvasPreset) => void;
  setIsPlaying: (playing: boolean) => void;
  togglePlay: () => void;
}

// Helper function to validate time bounds
const clampTime = (time: number, duration: number): number => Math.max(0, Math.min(time, duration));

// Helper function to recalculate max duration from clips
const calculateMaxDuration = (clips: VideoClip[]): number => {
  if (clips.length === 0) return 10;
  const maxEnd = Math.max(...clips.map((c) => c.startTime + getClipTimelineDuration(c)));
  return Math.max(10, maxEnd + 5);
};

// Clamp helper for persisted numeric values
const clamp = (v: number | undefined, min: number, max: number, fallback: number) =>
  typeof v === 'number' && !Number.isNaN(v) ? Math.max(min, Math.min(max, v)) : fallback;

export const useEditorStore = create<EditorState>()(
  persist(
    (set) => ({
      // Initial state
      clips: [],
      currentTime: 0,
      duration: 60,
      clipboardClip: null,
      selectedClipId: null,
      pxPerSecond: 50,
      layersCount: 3,
      isPlaying: false,
      canvasPreset: '16:9',

      // Editor data actions
      setCurrentTime: (time) =>
        set((state) => ({
          currentTime: clampTime(time, state.duration),
        })),
      addClip: (clipData) => {
    let newClip: VideoClip;

    set((state) => {
      newClip = {
        ...clipData,
        volume: clipData.volume ?? 1,
        opacity: clipData.opacity ?? 1,
        speed: clipData.speed ?? 1,
        sourceDuration: clipData.sourceDuration ?? clipData.duration,
        sourceWidth: clipData.sourceWidth,
        sourceHeight: clipData.sourceHeight,
        mediaType: clipData.mediaType ?? 'video',
        positionX: clipData.positionX ?? 50,
        positionY: clipData.positionY ?? 50,
        scale: clipData.scale ?? 100,
        rotation: clipData.rotation ?? 0,
        cropLeft: clipData.cropLeft ?? 0,
        cropRight: clipData.cropRight ?? 0,
        cropTop: clipData.cropTop ?? 0,
        cropBottom: clipData.cropBottom ?? 0,
        id: uuid(),
      };

      const newClips = [...state.clips, newClip];
      return {
        clips: newClips,
        duration: calculateMaxDuration(newClips),
      };
    });

    return newClip!;
  },

  removeClip: (id) =>
    set((state) => ({
      clips: (() => {
        const clipToRemove = state.clips.find((c) => c.id === id);

        if (clipToRemove?.url.startsWith('blob:') && state.clipboardClip?.url !== clipToRemove.url) {
          URL.revokeObjectURL(clipToRemove.url);
        }

        return state.clips.filter((c) => c.id !== id);
      })(),
      selectedClipId: state.selectedClipId === id ? null : state.selectedClipId,
      duration: calculateMaxDuration(state.clips.filter((c) => c.id !== id)),
    })),

  splitClip: (id, time) =>
    set((state) => {
      const clip = state.clips.find((c) => c.id === id);
      if (!clip) return state;

      const relativeSplitTime = time - clip.startTime;
      const timelineDuration = getClipTimelineDuration(clip);

      // Validate split time
      if (relativeSplitTime <= 0 || relativeSplitTime >= timelineDuration)
        return state;

      const speed = clip.speed ?? 1;
      const sourceSplitTime = relativeSplitTime * speed;

      const firstHalf: VideoClip = {
        ...clip,
        duration: sourceSplitTime,
      };

      const secondHalf: VideoClip = {
        ...clip,
        id: uuid(),
        startTime: time,
        startOffset: clip.startOffset + sourceSplitTime,
        duration: clip.duration - sourceSplitTime,
      };

      const newClips = state.clips
        .filter((c) => c.id !== id)
        .concat([firstHalf, secondHalf]);

      return {
        clips: newClips,
        duration: calculateMaxDuration(newClips),
      };
    }),

  // Layer management
  addLayer: () =>
    set((state) => ({
      layersCount: state.layersCount + 1,
    })),

  removeLayer: () =>
    set((state) => {
      if (state.layersCount <= 1) return state;
      const newCount = state.layersCount - 1;
      const adjustedClips = state.clips.map((c) =>
        c.layer > newCount - 1 ? { ...c, layer: newCount - 1 } : c
      );
      return {
        clips: adjustedClips,
        selectedClipId:
          state.selectedClipId &&
          adjustedClips.find((c) => c.id === state.selectedClipId)
            ? state.selectedClipId
            : null,
        layersCount: newCount,
      };
    }),

  updateClipStart: (id, newStart) =>
    set((state) => ({
      clips: state.clips.map((clip) =>
        clip.id === id
          ? { ...clip, startTime: Math.max(0, newStart) }
          : clip
      ),
    })),

  updateClipPosition: (id, newStart, newLayer) =>
    set((state) => ({
      clips: state.clips.map((clip) =>
        clip.id === id
          ? {
              ...clip,
              startTime: Math.max(0, newStart),
              layer: Math.max(0, Math.min(state.layersCount - 1, newLayer)),
            }
          : clip
      ),
    })),

  updateClipVolume: (id, volume) =>
    set((state) => ({
      clips: state.clips.map((clip) =>
        clip.id === id
          ? {
              ...clip,
              volume: Math.max(0, Math.min(2, volume)),
            }
          : clip
      ),
    })),

  updateClipSpeed: (id, speed) =>
    set((state) => {
      const updatedClips = state.clips.map((clip) =>
        clip.id === id
          ? {
              ...clip,
              speed: clampClipSpeed(speed),
            }
          : clip
      );

      return {
        clips: updatedClips,
        duration: calculateMaxDuration(updatedClips),
      };
    }),

  updateClipTransform: (id, transform) =>
    set((state) => {
      const updatedClips = state.clips.map((clip) =>
        clip.id === id
          ? {
              ...clip,
              positionX: transform.positionX ?? clip.positionX,
              positionY: transform.positionY ?? clip.positionY,
              scale: transform.scale ?? clip.scale,
              rotation: transform.rotation ?? clip.rotation,
              opacity: transform.opacity ?? clip.opacity,
              cropLeft: transform.cropLeft ?? clip.cropLeft,
              cropRight: transform.cropRight ?? clip.cropRight,
              cropTop: transform.cropTop ?? clip.cropTop,
              cropBottom: transform.cropBottom ?? clip.cropBottom,
            }
          : clip
      );

      return {
        clips: updatedClips,
      };
    }),

  copyClip: (id) =>
    set((state) => {
      const clip = state.clips.find((entry) => entry.id === id);
      if (!clip) return state;

      const previousClipboardUrl = state.clipboardClip?.url;
      if (
        previousClipboardUrl?.startsWith('blob:') &&
        previousClipboardUrl !== clip.url &&
        !state.clips.some((entry) => entry.url === previousClipboardUrl)
      ) {
        URL.revokeObjectURL(previousClipboardUrl);
      }

      const { id: _ignored, ...clipboardClip } = clip;
      return { clipboardClip };
    }),

  pasteClipboard: () =>
    set((state) => {
      if (!state.clipboardClip) return state;

      const pastedClip: VideoClip = {
        ...state.clipboardClip,
        id: uuid(),
        startTime: Math.max(0, state.currentTime),
        layer: Math.max(0, Math.min(state.layersCount - 1, state.clipboardClip.layer)),
      };

      const newClips = [...state.clips, pastedClip];

      return {
        clips: newClips,
        duration: calculateMaxDuration(newClips),
        selectedClipId: pastedClip.id,
      };
    }),

  updateClipStartOffset: (id, startOffset) =>
    set((state) => {
      const updatedClips = state.clips.map((clip) =>
        {
          if (clip.id !== id) return clip;

          const nextStartOffset = clampClipStartOffset(clip, startOffset);
          const sourceDelta = nextStartOffset - clip.startOffset;
          const nextStartTime = Math.max(0, clip.startTime + sourceDelta / (clip.speed ?? 1));
          const nextDuration = Math.max(MIN_CLIP_DURATION, clip.duration - sourceDelta);

          return {
            ...clip,
            startTime: nextStartTime,
            startOffset: nextStartOffset,
            duration: nextDuration,
          };
        }
      );

      return {
        clips: updatedClips,
        duration: calculateMaxDuration(updatedClips),
      };
    }),

  updateClipDuration: (id, duration) =>
    set((state) => {
      const updatedClips = state.clips.map((clip) =>
        clip.id === id
          ? {
              ...clip,
              duration: clampClipDuration(clip, duration),
            }
          : clip
      );

      return {
        clips: updatedClips,
        duration: calculateMaxDuration(updatedClips),
      };
    }),

  recalculateDuration: () =>
    set((state) => ({
      duration: calculateMaxDuration(state.clips),
    })),

  // UI actions
  setSelectedClipId: (id) => set({ selectedClipId: id }),

  setPxPerSecond: (val) =>
    set({
      pxPerSecond: Math.max(0.5, Math.min(400, val)),
    }),

  setCanvasPreset: (preset) =>
    set({
      canvasPreset: preset,
    }),

  setIsPlaying: (playing) => set({ isPlaying: playing }),

  togglePlay: () =>
    set((state) => ({ isPlaying: !state.isPlaying })),
    }),
    {
      name: 'video-editor-store-v1',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        clips: state.clips,
        currentTime: state.currentTime,
        duration: state.duration,
        selectedClipId: state.selectedClipId,
        pxPerSecond: state.pxPerSecond,
        layersCount: state.layersCount,
        isPlaying: state.isPlaying,
        canvasPreset: state.canvasPreset,
      }),
      migrate: (persistedState, version) => {
        // Ensure persisted clips have sane numeric ranges
        if (!persistedState) return persistedState;
        const s: any = persistedState as any;
        if (Array.isArray(s.clips)) {
          s.clips = s.clips.map((c: any) => ({
            ...c,
            positionX: clamp(c.positionX, 0, 100, 50),
            positionY: clamp(c.positionY, 0, 100, 50),
            scale: clamp(c.scale, 1, 1000, 100),
            rotation: clamp(c.rotation, -360, 360, 0),
            cropLeft: clamp(c.cropLeft, 0, 100, 0),
            cropRight: clamp(c.cropRight, 0, 100, 0),
            cropTop: clamp(c.cropTop, 0, 100, 0),
            cropBottom: clamp(c.cropBottom, 0, 100, 0),
            startTime: typeof c.startTime === 'number' ? Math.max(0, c.startTime) : 0,
            startOffset: typeof c.startOffset === 'number' ? Math.max(0, c.startOffset) : 0,
            duration: typeof c.duration === 'number' ? Math.max(0.01, c.duration) : 1,
            sourceWidth: typeof c.sourceWidth === 'number' ? Math.max(1, c.sourceWidth) : c.sourceWidth,
            sourceHeight: typeof c.sourceHeight === 'number' ? Math.max(1, c.sourceHeight) : c.sourceHeight,
          }));
        }
        return s;
      },
    }
  )
);