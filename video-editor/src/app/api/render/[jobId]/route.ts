import { NextResponse } from 'next/server';
import { getRenderJob } from '@/server/renderJobs';

export const runtime = 'nodejs';

interface Params {
  params: Promise<{ jobId: string }>;
}

export async function GET(_: Request, { params }: Params) {
  const { jobId } = await params;
  const job = getRenderJob(jobId);

  if (!job) {
    return NextResponse.json({ error: 'Job not found' }, { status: 404 });
  }

  return NextResponse.json(job);
}
