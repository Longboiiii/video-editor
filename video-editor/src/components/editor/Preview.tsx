
'use client';
import { useEffect, useRef, useState, useCallback } from 'react';
import { useEditorStore, type VideoClip } from '@/store/useEditorStore';
import { getActiveClips, isAudioClip, isImageClip } from '@/utils/videoUtils';
import { CANVAS_PRESET_INFO, getCanvasDimensionsFromPreset } from '@/utils/exportOptions';
import {
  getCroppedAspectRatio,
  getClipCrop,
  getClipPositionX,
  getClipPositionY,
  getClipRotation,
  getClipScale,
} from '@/utils/clipTransform';
import { usePlaybackAnimation } from '@/hooks/usePlaybackAnimation';
import { useVideoSync } from '@/hooks/useVideoSync';
import { Move } from 'lucide-react';

type TransformInteractionMode =
  | 'move';

interface TransformInteractionState {
  clipId: string;
  mode: TransformInteractionMode;
  startX: number;
  startY: number;
  startClip: VideoClip;
  previewRect: DOMRect;
}

type ClipAspectRatios = Record<string, number>;
type ClipSourceSizes = Record<string, { width: number; height: number }>;
type RectLike = { left: number; top: number; width: number; height: number };

type DebugComparisonState = {
  preview: RectLike;
  render: RectLike;
  delta: RectLike;
};

const getPointerPoint = (event: PointerEvent, rect: DOMRect) => ({
  x: event.clientX - rect.left,
  y: event.clientY - rect.top,
});

const getContainedMediaSize = (containerWidth: number, containerHeight: number, aspectRatio: number) => {
  const containerRatio = containerWidth / Math.max(1, containerHeight);

  if (aspectRatio >= containerRatio) {
    return {
      width: containerWidth,
      height: containerWidth / Math.max(0.01, aspectRatio),
    };
  }

  return {
    width: containerHeight * aspectRatio,
    height: containerHeight,
  };
};

const getClipGuideRect = (
  clip: VideoClip,
  canvasWidth: number,
  canvasHeight: number,
  canvasDisplayWidth: number,
  canvasDisplayHeight: number,
  mediaAspectRatio: number,
  sourceWidth?: number,
  sourceHeight?: number
) : RectLike => {
  const scale = getClipScale(clip) / 100;
  const crop = getClipCrop(clip);
  const widthFactor = Math.max(0.05, 1 - crop.left / 100 - crop.right / 100);
  const heightFactor = Math.max(0.05, 1 - crop.top / 100 - crop.bottom / 100);

  const hasSourceSize = sourceWidth && sourceWidth > 0 && sourceHeight && sourceHeight > 0;
  const baseSize = hasSourceSize
    ? { width: sourceWidth, height: sourceHeight }
    : getContainedMediaSize(canvasWidth, canvasHeight, getCroppedAspectRatio(clip, mediaAspectRatio));

  const frameWidth = Math.max(24, (hasSourceSize ? baseSize.width * widthFactor : baseSize.width) * scale);
  const frameHeight = Math.max(24, (hasSourceSize ? baseSize.height * heightFactor : baseSize.height) * scale);

  // Round at the export/canvas level to match FFmpeg's integer overlay sizes,
  // then project those integer export pixels to the displayed preview using
  // the same display scale the preview uses.
  // Use floor to match FFmpeg's integer overlay sizing (truncate fractional pixels)
  const exportW = Math.max(2, Math.floor(frameWidth));
  const exportH = Math.max(2, Math.floor(frameHeight));

  const displayScaleX = canvasDisplayWidth / Math.max(1, canvasWidth);
  const displayScaleY = canvasDisplayHeight / Math.max(1, canvasHeight);

  // Compute left/top in export pixels (canvas coordinates) and then scale to display.
  const exportLeft = (getClipPositionX(clip) / 100) * canvasWidth - exportW / 2 + (exportW * (crop.left - crop.right)) / 200;
  const exportTop = (getClipPositionY(clip) / 100) * canvasHeight - exportH / 2 + (exportH * (crop.top - crop.bottom)) / 200;

  const left = exportLeft * displayScaleX;
  const top = exportTop * displayScaleY;
  const width = exportW * displayScaleX;
  const height = exportH * displayScaleY;

  return {
    left,
    top,
    width,
    height,
  };
};

const getPreviewMediaSize = (
  clip: VideoClip,
  canvasWidth: number,
  canvasHeight: number,
  canvasDisplayWidth: number,
  canvasDisplayHeight: number,
  mediaAspectRatio: number,
  sourceWidth?: number,
  sourceHeight?: number
) => {
  const scale = getClipScale(clip) / 100;
  const displayScaleX = canvasDisplayWidth / Math.max(1, canvasWidth);
  const displayScaleY = canvasDisplayHeight / Math.max(1, canvasHeight);
  const displayScale = Math.min(displayScaleX, displayScaleY);

  const hasSourceSize = sourceWidth && sourceWidth > 0 && sourceHeight && sourceHeight > 0;
  const baseSize = hasSourceSize
    ? { width: sourceWidth, height: sourceHeight }
    : getContainedMediaSize(canvasWidth, canvasHeight, mediaAspectRatio);

  const width = baseSize.width * scale * displayScale;
  const height = baseSize.height * scale * displayScale;
  const crop = getClipCrop(clip);

  return {
    width,
    height,
    left: -(crop.left / 100) * width,
    top: -(crop.top / 100) * height,
  };
};

const rotateBoundsSize = (width: number, height: number, rotationDeg: number) => {
  const radians = (Math.abs(rotationDeg) * Math.PI) / 180;
  const sin = Math.sin(radians);
  const cos = Math.cos(radians);

  return {
    width: Math.abs(width * cos) + Math.abs(height * sin),
    height: Math.abs(width * sin) + Math.abs(height * cos),
  };
};

const getFrameSize = (
  clip: VideoClip,
  canvasWidth: number,
  canvasHeight: number,
  mediaAspectRatio: number,
  displayScale: number,
  sourceWidth?: number,
  sourceHeight?: number
) => {
  const scale = getClipScale(clip) / 100;
  const crop = getClipCrop(clip);
  const widthFactor = Math.max(0.05, 1 - crop.left / 100 - crop.right / 100);
  const heightFactor = Math.max(0.05, 1 - crop.top / 100 - crop.bottom / 100);

  const hasSourceSize = sourceWidth && sourceWidth > 0 && sourceHeight && sourceHeight > 0;
  const baseSize = hasSourceSize
    ? { width: sourceWidth!, height: sourceHeight! }
    : getContainedMediaSize(canvasWidth, canvasHeight, mediaAspectRatio);

  const frameWidth = Math.max(24, (hasSourceSize ? baseSize.width * widthFactor : baseSize.width) * scale);
  const frameHeight = Math.max(24, (hasSourceSize ? baseSize.height * heightFactor : baseSize.height) * scale);

  return { width: frameWidth * displayScale, height: frameHeight * displayScale };
};

const getRenderComparisonRect = (
  clip: VideoClip,
  canvasWidth: number,
  canvasHeight: number,
  canvasDisplayWidth: number,
  canvasDisplayHeight: number,
  mediaAspectRatio: number,
  sourceWidth?: number,
  sourceHeight?: number
) => {
  // Compute the export-level integer overlay size (post-scale) then
  // compute the rotated bounding box (FFmpeg's rotate with ow/oh uses
  // the rotated output dimensions). Finally project to display pixels.
  const scale = getClipScale(clip) / 100;
  const crop = getClipCrop(clip);

  const hasSourceSize = sourceWidth && sourceWidth > 0 && sourceHeight && sourceHeight > 0;
  const baseSize = hasSourceSize
    ? { width: sourceWidth!, height: sourceHeight! }
    : getContainedMediaSize(canvasWidth, canvasHeight, getCroppedAspectRatio(clip, mediaAspectRatio));

  // FFmpeg pipeline: crop -> rotate? -> scale -> setsar...
  // So compute cropped dims, apply rotation (if any), then scale and round.
  const croppedW = (hasSourceSize ? baseSize.width * Math.max(0.05, 1 - crop.left / 100 - crop.right / 100) : baseSize.width);
  const croppedH = (hasSourceSize ? baseSize.height * Math.max(0.05, 1 - crop.top / 100 - crop.bottom / 100) : baseSize.height);

  const rotation = getClipRotation(clip);
  const rotated = rotateBoundsSize(croppedW, croppedH, rotation);

  // scale operates on rotated dimensions, then FFmpeg will effectively use integer overlay sizes
  // FFmpeg truncates/uses integer pixel sizes — use floor to match its behavior.
  const scaleFactor = scale; // scale already computed above
  const exportW = Math.max(2, Math.floor(rotated.width * scaleFactor));
  const exportH = Math.max(2, Math.floor(rotated.height * scaleFactor));

  const displayScaleX = canvasDisplayWidth / Math.max(1, canvasWidth);
  const displayScaleY = canvasDisplayHeight / Math.max(1, canvasHeight);

  const dispW = exportW * displayScaleX;
  const dispH = exportH * displayScaleY;

  // compute overlay position in export/canvas pixels using the integer overlay size
  const exportLeft = (getClipPositionX(clip) / 100) * canvasWidth - exportW / 2 + (exportW * (crop.left - crop.right)) / 200;
  const exportTop = (getClipPositionY(clip) / 100) * canvasHeight - exportH / 2 + (exportH * (crop.top - crop.bottom)) / 200;

  const left = exportLeft * displayScaleX;
  const top = exportTop * displayScaleY;

  return { left, top, width: dispW, height: dispH };
};
function PreviewTransformOverlay({
  clip,
  canvasWidth,
  canvasHeight,
  canvasDisplayWidth,
  canvasDisplayHeight,
  mediaAspectRatio,
  sourceWidth,
  sourceHeight,
  onStart,
}: {
  clip: VideoClip;
  canvasWidth: number;
  canvasHeight: number;
  canvasDisplayWidth: number;
  canvasDisplayHeight: number;
  mediaAspectRatio: number;
  sourceWidth?: number;
  sourceHeight?: number;
  onStart: (clip: VideoClip, mode: TransformInteractionMode, event: React.PointerEvent<HTMLElement>) => void;
}) {
  const guideRect = getClipGuideRect(clip, canvasWidth, canvasHeight, canvasDisplayWidth, canvasDisplayHeight, mediaAspectRatio, sourceWidth, sourceHeight);

  return (
    <div className="absolute inset-0 pointer-events-none" style={{ zIndex: (clip.layer ?? 0) + 1000 }}>
      <div
        className="absolute pointer-events-auto"
        data-testid="preview-transform-frame"
        aria-label="Move clip"
        style={{
          left: `${guideRect.left}px`,
          top: `${guideRect.top}px`,
          width: `${guideRect.width}px`,
          height: `${guideRect.height}px`,
          transform: `rotate(${getClipRotation(clip)}deg)`,
          transformOrigin: 'center center',
        }}
        onPointerDown={(event) => {
          event.stopPropagation();
          onStart(clip, 'move', event);
        }}
      >
        <div className="absolute inset-0 border-2 border-yellow-300/95 shadow-[0_0_0_1px_rgba(0,0,0,0.8)]" />

        <div className="absolute right-1/2 top-1/2 -translate-y-1/2 translate-x-1/2 flex items-center justify-center h-7 w-7 rounded-full bg-white text-black border border-black/50 shadow cursor-move" aria-hidden="true">
          <Move size={15} />
        </div>
      </div>
    </div>
  );
}

function PreviewVideoClip({
  clip,
  currentTime,
  isPlaying,
  isSelected,
  canvasWidth,
  canvasHeight,
  canvasDisplayWidth,
  canvasDisplayHeight,
  mediaAspectRatio,
  sourceWidth,
  sourceHeight,
  onSelect,
  onMetadataLoaded,
}: {
  clip: VideoClip;
  currentTime: number;
  isPlaying: boolean;
  isSelected: boolean;
  canvasWidth: number;
  canvasHeight: number;
  canvasDisplayWidth: number;
  canvasDisplayHeight: number;
  mediaAspectRatio: number;
  sourceWidth?: number;
  sourceHeight?: number;
  onSelect: (clip: VideoClip) => void;
  onMetadataLoaded: (clipId: string, width: number, height: number) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const guideRect = getClipGuideRect(clip, canvasWidth, canvasHeight, canvasDisplayWidth, canvasDisplayHeight, mediaAspectRatio, sourceWidth, sourceHeight);
  const mediaRect = getPreviewMediaSize(clip, canvasWidth, canvasHeight, canvasDisplayWidth, canvasDisplayHeight, mediaAspectRatio, sourceWidth, sourceHeight);

  useVideoSync({
    mediaRef: videoRef,
    activeClip: clip,
    currentTime,
    isPlaying,
  });

  return (
    <div
      className="absolute overflow-hidden"
      data-clip-id={clip.id}
      style={{
        opacity: clip.opacity ?? 1,
        zIndex: clip.layer,
        pointerEvents: isSelected ? 'none' : 'auto',
        transformOrigin: 'center center',
        left: `${guideRect.left}px`,
        top: `${guideRect.top}px`,
        width: `${guideRect.width}px`,
        height: `${guideRect.height}px`,
        transform: `rotate(${getClipRotation(clip)}deg)`,
      }}
      onPointerDown={(event) => {
        event.stopPropagation();
        onSelect(clip);
      }}
    >
      <video
        key={clip.id}
        ref={videoRef}
        src={clip.url}
        className="absolute"
        style={{
          left: `${mediaRect.left}px`,
          top: `${mediaRect.top}px`,
          width: `${mediaRect.width}px`,
          height: `${mediaRect.height}px`,
        }}
        onLoadedMetadata={(event) => {
          onMetadataLoaded(clip.id, event.currentTarget.videoWidth, event.currentTarget.videoHeight);
        }}
        muted={false}
        playsInline
      />
    </div>
  );
}

function PreviewImageClip({
  clip,
  isSelected,
  canvasWidth,
  canvasHeight,
  canvasDisplayWidth,
  canvasDisplayHeight,
  mediaAspectRatio,
  sourceWidth,
  sourceHeight,
  onSelect,
  onMetadataLoaded,
  previewComp,
}: {
  clip: VideoClip;
  isSelected: boolean;
  canvasWidth: number;
  canvasHeight: number;
  canvasDisplayWidth: number;
  canvasDisplayHeight: number;
  mediaAspectRatio: number;
  sourceWidth?: number;
  sourceHeight?: number;
  onSelect: (clip: VideoClip) => void;
  onMetadataLoaded: (clipId: string, width: number, height: number) => void;
  previewComp?: { dw: number; dh: number } | null;
}) {
  const imageRef = useRef<HTMLImageElement>(null);
  const guideRect = getClipGuideRect(clip, canvasWidth, canvasHeight, canvasDisplayWidth, canvasDisplayHeight, mediaAspectRatio, sourceWidth, sourceHeight);
  const mediaRect = getPreviewMediaSize(clip, canvasWidth, canvasHeight, canvasDisplayWidth, canvasDisplayHeight, mediaAspectRatio, sourceWidth, sourceHeight);

  return (
    <div
      className="absolute overflow-hidden"
      data-clip-id={clip.id}
      style={{
        opacity: clip.opacity ?? 1,
        zIndex: clip.layer,
        pointerEvents: isSelected ? 'none' : 'auto',
        transformOrigin: 'center center',
        left: `${guideRect.left}px`,
        top: `${guideRect.top}px`,
        width: `${guideRect.width}px`,
        height: `${guideRect.height}px`,
        transform: `rotate(${getClipRotation(clip)}deg)`,
      }}
      onPointerDown={(event) => {
        event.stopPropagation();
        onSelect(clip);
      }}
    >
      <img
        key={clip.id}
        ref={imageRef}
        src={clip.url}
        alt={clip.name}
        className="absolute"
        style={{
          left: `${mediaRect.left}px`,
          top: `${mediaRect.top}px`,
          width: `${mediaRect.width}px`,
          height: `${mediaRect.height}px`,
        }}
        onLoad={(event) => {
          onMetadataLoaded(clip.id, event.currentTarget.naturalWidth, event.currentTarget.naturalHeight);
        }}
      />
    </div>
  );
}

function PreviewAudioClip({
  clip,
  currentTime,
  isPlaying,
}: {
  clip: VideoClip;
  currentTime: number;
  isPlaying: boolean;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);

  useVideoSync({
    mediaRef: audioRef,
    activeClip: clip,
    currentTime,
    isPlaying,
  });

  return (
    <audio
      key={clip.id}
      ref={audioRef}
      src={clip.url}
      className="absolute h-0 w-0 opacity-0 pointer-events-none"
      style={{
        opacity: 0,
        zIndex: clip.layer,
      }}
      muted={false}
      playsInline
    />
  );
}

export default function Preview() {
  const { 
    clips, currentTime, setCurrentTime, canvasPreset,
    isPlaying, setIsPlaying, duration,
    selectedClipId, setSelectedClipId, updateClipTransform,
  } = useEditorStore();
  const viewportRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [previewRect, setPreviewRect] = useState<DOMRect | null>(null);
  const [viewportRect, setViewportRect] = useState<DOMRect | null>(null);
  const [clipAspectRatios, setClipAspectRatios] = useState<ClipAspectRatios>({});
  const [clipSourceSizes, setClipSourceSizes] = useState<ClipSourceSizes>({});
  const [debugComparisonEnabled, setDebugComparisonEnabled] = useState(false);
  const [debugComparison, setDebugComparison] = useState<DebugComparisonState | null>(null);
  const interactionRef = useRef<TransformInteractionState | null>(null);
  
  const activeClips = getActiveClips(clips, currentTime);
  const activeVideoClips = activeClips.filter((clip) => !isAudioClip(clip));
  const activeAudioClips = activeClips.filter((clip) => isAudioClip(clip));
  const aspectRatio = CANVAS_PRESET_INFO[canvasPreset].ratio;
  const previewWidth = `min(100%, ${Math.round(58 * aspectRatio * 100) / 100}vh)`;
  const { width: canvasWidth, height: canvasHeight } = getCanvasDimensionsFromPreset(canvasPreset);
  // `viewportRef` includes the `p-3` wrapper padding, so subtract that chrome
  // before computing how large the actual canvas can be on screen.
  const viewportChrome = 24;
  const selectedActiveClip = activeVideoClips.find((clip) => clip.id === selectedClipId) ?? null;
  const selectedMediaAspectRatio = selectedActiveClip
    ? clipAspectRatios[selectedActiveClip.id] ?? aspectRatio
    : aspectRatio;
  const canvasFitScale = viewportRect
    ? Math.min(
        1,
        Math.max(1, viewportRect.width - viewportChrome) / Math.max(1, canvasWidth),
        Math.max(1, viewportRect.height - viewportChrome) / Math.max(1, canvasHeight)
      )
    : 1;
  const fallbackCanvasDisplayWidth = Math.max(1, Math.round(canvasWidth * canvasFitScale));
  const fallbackCanvasDisplayHeight = Math.max(1, Math.round(canvasHeight * canvasFitScale));
  const clipAspectRatiosRef = useRef<ClipAspectRatios>({});
  const canvasWidthRef = useRef(canvasWidth);
  const canvasHeightRef = useRef(canvasHeight);
  const aspectRatioRef = useRef(aspectRatio);
  const fallbackPreviewRect = {
    width: fallbackCanvasDisplayWidth,
    height: fallbackCanvasDisplayHeight,
    left: 0,
    top: 0,
    right: fallbackCanvasDisplayWidth,
    bottom: fallbackCanvasDisplayHeight,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect;
  const effectivePreviewRect = previewRect ?? fallbackPreviewRect;
  const canvasDisplayWidth = Math.max(1, Math.round(effectivePreviewRect.width));
  const canvasDisplayHeight = Math.max(1, Math.round(effectivePreviewRect.height));

  const clearInteraction = useCallback(() => {
    interactionRef.current = null;
  }, []);

  useEffect(() => {
    clipAspectRatiosRef.current = clipAspectRatios;
  }, [clipAspectRatios]);

  useEffect(() => {
    canvasWidthRef.current = canvasWidth;
    canvasHeightRef.current = canvasHeight;
    aspectRatioRef.current = aspectRatio;
  }, [canvasWidth, canvasHeight, aspectRatio]);

  // Keep a ref of the latest `canvasFitScale` so our stable handler can read it.
  const canvasFitScaleRef = useRef<number>(canvasFitScale);
  useEffect(() => {
    canvasFitScaleRef.current = canvasFitScale;
  }, [canvasFitScale]);

  const handlePointerMove = useCallback((event: PointerEvent) => {
    const interaction = interactionRef.current;
    if (!interaction) return;

    const { previewRect, startClip } = interaction;
    const point = getPointerPoint(event, previewRect);
    const deltaX = point.x - interaction.startX;
    const deltaY = point.y - interaction.startY;

    const percentScaleX = canvasFitScaleRef.current ?? 1;
    const percentScaleY = canvasFitScaleRef.current ?? 1;

    // Use the store getter to avoid closure issues when this handler is stable
    const { updateClipTransform: storeUpdate } = useEditorStore.getState();
    storeUpdate(startClip.id, {
      positionX: (startClip.positionX ?? 50) + (deltaX / previewRect.width) * 100 * percentScaleX,
      positionY: (startClip.positionY ?? 50) + (deltaY / previewRect.height) * 100 * percentScaleY,
    });
  }, []);

  const handlePointerUp = useCallback(() => {
    clearInteraction();
    window.removeEventListener('pointermove', handlePointerMove);
    window.removeEventListener('pointerup', handlePointerUp);
  }, [clearInteraction, handlePointerMove]);

  const handleMetadataLoaded = (clipId: string, width: number, height: number) => {
    // Save the reported aspect ratio and adjust stored position so the visual
    // center of the frame does not jump when the media dimensions become known.
    const prevAspect = clipAspectRatios[clipId] ?? aspectRatio;
    const prevSource = clipSourceSizes[clipId] ?? {
      width: clips.find((c) => c.id === clipId)?.sourceWidth ?? 0,
      height: clips.find((c) => c.id === clipId)?.sourceHeight ?? 0,
    };
    const newAspect = Math.max(0.01, width / Math.max(1, height));

    // compute previous and new frame center offsets and adjust stored positions
    const previewRectLocal = previewRef.current?.getBoundingClientRect() ?? null;
    if (!previewRectLocal) {
      setClipAspectRatios((current) => ({ ...current, [clipId]: newAspect }));
      setClipSourceSizes((current) => ({ ...current, [clipId]: { width, height } }));
      return;
    }

    const clip = clips.find((c) => c.id === clipId);
    if (!clip) {
      setClipAspectRatios((current) => ({ ...current, [clipId]: newAspect }));
      setClipSourceSizes((current) => ({ ...current, [clipId]: { width, height } }));
      return;
    }

    // compute old and new frame offsets
    const displayScale = previewRectLocal.width / Math.max(1, canvasWidth);
    const oldFrameSize = getFrameSize(clip, canvasWidth, canvasHeight, prevAspect, displayScale, prevSource.width, prevSource.height);
    const newFrameSize = getFrameSize(clip, canvasWidth, canvasHeight, newAspect, displayScale, width, height);

    const oldCenterOffsetX = ((clip.cropLeft ?? 0) - (clip.cropRight ?? 0)) / 100 * oldFrameSize.width * 0.5;
    const oldCenterOffsetY = ((clip.cropTop ?? 0) - (clip.cropBottom ?? 0)) / 100 * oldFrameSize.height * 0.5;
    const newCenterOffsetX = ((clip.cropLeft ?? 0) - (clip.cropRight ?? 0)) / 100 * newFrameSize.width * 0.5;
    const newCenterOffsetY = ((clip.cropTop ?? 0) - (clip.cropBottom ?? 0)) / 100 * newFrameSize.height * 0.5;

    const deltaXpx = oldCenterOffsetX - newCenterOffsetX;
    const deltaYpx = oldCenterOffsetY - newCenterOffsetY;
    const newPosX = (clip.positionX ?? 50) + (deltaXpx / previewRectLocal.width) * 100;
    const newPosY = (clip.positionY ?? 50) + (deltaYpx / previewRectLocal.height) * 100;

    // persist new aspect ratio and adjusted position
    setClipAspectRatios((current) => ({ ...current, [clipId]: newAspect }));
    setClipSourceSizes((current) => ({ ...current, [clipId]: { width, height } }));
    if (newPosX !== clip.positionX || newPosY !== clip.positionY) {
      updateClipTransform(clipId, { positionX: newPosX, positionY: newPosY });
    }
  };

  useEffect(() => {
    if (!debugComparisonEnabled || !selectedActiveClip) {
      setDebugComparison(null);
      return;
    }

    const canvasBox = canvasRef.current?.getBoundingClientRect();
    const clipElement = previewRef.current?.querySelector(`[data-clip-id="${selectedActiveClip.id}"]`) as HTMLElement | null;
    if (!canvasBox || !clipElement) {
      setDebugComparison(null);
      return;
    }

    const previewBox = clipElement.getBoundingClientRect();
    const previewRectLocal = {
      left: previewBox.left - canvasBox.left,
      top: previewBox.top - canvasBox.top,
      width: previewBox.width,
      height: previewBox.height,
    };

    const renderRect = getRenderComparisonRect(
      selectedActiveClip,
      canvasWidth,
      canvasHeight,
      canvasBox.width,
      canvasBox.height,
      clipAspectRatios[selectedActiveClip.id] ?? aspectRatio,
      clipSourceSizes[selectedActiveClip.id]?.width ?? selectedActiveClip.sourceWidth,
      clipSourceSizes[selectedActiveClip.id]?.height ?? selectedActiveClip.sourceHeight
    );

    setDebugComparison({
      preview: previewRectLocal,
      render: renderRect,
      delta: {
        left: previewRectLocal.left - renderRect.left,
        top: previewRectLocal.top - renderRect.top,
        width: previewRectLocal.width - renderRect.width,
        height: previewRectLocal.height - renderRect.height,
      },
    });
  }, [
    debugComparisonEnabled,
    selectedActiveClip,
    clipAspectRatios,
    clipSourceSizes,
    canvasWidth,
    canvasHeight,
    canvasFitScale,
    aspectRatio,
  ]);

  const lastClipCropRef = useRef<Record<string, { left: number; right: number; top: number; bottom: number }>>({});

  useEffect(() => {
    const previewBox = previewRef.current?.getBoundingClientRect();

    if (!previewBox) {
      clips.forEach((clip) => {
        lastClipCropRef.current[clip.id] = getClipCrop(clip);
      });
      return;
    }

    const displayScale = previewBox.width / Math.max(1, canvasWidth);

    clips.forEach((clip) => {
      const previousCrop = lastClipCropRef.current[clip.id];
      const currentCrop = getClipCrop(clip);

      const cropChanged =
        !previousCrop ||
        previousCrop.left !== currentCrop.left ||
        previousCrop.right !== currentCrop.right ||
        previousCrop.top !== currentCrop.top ||
        previousCrop.bottom !== currentCrop.bottom;

      if (!cropChanged) return;

      const previousClip = {
        ...clip,
        cropLeft: previousCrop?.left ?? 0,
        cropRight: previousCrop?.right ?? 0,
        cropTop: previousCrop?.top ?? 0,
        cropBottom: previousCrop?.bottom ?? 0,
      };

      const sourceWidth = clipSourceSizes[clip.id]?.width ?? clip.sourceWidth;
      const sourceHeight = clipSourceSizes[clip.id]?.height ?? clip.sourceHeight;
      const previousFrameSize = getFrameSize(previousClip, canvasWidth, canvasHeight, aspectRatio, displayScale, sourceWidth, sourceHeight);
      const currentFrameSize = getFrameSize(clip, canvasWidth, canvasHeight, aspectRatio, displayScale, sourceWidth, sourceHeight);

      const previousOffsetX = ((previousCrop?.left ?? 0) - (previousCrop?.right ?? 0)) / 100 * previousFrameSize.width * 0.5;
      const currentOffsetX = ((currentCrop.left) - (currentCrop.right)) / 100 * currentFrameSize.width * 0.5;
      const previousOffsetY = ((previousCrop?.top ?? 0) - (previousCrop?.bottom ?? 0)) / 100 * previousFrameSize.height * 0.5;
      const currentOffsetY = ((currentCrop.top) - (currentCrop.bottom)) / 100 * currentFrameSize.height * 0.5;

      const nextPositionX = (clip.positionX ?? 50) + ((previousOffsetX - currentOffsetX) / previewBox.width) * 100;
      const nextPositionY = (clip.positionY ?? 50) + ((previousOffsetY - currentOffsetY) / previewBox.height) * 100;

      if (nextPositionX !== clip.positionX || nextPositionY !== clip.positionY) {
        updateClipTransform(clip.id, { positionX: nextPositionX, positionY: nextPositionY });
      }

      lastClipCropRef.current[clip.id] = currentCrop;
    });
  }, [clips, canvasWidth, canvasHeight, aspectRatio, clipSourceSizes]);

  const startInteraction = (clip: VideoClip, mode: TransformInteractionMode, event: React.PointerEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setSelectedClipId(clip.id);

    const previewRect = previewRef.current?.getBoundingClientRect();
    if (!previewRect) return;

    const point = getPointerPoint(event.nativeEvent, previewRect);

    interactionRef.current = {
      clipId: clip.id,
      mode,
      startX: point.x,
      startY: point.y,
      startClip: clip,
      previewRect,
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  };

  useEffect(() => () => {
    window.removeEventListener('pointermove', handlePointerMove);
    window.removeEventListener('pointerup', handlePointerUp);
  }, []);

  

  useEffect(() => {
    const updatePreviewRect = () => {
        const rect = canvasRef.current?.getBoundingClientRect() ?? previewRef.current?.getBoundingClientRect();
        setPreviewRect(rect ? rect : null);
    };

    updatePreviewRect();
    window.addEventListener('resize', updatePreviewRect);

    return () => {
      window.removeEventListener('resize', updatePreviewRect);
    };
  }, [aspectRatio, previewWidth]);

  useEffect(() => {
    const updateViewportRect = () => {
      const rect = viewportRef.current?.getBoundingClientRect();
      setViewportRect(rect ? rect : null);
    };

    updateViewportRect();
    window.addEventListener('resize', updateViewportRect);

    return () => {
      window.removeEventListener('resize', updateViewportRect);
    };
  }, [aspectRatio, previewWidth]);

  usePlaybackAnimation({
    isPlaying,
    currentTime,
    duration,
    onTimeUpdate: setCurrentTime,
    onPlaybackEnd: () => {
      setIsPlaying(false);
      setCurrentTime(duration);
    },
  });

  return (
    <div
      className="relative bg-black rounded-lg overflow-hidden shadow-2xl flex items-center justify-center"
      style={{ aspectRatio, width: previewWidth, maxHeight: '66vh' }}
      onPointerDown={() => setSelectedClipId(null)}
    >
      <div ref={viewportRef} className="absolute inset-0 p-3 flex items-center justify-center">
        <div
          ref={canvasRef}
          className="bg-black rounded-md relative overflow-hidden"
          style={{ width: canvasDisplayWidth, height: canvasDisplayHeight, maxWidth: '100%', maxHeight: '100%' }}
        >
          <div style={{ position: 'absolute', left: 8, top: 8, zIndex: 2100 }}>
            <button
              type="button"
              onClick={() => setDebugComparisonEnabled((value) => !value)}
              className="rounded-md border border-zinc-700 bg-black/70 px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-zinc-800"
            >
              {debugComparisonEnabled ? 'Hide compare' : 'Show compare'}
            </button>
          </div>

          <div ref={previewRef} className="absolute inset-0">
            {activeVideoClips.length > 0 ? (
              activeVideoClips.map((clip) => {
                return isImageClip(clip) ? (
                  <PreviewImageClip
                    key={clip.id}
                    clip={clip}
                    isSelected={selectedClipId === clip.id}
                    canvasWidth={canvasWidth}
                    canvasHeight={canvasHeight}
                    canvasDisplayWidth={canvasDisplayWidth}
                    canvasDisplayHeight={canvasDisplayHeight}
                    mediaAspectRatio={clipAspectRatios[clip.id] ?? aspectRatio}
                    sourceWidth={clipSourceSizes[clip.id]?.width ?? clip.sourceWidth}
                    sourceHeight={clipSourceSizes[clip.id]?.height ?? clip.sourceHeight}
                    onSelect={(activeClip) => setSelectedClipId(activeClip.id)}
                    onMetadataLoaded={(clipId, width, height) => {
                      if (width > 0 && height > 0) {
                        handleMetadataLoaded(clipId, width, height);
                      }
                    }}
                    
                  />
                ) : (
                  <PreviewVideoClip
                    key={clip.id}
                    clip={clip}
                    currentTime={currentTime}
                    isPlaying={isPlaying}
                    isSelected={selectedClipId === clip.id}
                    canvasWidth={canvasWidth}
                    canvasHeight={canvasHeight}
                    canvasDisplayWidth={canvasDisplayWidth}
                    canvasDisplayHeight={canvasDisplayHeight}
                    mediaAspectRatio={clipAspectRatios[clip.id] ?? aspectRatio}
                    sourceWidth={clipSourceSizes[clip.id]?.width ?? clip.sourceWidth}
                    sourceHeight={clipSourceSizes[clip.id]?.height ?? clip.sourceHeight}
                    onSelect={(activeClip) => setSelectedClipId(activeClip.id)}
                    onMetadataLoaded={(clipId, width, height) => {
                      if (width > 0 && height > 0) {
                        handleMetadataLoaded(clipId, width, height);
                      }
                    }}
                    
                  />
                );
              })
            ) : (
              <div className="w-full h-full bg-black flex flex-col items-center justify-center" />
            )}

            {selectedActiveClip && previewRect ? (
              <PreviewTransformOverlay
                clip={selectedActiveClip}
                canvasWidth={canvasWidth}
                canvasHeight={canvasHeight}
                canvasDisplayWidth={canvasDisplayWidth}
                canvasDisplayHeight={canvasDisplayHeight}
                mediaAspectRatio={selectedMediaAspectRatio}
                sourceWidth={clipSourceSizes[selectedActiveClip.id]?.width ?? selectedActiveClip.sourceWidth}
                sourceHeight={clipSourceSizes[selectedActiveClip.id]?.height ?? selectedActiveClip.sourceHeight}
                onStart={startInteraction}
              />
            ) : null}

            {activeAudioClips.map((clip) => (
              <PreviewAudioClip
                key={clip.id}
                clip={clip}
                currentTime={currentTime}
                isPlaying={isPlaying}
              />
            ))}

            {debugComparisonEnabled && debugComparison ? (
              <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 2200 }}>
                <div
                  className="absolute border-2 border-green-400"
                  style={{
                    left: `${debugComparison.preview.left}px`,
                    top: `${debugComparison.preview.top}px`,
                    width: `${debugComparison.preview.width}px`,
                    height: `${debugComparison.preview.height}px`,
                  }}
                />
                <div
                  className="absolute border-2 border-red-400 border-dashed"
                  style={{
                    left: `${debugComparison.render.left}px`,
                    top: `${debugComparison.render.top}px`,
                    width: `${debugComparison.render.width}px`,
                    height: `${debugComparison.render.height}px`,
                  }}
                />
                <div className="absolute left-2 top-12 rounded-md border border-zinc-700 bg-black/80 px-3 py-2 text-[11px] text-zinc-100 shadow-lg">
                  <div className="font-semibold text-white">Preview vs render</div>
                  <div>preview: {Math.round(debugComparison.preview.left)}, {Math.round(debugComparison.preview.top)}, {Math.round(debugComparison.preview.width)} x {Math.round(debugComparison.preview.height)}</div>
                  <div>render: {Math.round(debugComparison.render.left)}, {Math.round(debugComparison.render.top)}, {Math.round(debugComparison.render.width)} x {Math.round(debugComparison.render.height)}</div>
                  <div>delta: {debugComparison.delta.left.toFixed(2)}, {debugComparison.delta.top.toFixed(2)}, {debugComparison.delta.width.toFixed(2)} x {debugComparison.delta.height.toFixed(2)}</div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
      
      <div className="absolute top-4 right-4 bg-black/60 px-3 py-1 rounded-full text-xs font-mono text-white border border-white/10">
        {Math.floor(currentTime / 60)}:
        {Math.floor(currentTime % 60).toString().padStart(2, '0')}:
        {Math.floor((currentTime % 1) * 100).toString().padStart(2, '0')}
      </div>
    </div>
  );
}