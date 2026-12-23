"use client";

import { useEffect } from "react";
import { useEditorStore } from "../store/useEditorStore";

const FRAME_STEP_SECONDS = 1 / 30;
const CLIP_NUDGE_STEP_SECONDS = 1 / 30;

export default function KeyboardShortcuts() {
  const togglePlay = useEditorStore((s: any) => s.togglePlay);
  const splitClip = useEditorStore((s: any) => s.splitClip);
  const selectedClipId = useEditorStore((s: any) => s.selectedClipId);
  const setSelectedClipId = useEditorStore((s: any) => s.setSelectedClipId);
  const currentTime = useEditorStore((s: any) => s.currentTime);
  const setCurrentTime = useEditorStore((s: any) => s.setCurrentTime);
  const updateClipPosition = useEditorStore((s: any) => s.updateClipPosition);
  const copyClip = useEditorStore((s: any) => s.copyClip);
  const pasteClipboard = useEditorStore((s: any) => s.pasteClipboard);
  const recalculateDuration = useEditorStore((s: any) => s.recalculateDuration);
  const clips = useEditorStore((s: any) => s.clips);

  const isShortcutKey = (event: KeyboardEvent, code: string, key: string) =>
    event.code === code || event.key === key || event.key === key.toUpperCase();

  useEffect(() => {
    function handler(e: KeyboardEvent) {
      const target = e.target as Element | null;
      const tag = target?.tagName;
      const isEditable =
        target &&
        (target.getAttribute?.("contenteditable") === "true" ||
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          (target as HTMLElement).isContentEditable);
      if (isEditable) return;

      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
        return;
      }

      if (e.key === "<" || e.key === ",") {
        e.preventDefault();
        setCurrentTime((currentTime ?? 0) - FRAME_STEP_SECONDS);
        return;
      }

      if (e.key === ">" || e.key === ".") {
        e.preventDefault();
        setCurrentTime((currentTime ?? 0) + FRAME_STEP_SECONDS);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && isShortcutKey(e, 'KeyC', 'c')) {
        e.preventDefault();
        if (selectedClipId) {
          copyClip(selectedClipId);
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && isShortcutKey(e, 'KeyV', 'v')) {
        e.preventDefault();
        pasteClipboard();
        return;
      }

      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        const clip = selectedClipId
          ? clips?.find((c: any) => c.id === selectedClipId)
          : null;

        if (!clip) return;

        e.preventDefault();
        const frameCount = e.shiftKey ? 10 : 1;
        const direction = e.key === "ArrowLeft" ? -1 : 1;
        const deltaSeconds = direction * frameCount * CLIP_NUDGE_STEP_SECONDS;

        updateClipPosition(
          clip.id,
          Math.max(0, clip.startTime + deltaSeconds),
          clip.layer
        );
        recalculateDuration();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && isShortcutKey(e, 'KeyS', 's')) {
        e.preventDefault();
        let clipId = selectedClipId;
        if (!clipId) {
          const t = currentTime ?? 0;
          const found = clips?.find((c: any) => c.startTime <= t && c.startTime + c.duration > t);
          if (found) clipId = found.id;
        }
        if (clipId) {
          splitClip(clipId, currentTime ?? 0);
        }
      }

      if (e.key === "Escape" || e.key === "Esc") {
        // Unselect any selected clip
        if (selectedClipId) {
          setSelectedClipId(null);
        }
      }
    }

    // Use capture phase to ensure we intercept platform shortcuts
    // (e.g. Ctrl+S browser Save) before other handlers or default action.
    window.addEventListener("keydown", handler, { capture: true });
    return () => window.removeEventListener("keydown", handler, { capture: true });
  }, [togglePlay, splitClip, selectedClipId, currentTime, clips, copyClip, pasteClipboard]);

  return null;
}
