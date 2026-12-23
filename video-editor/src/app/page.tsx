'use client';
import Preview from '@/components/editor/Preview';
import Timeline from '@/components/editor/Timeline';
import Toolbar from '@/components/editor/Toolbar';
import MediaLibrary from '@/components/editor/MediaLibrary';

export default function main() {
  return (
    <main className="flex h-screen flex-col bg-zinc-950 text-white overflow-hidden">
      <div className="h-12 border-b border-zinc-800 flex items-center px-4">
        <Toolbar />
      </div>

      <div className="flex-1 flex overflow-hidden">
        <div className="w-[30rem] border-r border-zinc-800 p-4 overflow-y-auto">
          <MediaLibrary/>
        </div>
        
        <div className="flex-1 bg-black flex items-center justify-center p-8">
          <Preview />
        </div>
      </div>

      <div className="h-64 border-t border-zinc-800 bg-zinc-900">
        <Timeline />
      </div>
    </main>
  );
}