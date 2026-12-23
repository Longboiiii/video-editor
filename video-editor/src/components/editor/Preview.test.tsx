// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { fireEvent, screen } from '@testing-library/react';
import Preview from './Preview';
import { useEditorStore } from '@/store/useEditorStore';

vi.mock('@/hooks/usePlaybackAnimation', () => ({
  usePlaybackAnimation: vi.fn(),
}));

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
  });
};

beforeEach(() => {
  resetStore();
  Object.defineProperty(HTMLElement.prototype, 'getBoundingClientRect', {
    configurable: true,
    value: () => ({
      left: 0,
      top: 0,
      right: 800,
      bottom: 450,
      width: 800,
      height: 450,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }),
  });
});

afterEach(() => {
  cleanup();
});

describe('Preview', () => {
  it('renders audio-only clips as audio elements', () => {
    useEditorStore.setState({
      clips: [
        {
          id: 'clip-a',
          url: '/renders/audio-clip.m4a',
          startTime: 0,
          startOffset: 0,
          duration: 4,
          name: 'Clip A audio',
          layer: 0,
          mediaType: 'audio',
        },
      ],
    });

    const { container } = render(<Preview />);

    expect(container.querySelectorAll('audio')).toHaveLength(1);
    expect(container.querySelectorAll('video')).toHaveLength(0);
  });

  it('renders image clips as image elements', () => {
    useEditorStore.setState({
      clips: [
        {
          id: 'clip-img',
          url: '/uploads/clip-a.png',
          startTime: 0,
          startOffset: 0,
          duration: 5,
          name: 'Clip image',
          layer: 0,
          mediaType: 'image',
        },
      ],
    });

    const { container } = render(<Preview />);

    expect(container.querySelectorAll('img')).toHaveLength(1);
    expect(container.querySelectorAll('video')).toHaveLength(0);
  });

  it('shows transform controls for the selected active video clip', () => {
    useEditorStore.setState({
      clips: [
        {
          id: 'clip-a',
          url: '/uploads/clip-a.mp4',
          startTime: 0,
          startOffset: 0,
          duration: 4,
          name: 'Clip A',
          layer: 0,
        },
      ],
      selectedClipId: 'clip-a',
    });

    render(<Preview />);

    expect(screen.getByLabelText('Move clip')).toBeTruthy();
  });

  it('does not show transform controls when no clip is selected', () => {
    useEditorStore.setState({
      clips: [
        {
          id: 'clip-a',
          url: '/uploads/clip-a.mp4',
          startTime: 0,
          startOffset: 0,
          duration: 4,
          name: 'Clip A',
          layer: 0,
        },
      ],
    });

    render(<Preview />);

    expect(screen.queryByLabelText('Move clip')).toBeNull();
    expect(screen.queryByTestId('preview-transform-frame')).toBeNull();
  });

  it('moves the selected clip when the transform frame is dragged', () => {
    useEditorStore.setState({
      clips: [
        {
          id: 'clip-a',
          url: '/uploads/clip-a.mp4',
          startTime: 0,
          startOffset: 0,
          duration: 4,
          name: 'Clip A',
          layer: 0,
          positionX: 50,
          positionY: 50,
          sourceWidth: 1280,
          sourceHeight: 720,
        },
      ],
      selectedClipId: 'clip-a',
    });

    render(<Preview />);

    const frame = screen.getByTestId('preview-transform-frame');
    fireEvent.pointerDown(frame, { clientX: 400, clientY: 225 });
    fireEvent.pointerMove(window, { clientX: 480, clientY: 270 });
    fireEvent.pointerUp(window);

    const clip = useEditorStore.getState().clips[0];
    // preview uses the inner canvas area, which subtracts the 24px padded chrome
    // from the viewport before converting the drag delta to canvas percentage.
    expect(clip.positionX).toBeCloseTo(53.94444444444444, 2);
    expect(clip.positionY).toBeCloseTo(53.94444444444444, 2);
  });

  it('sizes the transform frame to the selected clip bounds', () => {
    useEditorStore.setState({
      clips: [
        {
          id: 'clip-a',
          url: '/uploads/clip-a.mp4',
          startTime: 0,
          startOffset: 0,
          duration: 4,
          name: 'Clip A',
          layer: 0,
          positionX: 50,
          positionY: 50,
          scale: 100,
          cropLeft: 10,
          cropRight: 10,
          cropTop: 0,
          cropBottom: 0,
        },
      ],
      selectedClipId: 'clip-a',
    });

    render(<Preview />);

    const frame = screen.getByTestId('preview-transform-frame');
    expect(frame.style.width).toBe('640px');
  });
});
