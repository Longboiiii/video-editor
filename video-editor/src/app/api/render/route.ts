import { NextResponse } from 'next/server';
import { createRenderJob } from '@/server/renderJobs';
import { RenderRequestPayload } from '@/types/render';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  try {
    const payload = (await req.json()) as RenderRequestPayload;

    if (!payload?.clips || !Array.isArray(payload.clips) || payload.clips.length === 0) {
      return NextResponse.json({ error: 'No clips provided' }, { status: 400 });
    }

    if (!payload?.options) {
      return NextResponse.json({ error: 'Export options are required' }, { status: 400 });
    }

    const job = createRenderJob(payload);
    return NextResponse.json({
      jobId: job.id,
      status: job.status,
      progress: job.progress,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to create render job' },
      { status: 500 }
    );
  }
}
