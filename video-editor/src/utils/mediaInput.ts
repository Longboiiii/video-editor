import type { VideoClip } from '@/store/useEditorStore';

export function getClipFileExtension(url: string): string {
  const cleanUrl = url.split('?')[0].split('#')[0];
  const match = cleanUrl.match(/\.([a-zA-Z0-9]+)$/);
  return match ? `.${match[1].toLowerCase()}` : '.mp4';
}

export function getClipInputFileName(clip: Pick<VideoClip, 'id' | 'url'>, prefix: string = 'input'): string {
  return `${prefix}_${clip.id}${getClipFileExtension(clip.url)}`;
}

export function getClipInputArgs(clip: Pick<VideoClip, 'duration' | 'mediaType' | 'url'>, fileName: string): string[] {
  if (clip.mediaType === 'image') {
    return ['-loop', '1', '-t', `${Math.max(0.1, clip.duration)}`, '-i', fileName];
  }

  return ['-i', fileName];
}
