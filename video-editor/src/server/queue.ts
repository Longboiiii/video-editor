import { Queue, Worker } from 'bullmq';
import { randomUUID } from 'crypto';
import type { CanvasPreset } from '@/utils/exportOptions';

const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';

// Suppress Redis connection errors during development
const queue = new Queue('video-render', {
  connection: {
    url: redisUrl,
  },
  defaultJobOptions: {
    attempts: 2,
    backoff: {
      type: 'exponential',
      delay: 2000,
    },
  },
});

// Silently handle connection errors
queue.on('error', () => {
  // Suppress Redis connection errors in dev
});

export const renderQueue = queue;

export interface RenderJobData {
  jobId: string;
  clips: Array<{
    id: string;
    url: string;
    startTime: number;
    startOffset: number;
    duration: number;
    name: string;
    layer: number;
    volume?: number;
  }>;
  options: {
    format: string;
    quality: string;
    canvasPreset?: CanvasPreset;
    filename: string;
  };
}

export async function submitRenderJob(data: Omit<RenderJobData, 'jobId'>) {
  const jobId = randomUUID();
  const job = await renderQueue.add('render-video', {
    ...data,
    jobId,
  } as RenderJobData, {
    jobId,
    priority: 5,
  });

  return { jobId, bullJobId: job.id };
}

export async function getRenderJobStatus(jobId: string) {
  const job = await renderQueue.getJob(jobId);
  if (!job) return null;

  return {
    id: job.id,
    status: await job.getState(),
    progress: (job.progress as any) || 0,
    data: job.data,
  };
}
