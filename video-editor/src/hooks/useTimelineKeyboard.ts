import { useEffect } from 'react';

interface UseTimelineKeyboardProps {
  selectedClipId: string | null;
  onDeleteClip: (id: string) => void;
}

export function useTimelineKeyboard({
  selectedClipId,
  onDeleteClip,
}: UseTimelineKeyboardProps) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Delete' && selectedClipId) {
        onDeleteClip(selectedClipId);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedClipId, onDeleteClip]);
}
