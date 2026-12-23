export type VideoFormat = 'mp4' | 'webm' | 'mov';
export type VideoQuality = 'ultrafast' | 'fast' | 'medium' | 'slow' | 'veryslow';
export type CanvasPreset = '1:1' | '3:4' | '4:3' | '16:9' | '9:16' | '21:9';

export const DEFAULT_CANVAS_BASE_SIZE = 1080;
export const DEFAULT_AUDIO_BITRATE = 128;

export interface CanvasPresetInfo {
  label: string;
  ratio: number;
}

export interface ExportOptions {
  format: VideoFormat;
  quality: VideoQuality;
  canvasPreset?: CanvasPreset;
  filename: string;
}

export const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
  format: 'mp4',
  quality: 'ultrafast',
  canvasPreset: '16:9',
  filename: `my_movie_${Date.now()}`,
};

export const CANVAS_PRESET_INFO: Record<CanvasPreset, CanvasPresetInfo> = {
  '1:1': { label: 'Square', ratio: 1 },
  '3:4': { label: 'Portrait 3:4', ratio: 3 / 4 },
  '4:3': { label: 'Landscape 4:3', ratio: 4 / 3 },
  '16:9': { label: 'Widescreen 16:9', ratio: 16 / 9 },
  '9:16': { label: 'Vertical 9:16', ratio: 9 / 16 },
  '21:9': { label: 'Cinematic 21:9', ratio: 21 / 9 },
};

export function getCanvasDimensionsFromPreset(
  canvasPreset: CanvasPreset = '16:9',
  baseSize: number = DEFAULT_CANVAS_BASE_SIZE
): { width: number; height: number } {
  const ratio = CANVAS_PRESET_INFO[canvasPreset].ratio;

  if (!Number.isFinite(baseSize) || baseSize <= 0) {
    return {
      width: Math.round(DEFAULT_CANVAS_BASE_SIZE * ratio),
      height: DEFAULT_CANVAS_BASE_SIZE,
    };
  }

  if (ratio >= 1) {
    return {
      width: Math.round(baseSize * ratio),
      height: baseSize,
    };
  }

  return {
    width: baseSize,
    height: Math.round(baseSize / ratio),
  };
}

// Format info for UI
export const FORMAT_INFO: Record<VideoFormat, { ext: string; codec: string; mimeType: string }> = {
  mp4: { ext: 'mp4', codec: 'libx264', mimeType: 'video/mp4' },
  webm: { ext: 'webm', codec: 'libvpx-vp9', mimeType: 'video/webm' },
  mov: { ext: 'mov', codec: 'libx264', mimeType: 'video/quicktime' },
};

// Quality presets (faster = lower quality but quicker export)
export const QUALITY_INFO: Record<VideoQuality, { label: string; estimatedTime: string }> = {
  ultrafast: { label: 'Ultra Fast', estimatedTime: '1-2 min' },
  fast: { label: 'Fast', estimatedTime: '2-4 min' },
  medium: { label: 'Medium', estimatedTime: '4-8 min' },
  slow: { label: 'Slow', estimatedTime: '10-20 min' },
  veryslow: { label: 'Very Slow', estimatedTime: '20+ min' },
};
