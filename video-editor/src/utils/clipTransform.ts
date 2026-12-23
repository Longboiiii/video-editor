import type { VideoClip } from '@/store/useEditorStore';

export const DEFAULT_CLIP_POSITION = 50;
export const DEFAULT_CLIP_SCALE = 100;
export const DEFAULT_CLIP_ROTATION = 0;
export const DEFAULT_CLIP_CROP = 0;
export const MAX_CLIP_CROP = 45;

export function clampClipScale(scale: number): number {
  return Math.max(10, Math.min(400, scale));
}

export function clampClipRotation(rotation: number): number {
  return Math.max(-180, Math.min(180, rotation));
}

export function clampClipPosition(position: number): number {
  return Math.max(0, Math.min(100, position));
}

export function clampClipCrop(crop: number): number {
  return Math.max(0, Math.min(MAX_CLIP_CROP, crop));
}

export function getClipPositionX(clip: Pick<VideoClip, 'positionX'>): number {
  return clip.positionX ?? DEFAULT_CLIP_POSITION;
}

export function getClipPositionY(clip: Pick<VideoClip, 'positionY'>): number {
  return clip.positionY ?? DEFAULT_CLIP_POSITION;
}

export function getClipScale(clip: Pick<VideoClip, 'scale'>): number {
  return clip.scale ?? DEFAULT_CLIP_SCALE;
}

export function getClipRotation(clip: Pick<VideoClip, 'rotation'>): number {
  return clip.rotation ?? DEFAULT_CLIP_ROTATION;
}

export function getClipCrop(clip: Pick<VideoClip, 'cropLeft' | 'cropRight' | 'cropTop' | 'cropBottom'>) {
  return {
    left: clip.cropLeft ?? DEFAULT_CLIP_CROP,
    right: clip.cropRight ?? DEFAULT_CLIP_CROP,
    top: clip.cropTop ?? DEFAULT_CLIP_CROP,
    bottom: clip.cropBottom ?? DEFAULT_CLIP_CROP,
  };
}

export function getCroppedAspectRatio(
  clip: Pick<VideoClip, 'cropLeft' | 'cropRight' | 'cropTop' | 'cropBottom'>,
  mediaAspectRatio: number
): number {
  const crop = getClipCrop(clip);
  const widthFactor = Math.max(0.05, 1 - crop.left / 100 - crop.right / 100);
  const heightFactor = Math.max(0.05, 1 - crop.top / 100 - crop.bottom / 100);

  return mediaAspectRatio * (widthFactor / heightFactor);
}

function getContainedMediaSize(containerWidth: number, containerHeight: number, aspectRatio: number) {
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
}

function rotateBoundsSize(width: number, height: number, rotationDeg: number) {
  const radians = (Math.abs(rotationDeg) * Math.PI) / 180;
  const sin = Math.sin(radians);
  const cos = Math.cos(radians);

  return {
    width: Math.abs(width * cos) + Math.abs(height * sin),
    height: Math.abs(width * sin) + Math.abs(height * cos),
  };
}

export function getClipRenderSize(
  clip: Pick<VideoClip, 'scale' | 'rotation' | 'cropLeft' | 'cropRight' | 'cropTop' | 'cropBottom' | 'sourceWidth' | 'sourceHeight'>,
  canvasWidth: number,
  canvasHeight: number,
  mediaAspectRatio: number
): { width: number; height: number } {
  const scale = getClipScale(clip) / 100;
  const crop = getClipCrop(clip);
  const hasSourceSize = clip.sourceWidth && clip.sourceWidth > 0 && clip.sourceHeight && clip.sourceHeight > 0;
  const baseSize = hasSourceSize
    ? { width: clip.sourceWidth!, height: clip.sourceHeight! }
    : getContainedMediaSize(canvasWidth, canvasHeight, mediaAspectRatio);

  const widthFactor = Math.max(0.05, 1 - crop.left / 100 - crop.right / 100);
  const heightFactor = Math.max(0.05, 1 - crop.top / 100 - crop.bottom / 100);
  const croppedWidth = hasSourceSize ? baseSize.width * widthFactor : baseSize.width;
  const croppedHeight = hasSourceSize ? baseSize.height * heightFactor : baseSize.height;
  const rotated = rotateBoundsSize(croppedWidth, croppedHeight, getClipRotation(clip));

  return {
    width: Math.max(2, Math.floor(rotated.width * scale)),
    height: Math.max(2, Math.floor(rotated.height * scale)),
  };
}

export function getClipCenterPositionBounds(
  clip: Pick<VideoClip, 'scale' | 'rotation' | 'cropLeft' | 'cropRight' | 'cropTop' | 'cropBottom' | 'sourceWidth' | 'sourceHeight'>,
  canvasWidth: number,
  canvasHeight: number,
  mediaAspectRatio: number
): { minX: number; maxX: number; minY: number; maxY: number } {
  const renderSize = getClipRenderSize(clip, canvasWidth, canvasHeight, mediaAspectRatio);
  const halfX = (renderSize.width / Math.max(1, canvasWidth)) * 50;
  const halfY = (renderSize.height / Math.max(1, canvasHeight)) * 50;

  return {
    minX: Math.min(halfX, 100 - halfX),
    maxX: Math.max(halfX, 100 - halfX),
    minY: Math.min(halfY, 100 - halfY),
    maxY: Math.max(halfY, 100 - halfY),
  };
}

export function buildClipTransformFilters(
  clip: Pick<VideoClip, 'positionX' | 'positionY' | 'scale' | 'rotation' | 'cropLeft' | 'cropRight' | 'cropTop' | 'cropBottom' | 'opacity' | 'sourceWidth' | 'sourceHeight'>,
  canvasWidth: number,
  canvasHeight: number
): {
  filter: string;
  overlayX: string;
  overlayY: string;
} {
  const positionX = getClipPositionX(clip);
  const positionY = getClipPositionY(clip);
  const scale = getClipScale(clip) / 100;
  const rotation = getClipRotation(clip);
  const crop = getClipCrop(clip);
  const opacity = clip.opacity ?? 1;

  const cropWidth = `'max(2\\,iw*(1-${crop.left}/100-${crop.right}/100))'`;
  const cropHeight = `'max(2\\,ih*(1-${crop.top}/100-${crop.bottom}/100))'`;
  const cropX = `'iw*${crop.left}/100'`;
  const cropY = `'ih*${crop.top}/100'`;

  // Scale relative to the source media size so clips with smaller native
  // dimensions appear smaller at 100% scale.
  const scaledFactorW = `'max(2\\,iw*${scale})'`;
  const scaledFactorH = `'max(2\\,ih*${scale})'`;
  const hasRotation = Math.abs(rotation) > 0.0001;

  const filterParts = [
    `crop=w=${cropWidth}:h=${cropHeight}:x=${cropX}:y=${cropY}`,
    `format=rgba`,
    `scale=w=${scaledFactorW}:h=${scaledFactorH}`,
    `setsar=1`,
    `colorchannelmixer=aa=${opacity}`,
  ];

  // Avoid the rotate filter at 0deg because it can introduce subtle edge loss.
  if (hasRotation) {
    filterParts.splice(1, 0, `rotate=${rotation}*PI/180:ow=rotw(iw):oh=roth(ih):fillcolor=black@0`);
  }

  const filter = filterParts.join(',');

  return {
    filter,
    // Include crop center offset so overlay positioning matches preview calculations.
    // Offset = (crop.left - crop.right)/100 * overlay_w * 0.5
    overlayX: `main_w*${positionX}/100-overlay_w/2+overlay_w*(${crop.left}-${crop.right})/200`,
    // Offset = (crop.top - crop.bottom)/100 * overlay_h * 0.5
    overlayY: `main_h*${positionY}/100-overlay_h/2+overlay_h*(${crop.top}-${crop.bottom})/200`,
  };
}
