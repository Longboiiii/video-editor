import { ExportOptions } from '@/utils/exportOptions';

export interface RenderClip {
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

export interface RenderRequestPayload {
  clips: RenderClip[];
  options: ExportOptions;
}

export type RenderJobStatus = 'queued' | 'processing' | 'completed' | 'failed';

export interface RenderJob {
  id: string;
  status: RenderJobStatus;
  progress: number;
  message?: string;
  error?: string;
  outputPath?: string;
  downloadUrl?: string;
  createdAt: string;
  updatedAt: string;
  options: ExportOptions;
}
