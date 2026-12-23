'use client';
import { useState } from 'react';
import { useEditorStore } from '@/store/useEditorStore';
import { Download, Loader2 } from 'lucide-react';
import { withBenchmark } from '@/utils/benchmark';
import { ExportModal } from './ExportModal';
import { ExportOptions } from '@/utils/exportOptions';
import { RenderJob } from '@/types/render';

const BACKEND_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export default function ExportButton() {
  const { clips, duration, canvasPreset } = useEditorStore();
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);

  const pollJobUntilFinished = async (jobId: string): Promise<RenderJob> => {
    while (true) {
      const statusRes = await fetch(`${BACKEND_URL}/api/render/${jobId}`, { cache: 'no-store' });
      if (!statusRes.ok) {
        throw new Error('Failed to fetch render status');
      }

      const job = (await statusRes.json()) as RenderJob;
      setProgress(job.progress ?? 0);

      if (job.status === 'completed' || job.status === 'failed') {
        return job;
      }

      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  };

  const handleExport = async (options: ExportOptions) => {
    if (clips.length === 0) return;

    const hasBlobInputs = clips.some((clip) => clip.url.startsWith('blob:'));
    if (hasBlobInputs) {
      alert('Some clips still use local blob URLs. Re-import clips so they are uploaded to the server.');
      return;
    }

    setLoading(true);
    
    try {
      console.log('📤 Sending render request to', BACKEND_URL);
      const createRes = await fetch(`${BACKEND_URL}/api/render`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clips, options: { ...options, canvasPreset } }),
      });

      console.log('📨 Render response:', createRes.status, createRes.statusText);

      if (!createRes.ok) {
        const err = await createRes.json().catch(() => ({ error: 'Failed to start render' }));
        throw new Error(err.error || 'Failed to start render');
      }

      const { jobId } = (await createRes.json()) as { jobId: string };
      console.log('✓ Job created:', jobId);
      const finalJob = await pollJobUntilFinished(jobId);

      if (finalJob.status === 'failed') {
        throw new Error(finalJob.error || 'Render job failed');
      }

      if (!finalJob.downloadUrl) {
        throw new Error('Render completed without download URL');
      }

      const downloadRes = await fetch(`${BACKEND_URL}${finalJob.downloadUrl}`);
      if (!downloadRes.ok) {
        throw new Error('Failed to download rendered file');
      }

      const blob = await downloadRes.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = `${options.filename}.${options.format === 'mp4' ? 'mp4' : options.format === 'webm' ? 'webm' : 'mov'}`;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
      
      setModalOpen(false);
    } catch (error) {
      console.error('Export error:', error);
      const message = error instanceof Error ? error.message : 'Something went wrong while rendering';
      alert(`Export failed: ${message}`);
    } finally {
      setLoading(false);
      setProgress(0);
    }
  };



  return (
    <>
      <div className="flex items-center gap-4">
        {loading && (
          <div className="flex flex-col items-end">
            <span className="text-[10px] text-blue-400 font-mono">Rendering: {progress}%</span>
            <svg className="mt-1" width="128" height="4" aria-hidden="true">
              <rect x="0" y="0" width="128" height="4" rx="2" fill="#27272a" />
              <rect
                x="0"
                y="0"
                width={Math.max(0, Math.min(128, (progress / 100) * 128))}
                height="4"
                rx="2"
                fill="#3b82f6"
              />
            </svg>
          </div>
        )}
        
        <button
          onClick={() => setModalOpen(true)}
          disabled={loading || clips.length === 0}
          className="flex items-center gap-2 bg-blue-600 hover:bg-blue-500 disabled:bg-zinc-800 text-white px-4 py-2 rounded-lg text-sm font-bold transition-all shadow-lg shadow-blue-900/20"
        >
          {loading ? <Loader2 className="animate-spin" size={18} /> : <Download size={18} />}
          {loading ? 'Rendering...' : 'Export'}
        </button>
      </div>

      <ExportModal
        isOpen={modalOpen}
        onClose={() => {
          if (!loading) setModalOpen(false);
        }}
        onExport={(options) => withBenchmark('handleExport', () => handleExport(options))}
        isLoading={loading}
        clips={clips}
        currentDuration={duration}
      />
    </>
  );
}