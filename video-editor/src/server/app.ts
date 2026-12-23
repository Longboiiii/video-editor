import express, { Request, Response } from 'express';
import cors from 'cors';
import path from 'path';
import { mkdir } from 'fs/promises';
import { spawn } from 'child_process';
import { v4 as uuid } from 'uuid';
import multer from 'multer';
import ffmpegStatic from 'ffmpeg-static';
import { initializeDatabase as defaultInitializeDatabase, pool as defaultPool } from './db';
import { createRenderJob as defaultCreateRenderJob, getRenderJob as defaultGetRenderJob } from './renderJobs';
import type { RenderClip } from '@/types/render';

export interface ServerDependencies {
  initializeDatabase?: typeof defaultInitializeDatabase;
  pool?: typeof defaultPool;
  createRenderJob?: typeof defaultCreateRenderJob;
  getRenderJob?: typeof defaultGetRenderJob;
  extractAudioClip?: (clip: RenderClip) => Promise<{ url: string; name: string }>;
  now?: () => Date;
  uuid?: () => string;
}

export function createApp(dependencies: ServerDependencies = {}) {
  const initializeDatabase = dependencies.initializeDatabase ?? defaultInitializeDatabase;
  const pool = dependencies.pool ?? defaultPool;
  const createRenderJob = dependencies.createRenderJob ?? defaultCreateRenderJob;
  const getRenderJob = dependencies.getRenderJob ?? defaultGetRenderJob;
  const extractAudioClip = dependencies.extractAudioClip ?? (async (clip: RenderClip) => {
    const outputName = `audio_${clip.id}_${idFactory()}.m4a`;
    const outputPath = path.join(rendersDir, outputName);
    const sourcePath = resolveClipPath(clip.url);
    const ffmpegBinary = process.env.FFMPEG_PATH || ffmpegStatic || 'ffmpeg';

    await new Promise<void>((resolve, reject) => {
      const ffmpeg = spawn(ffmpegBinary, [
        '-y',
        '-ss', `${clip.startOffset}`,
        '-t', `${clip.duration}`,
        '-i', sourcePath,
        '-vn',
        '-c:a', 'aac',
        '-b:a', '192k',
        '-movflags', '+faststart',
        outputPath,
      ], { stdio: ['ignore', 'ignore', 'pipe'] });

      let stderr = '';
      ffmpeg.stderr.on('data', (buffer) => {
        stderr += buffer.toString();
      });
      ffmpeg.on('error', (err) => reject(new Error(`FFmpeg error: ${err.message}`)));
      ffmpeg.on('close', (code) => {
        if (code === 0) {
          resolve();
          return;
        }

        const details = stderr.trim().split(/\r?\n/).slice(-6).join(' | ');
        reject(new Error(details ? `FFmpeg exited with code ${code}: ${details}` : `FFmpeg exited with code ${code}`));
      });
    });

    return { url: `/renders/${outputName}`, name: `${clip.name} audio` };
  });
  const idFactory = dependencies.uuid ?? uuid;
  const now = dependencies.now ?? (() => new Date());
  const resolveClipPath = (url: string): string => {
    if (url.startsWith('/')) {
      return path.join(process.cwd(), 'public', url.replace(/^\//, ''));
    }
    throw new Error(`Unsupported clip URL for server rendering: ${url}`);
  };

  const app = express();
  const port = process.env.BACKEND_PORT || 3001;
  const publicDir = path.join(process.cwd(), 'public');

  app.use(cors({
    origin: ['http://localhost:3000', 'http://localhost:3002', 'http://127.0.0.1:3000', 'http://127.0.0.1:3002'],
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  }));
  app.use(express.json({ limit: '50mb' }));
  app.use('/uploads', express.static(path.join(publicDir, 'uploads')));
  app.use('/renders', express.static(path.join(publicDir, 'renders')));

  const uploadsDir = path.join(process.cwd(), 'public', 'uploads');
  const rendersDir = path.join(process.cwd(), 'public', 'renders');

  const storage = multer.diskStorage({
    destination: uploadsDir,
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname);
      const name = path.basename(file.originalname, ext);
      const safe = name.replace(/[^a-zA-Z0-9._-]/g, '_');
      cb(null, `${safe}_${idFactory()}${ext}`);
    },
  });

  const upload = multer({ storage });

  async function ensureDirs() {
    await mkdir(uploadsDir, { recursive: true });
    await mkdir(rendersDir, { recursive: true });
  }

  app.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', backend: true });
  });

  app.use((req: Request, _res: Response, next) => {
    if (!req.path.includes('_next')) {
      console.log(`[${now().toISOString()}] ${req.method} ${req.path}`);
    }
    next();
  });

  app.post('/api/upload', upload.single('file'), (_req: Request, res: Response) => {
    if (!_req.file) {
      return res.status(400).json({ error: 'File required' });
    }
    res.json({
      url: `/uploads/${_req.file.filename}`,
      name: _req.file.originalname,
      size: _req.file.size,
    });
  });

  app.post('/api/extract-audio', async (req: Request, res: Response) => {
    try {
      const clip = req.body?.clip as RenderClip | undefined;

      if (!clip?.url) {
        return res.status(400).json({ error: 'Clip required' });
      }

      const extracted = await extractAudioClip(clip);
      res.json(extracted);
    } catch (error) {
      console.error('❌ Extract audio error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to extract audio' });
    }
  });

  app.post('/api/render', async (req: Request, res: Response) => {
    try {
      console.log('📥 Render request received');
      const { clips, options } = req.body as { clips: any[]; options: any };

      if (!clips?.length) {
        console.warn('⚠️ No clips provided');
        return res.status(400).json({ error: 'No clips provided' });
      }

      console.log(`📹 Processing ${clips.length} clips with options:`, options);
      const job = createRenderJob({ clips, options });
      const { id: jobId } = job;
      console.log(`✓ Job created: ${jobId}`);

      try {
        await pool.query(
          'INSERT INTO render_jobs (id, status, progress, options) VALUES ($1, $2, $3, $4)',
          [jobId, 'queued', 0, JSON.stringify(options)]
        );
      } catch (dbErr) {
        console.warn('⚠️ Database not available, job stored in memory only');
      }

      res.json({ jobId });
    } catch (error) {
      console.error('❌ Render submit error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to submit render job' });
    }
  });

  app.get('/api/render/:jobId', async (req: Request, res: Response) => {
    try {
      const { jobId } = req.params;

      const memoryJob = getRenderJob(jobId);
      if (memoryJob) {
        return res.json(memoryJob);
      }

      try {
        const result = await pool.query(
          'SELECT * FROM render_jobs WHERE id = $1',
          [jobId]
        );

        if (result.rows.length) {
          const job = result.rows[0];
          return res.json({
            id: job.id,
            status: job.status,
            progress: job.progress,
            message: job.message,
            error: job.error,
            downloadUrl: job.download_url,
            createdAt: job.created_at,
            updatedAt: job.updated_at,
          });
        }
      } catch (dbErr) {
        // DB unavailable, fallback to returning pending status
      }

      res.json({
        id: jobId,
        status: 'queued',
        progress: 0,
        message: 'Job queued',
        error: null,
        downloadUrl: null,
        createdAt: now().toISOString(),
        updatedAt: now().toISOString(),
      });
    } catch (error) {
      console.error('❌ Get job error:', error);
      res.status(500).json({ error: 'Failed to fetch job' });
    }
  });

  app.post('/api/projects', async (req: Request, res: Response) => {
    try {
      const { name, clips } = req.body;
      const projectId = idFactory();

      await pool.query(
        'INSERT INTO projects (id, name, clips) VALUES ($1, $2, $3)',
        [projectId, name || 'Untitled', JSON.stringify(clips || [])]
      );

      res.json({ id: projectId, name: name || 'Untitled', clips: clips || [] });
    } catch (error) {
      console.error('Create project error:', error);
      res.status(500).json({ error: 'Failed to create project' });
    }
  });

  app.get('/api/projects/:projectId', async (req: Request, res: Response) => {
    try {
      const result = await pool.query('SELECT * FROM projects WHERE id = $1', [
        req.params.projectId,
      ]);

      if (!result.rows.length) {
        return res.status(404).json({ error: 'Project not found' });
      }

      const project = result.rows[0];
      res.json({
        id: project.id,
        name: project.name,
        clips: project.clips,
        createdAt: project.created_at,
        updatedAt: project.updated_at,
      });
    } catch (error) {
      console.error('Get project error:', error);
      res.status(500).json({ error: 'Failed to fetch project' });
    }
  });

  app.put('/api/projects/:projectId', async (req: Request, res: Response) => {
    try {
      const { name, clips } = req.body;

      await pool.query(
        'UPDATE projects SET name = $1, clips = $2, updated_at = NOW() WHERE id = $3',
        [name, JSON.stringify(clips), req.params.projectId]
      );

      res.json({ id: req.params.projectId, name, clips });
    } catch (error) {
      console.error('Update project error:', error);
      res.status(500).json({ error: 'Failed to update project' });
    }
  });

  app.delete('/api/projects/:projectId', async (req: Request, res: Response) => {
    try {
      await pool.query('DELETE FROM projects WHERE id = $1', [req.params.projectId]);
      res.json({ success: true });
    } catch (error) {
      console.error('Delete project error:', error);
      res.status(500).json({ error: 'Failed to delete project' });
    }
  });

  return { app, ensureDirs, initializeDatabase, port };
}
