// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import CanvasModal from './CanvasModal';
import { useEditorStore } from '@/store/useEditorStore';

const resetStore = () => {
  useEditorStore.setState({
    clips: [],
    currentTime: 0,
    duration: 60,
    clipboardClip: null,
    selectedClipId: null,
    pxPerSecond: 50,
    layersCount: 3,
    isPlaying: false,
    canvasPreset: '16:9',
  });
};

beforeEach(() => {
  resetStore();
});

afterEach(() => {
  cleanup();
});

describe('CanvasModal', () => {
  it('closes from the cancel button', () => {
    const onClose = vi.fn();

    render(<CanvasModal isOpen onClose={onClose} />);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes when the backdrop is clicked', () => {
    const onClose = vi.fn();
    const { container } = render(<CanvasModal isOpen onClose={onClose} />);

    fireEvent.mouseDown(container.firstElementChild as HTMLElement);

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
