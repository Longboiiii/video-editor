// @vitest-environment node
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { mkdir, rm } from 'fs/promises';
import path from 'path';
import { createApp } from './app';
import type { RenderJob } from '@/types/render';

const uploadsDir = path.join(process.cwd(), 'public', 'uploads');
const rendersDir = path.join(process.cwd(), 'public', 'renders');

const basePool = () => ({
  query: vi.fn(),
});

const makeApp = (overrides: Partial<Parameters<typeof createApp>[0]> = {}) => {
  const pool = basePool();
  const renderJob: RenderJob = {
    id: 'job-1',
    status: 'queued',
    progress: 0,
    message: 'Queued',
    createdAt: '2026-05-26T00:00:00.000Z',
    updatedAt: '2026-05-26T00:00:00.000Z',
    options: {
      format: 'mp4',
      quality: 'medium',
      filename: 'output',
    },
  };

  const created = createApp({
    pool: pool as any,
    createRenderJob: vi.fn(() => ({ id: 'job-1' } as any)),
    getRenderJob: vi.fn(() => renderJob),
    uuid: () => 'uuid-1',
    now: () => new Date('2026-05-26T00:00:00.000Z'),
    ...overrides,
  });

  return { ...created, pool, renderJob };
};

beforeEach(async () => {
  await mkdir(uploadsDir, { recursive: true });
  await mkdir(rendersDir, { recursive: true });
});

afterEach(async () => {
  await rm(uploadsDir, { recursive: true, force: true });
  await rm(rendersDir, { recursive: true, force: true });
});

describe('backend app', () => {
  it('returns health status', async () => {
    const { app } = makeApp();

    await request(app)
      .get('/health')
      .expect(200)
      .expect(({ body }) => {
        expect(body).toEqual({ status: 'ok', backend: true });
      });
  });

  it('rejects uploads without a file', async () => {
    const { app } = makeApp();

    await request(app)
      .post('/api/upload')
      .expect(400)
      .expect(({ body }) => {
        expect(body).toEqual({ error: 'File required' });
      });
  });

  it('accepts uploads and sanitizes the filename', async () => {
    const { app } = makeApp();

    await request(app)
      .post('/api/upload')
      .attach('file', Buffer.from('video-bytes'), 'My clip!.mp4')
      .expect(200)
      .expect(({ body }) => {
        expect(body.name).toBe('My clip!.mp4');
        expect(body.size).toBe(11);
        expect(body.url).toMatch(/^\/uploads\/My_clip__uuid-1\.mp4$/);
      });
  });

  it('rejects render requests without clips', async () => {
    const { app } = makeApp();

    await request(app)
      .post('/api/render')
      .send({ clips: [], options: { format: 'mp4' } })
      .expect(400)
      .expect(({ body }) => {
        expect(body).toEqual({ error: 'No clips provided' });
      });
  });

  it('queues render jobs and stores them in the database when possible', async () => {
    const pool = basePool();
    pool.query.mockResolvedValue({ rows: [] });
    const createRenderJob = vi.fn(() => ({ id: 'job-1' } as any));
    const { app } = createApp({
      pool: pool as any,
      createRenderJob,
      getRenderJob: vi.fn(() => null),
      uuid: () => 'uuid-1',
      now: () => new Date('2026-05-26T00:00:00.000Z'),
    });

    await request(app)
      .post('/api/render')
      .send({
        clips: [
          {
            id: 'clip-a',
            url: '/uploads/clip-a.mp4',
            startTime: 0,
            startOffset: 0,
            duration: 2,
            name: 'Clip A',
            layer: 0,
          },
        ],
        options: {
          format: 'mp4',
          quality: 'medium',
          filename: 'output',
        },
      })
      .expect(200)
      .expect(({ body }) => {
        expect(body).toEqual({ jobId: 'job-1' });
      });

    expect(createRenderJob).toHaveBeenCalledTimes(1);
    expect(pool.query).toHaveBeenCalledWith(
      'INSERT INTO render_jobs (id, status, progress, options) VALUES ($1, $2, $3, $4)',
      ['job-1', 'queued', 0, JSON.stringify({
        format: 'mp4',
        quality: 'medium',
        filename: 'output',
      })]
    );
  });

  it('extracts audio from a clip and returns a reusable url', async () => {
    const extractAudioClip = vi.fn(async (clip: { id: string; name: string }) => ({
      url: '/renders/audio-clip.m4a',
      name: `${clip.name} audio`,
    }));

    const { app } = createApp({
      pool: basePool() as any,
      createRenderJob: vi.fn(() => ({ id: 'job-1' } as any)),
      getRenderJob: vi.fn(() => null),
      extractAudioClip,
      uuid: () => 'uuid-1',
      now: () => new Date('2026-05-26T00:00:00.000Z'),
    });

    await request(app)
      .post('/api/extract-audio')
      .send({
        clip: {
          id: 'clip-a',
          url: '/uploads/clip-a.mp4',
          startTime: 5,
          startOffset: 1,
          duration: 4,
          name: 'Clip A',
          layer: 0,
        },
      })
      .expect(200)
      .expect(({ body }) => {
        expect(body).toEqual({ url: '/renders/audio-clip.m4a', name: 'Clip A audio' });
      });

    expect(extractAudioClip).toHaveBeenCalledWith(expect.objectContaining({
      id: 'clip-a',
      url: '/uploads/clip-a.mp4',
    }));
  });

  it('returns the in-memory job before consulting the database', async () => {
    const pool = basePool();
    pool.query.mockRejectedValue(new Error('DB should not be hit'));
    const memoryJob = {
      id: 'job-1',
      status: 'completed',
      progress: 100,
      createdAt: '2026-05-26T00:00:00.000Z',
      updatedAt: '2026-05-26T00:00:00.000Z',
      options: {
        format: 'mp4',
        quality: 'medium',
        filename: 'output',
      },
      downloadUrl: '/renders/job-1.mp4',
    };

    const { app } = createApp({
      pool: pool as any,
      createRenderJob: vi.fn(() => ({ id: 'job-1' } as any)),
      getRenderJob: vi.fn(() => memoryJob as any),
      uuid: () => 'uuid-1',
      now: () => new Date('2026-05-26T00:00:00.000Z'),
    });

    await request(app)
      .get('/api/render/job-1')
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          id: 'job-1',
          status: 'completed',
          progress: 100,
          downloadUrl: '/renders/job-1.mp4',
        });
      });

    expect(pool.query).not.toHaveBeenCalled();
  });

  it('returns a queued fallback when the job is unknown and the database is unavailable', async () => {
    const pool = basePool();
    pool.query.mockRejectedValue(new Error('db down'));
    const { app } = createApp({
      pool: pool as any,
      createRenderJob: vi.fn(() => ({ id: 'job-1' } as any)),
      getRenderJob: vi.fn(() => null),
      uuid: () => 'uuid-1',
      now: () => new Date('2026-05-26T00:00:00.000Z'),
    });

    await request(app)
      .get('/api/render/job-404')
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          id: 'job-404',
          status: 'queued',
          progress: 0,
          message: 'Job queued',
          error: null,
          downloadUrl: null,
        });
      });
  });

  it('supports project CRUD and missing-project regression cases', async () => {
    const pool = basePool();
    pool.query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ id: 'project-1', name: 'Project One', clips: [{ id: 'clip-a' }], created_at: '2026-05-26T00:00:00.000Z', updated_at: '2026-05-26T00:00:00.000Z' }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    const { app } = createApp({
      pool: pool as any,
      createRenderJob: vi.fn(() => ({ id: 'job-1' } as any)),
      getRenderJob: vi.fn(() => null),
      uuid: () => 'project-1',
      now: () => new Date('2026-05-26T00:00:00.000Z'),
    });

    await request(app)
      .post('/api/projects')
      .send({ name: 'Project One', clips: [{ id: 'clip-a' }] })
      .expect(200)
      .expect(({ body }) => {
        expect(body).toEqual({ id: 'project-1', name: 'Project One', clips: [{ id: 'clip-a' }] });
      });

    await request(app)
      .get('/api/projects/project-1')
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          id: 'project-1',
          name: 'Project One',
          clips: [{ id: 'clip-a' }],
        });
      });

    await request(app)
      .get('/api/projects/missing')
      .expect(404)
      .expect(({ body }) => {
        expect(body).toEqual({ error: 'Project not found' });
      });

    await request(app)
      .put('/api/projects/project-1')
      .send({ name: 'Renamed', clips: [] })
      .expect(200)
      .expect(({ body }) => {
        expect(body).toEqual({ id: 'project-1', name: 'Renamed', clips: [] });
      });

    await request(app)
      .delete('/api/projects/project-1')
      .expect(200)
      .expect(({ body }) => {
        expect(body).toEqual({ success: true });
      });
  });
});
