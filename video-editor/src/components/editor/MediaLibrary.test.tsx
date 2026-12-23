// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import MediaLibrary from './MediaLibrary';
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
  });
};

beforeEach(() => {
  resetStore();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('MediaLibrary', () => {
  it('shows only the import UI when no clip is selected', () => {
    render(<MediaLibrary />);

    expect(screen.getByText('Click to upload media')).toBeTruthy();
    expect(screen.queryByText('Active clip')).toBeNull();
    expect(screen.queryByLabelText('Volume')).toBeNull();
  });

  it('shows volume controls for the active clip and updates the store', () => {
    useEditorStore.setState({
      clips: [
        {
          id: 'clip-a',
          url: '/uploads/clip-a.mp4',
          startTime: 5,
          startOffset: 0,
          duration: 4,
          name: 'Clip A',
          layer: 0,
          volume: 1.25,
        },
      ],
      selectedClipId: 'clip-a',
    });

    render(<MediaLibrary />);

    expect(screen.getByText('Active clip')).toBeTruthy();
    expect(screen.getByText('125%')).toBeTruthy();

    const slider = screen.getByLabelText('Volume');
    fireEvent.change(slider, { target: { value: '60' } });

    expect(useEditorStore.getState().clips[0].volume).toBe(0.6);
    expect(screen.getByText('60%')).toBeTruthy();
  });

  it('shows trim and speed controls for the active clip and updates the store', () => {
    useEditorStore.setState({
      clips: [
        {
          id: 'clip-a',
          url: '/uploads/clip-a.mp4',
          startTime: 5,
          startOffset: 1,
          duration: 4,
          name: 'Clip A',
          layer: 0,
          sourceDuration: 12,
        },
      ],
      selectedClipId: 'clip-a',
    });

    render(<MediaLibrary />);

    fireEvent.change(screen.getByLabelText('Trim start'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Trim length'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText('Speed'), { target: { value: '1.5' } });

    const clip = useEditorStore.getState().clips[0];
    expect(clip.startOffset).toBe(2);
    expect(clip.duration).toBe(5);
    expect(clip.speed).toBe(1.5);
  });

  it('updates canvas transform controls for the active clip', () => {
    useEditorStore.setState({
      clips: [
        {
          id: 'clip-a',
          url: '/uploads/clip-a.mp4',
          startTime: 5,
          startOffset: 0,
          duration: 4,
          name: 'Clip A',
          layer: 0,
        },
      ],
      selectedClipId: 'clip-a',
    });

    render(<MediaLibrary />);

    fireEvent.change(screen.getByLabelText('Position X'), { target: { value: '70' } });
    fireEvent.change(screen.getByLabelText('Rotation'), { target: { value: '15' } });
    fireEvent.change(screen.getByLabelText('Size'), { target: { value: '130' } });

    const clip = useEditorStore.getState().clips[0];
    expect(clip.positionX).toBe(70);
    expect(clip.rotation).toBe(15);
    expect(clip.scale).toBe(130);
  });

  it('can reset and deselect the active clip', () => {
    useEditorStore.setState({
      clips: [
        {
          id: 'clip-a',
          url: '/uploads/clip-a.mp4',
          startTime: 5,
          startOffset: 0,
          duration: 4,
          name: 'Clip A',
          layer: 0,
          volume: 0.4,
        },
      ],
      selectedClipId: 'clip-a',
    });

    render(<MediaLibrary />);

    fireEvent.click(screen.getByText('Reset'));
    expect(useEditorStore.getState().clips[0].volume).toBe(1);

    fireEvent.click(screen.getByText('Deselect'));
    expect(useEditorStore.getState().selectedClipId).toBeNull();
  });

  it('extracts audio from the active clip and adds an audio-only clip', async () => {
    useEditorStore.setState({
      clips: [
        {
          id: 'clip-a',
          url: '/uploads/clip-a.mp4',
          startTime: 5,
          startOffset: 1,
          duration: 4,
          name: 'Clip A',
          layer: 0,
        },
      ],
      selectedClipId: 'clip-a',
    });

    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({ url: '/renders/audio-clip.m4a', name: 'Clip A audio' }),
    })) as any);

    render(<MediaLibrary />);

    fireEvent.click(screen.getByText('Extract audio'));

    await screen.findByText('Clip A audio');

    const state = useEditorStore.getState();
    expect(state.clips).toHaveLength(2);
    expect(state.clips[1]).toMatchObject({
      url: '/renders/audio-clip.m4a',
      name: 'Clip A audio',
      mediaType: 'audio',
      startTime: 5,
      startOffset: 1,
      duration: 4,
    });
    expect(state.selectedClipId).toBe(state.clips[1].id);
  });
});
