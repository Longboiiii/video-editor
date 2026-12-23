import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('uuid', () => ({
  v4: vi.fn(() => 'clip-id-1'),
}));

import { useEditorStore } from './useEditorStore';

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

describe('useEditorStore', () => {
  beforeEach(() => {
    resetStore();
  });

  it('clamps current time to the timeline duration', () => {
    const { setCurrentTime } = useEditorStore.getState();

    setCurrentTime(100);
    expect(useEditorStore.getState().currentTime).toBe(60);

    setCurrentTime(-5);
    expect(useEditorStore.getState().currentTime).toBe(0);
  });

  it('adds clips and recalculates duration from the latest clip end', () => {
    const { addClip } = useEditorStore.getState();

    addClip({
      url: 'blob:clip',
      startTime: 12,
      startOffset: 0,
      duration: 8,
      name: 'Clip 1',
      layer: 1,
    });

    const state = useEditorStore.getState();
    expect(state.clips).toHaveLength(1);
    expect(state.clips[0].id).toBe('clip-id-1');
    expect(state.clips[0].volume).toBe(1);
    expect(state.duration).toBe(25);
  });

  it('derives timeline duration from trim length and speed', () => {
    useEditorStore.setState({
      clips: [
        {
          id: 'clip-a',
          url: 'blob:clip',
          startTime: 10,
          startOffset: 2,
          duration: 8,
          name: 'Clip A',
          layer: 0,
          speed: 2,
          sourceDuration: 12,
        },
      ],
      duration: 60,
    });

    useEditorStore.getState().recalculateDuration();
    expect(useEditorStore.getState().duration).toBe(19);

    const { updateClipSpeed, updateClipDuration, updateClipStartOffset } = useEditorStore.getState();
    updateClipSpeed('clip-a', 0.5);
    expect(useEditorStore.getState().duration).toBe(31);

    updateClipDuration('clip-a', 6);
    expect(useEditorStore.getState().clips[0].duration).toBe(6);

    updateClipStartOffset('clip-a', 5);
    expect(useEditorStore.getState().clips[0]).toMatchObject({
      startTime: 16,
      startOffset: 5,
      duration: 3,
    });

    updateClipStartOffset('clip-a', 0);
    expect(useEditorStore.getState().clips[0]).toMatchObject({
      startTime: 6,
      startOffset: 0,
      duration: 8,
    });

    useEditorStore.setState({
      clips: [
        {
          id: 'clip-b',
          url: 'blob:clip',
          startTime: 0,
          startOffset: 0,
          duration: 8,
          name: 'Clip B',
          layer: 0,
          sourceDuration: 8,
        },
      ],
    });

    useEditorStore.getState().updateClipStartOffset('clip-b', 1);
    expect(useEditorStore.getState().clips[0]).toMatchObject({
      startTime: 1,
      startOffset: 1,
      duration: 7,
    });
  });

  it('updates clip volume and clamps it into the supported range', () => {
    useEditorStore.setState({
      clips: [
        {
          id: 'clip-a',
          url: 'blob:clip',
          startTime: 10,
          startOffset: 0,
          duration: 8,
          name: 'Clip A',
          layer: 0,
          volume: 1,
        },
      ],
    });

    const { updateClipVolume } = useEditorStore.getState();
    updateClipVolume('clip-a', 1.5);
    expect(useEditorStore.getState().clips[0].volume).toBe(1.5);

    updateClipVolume('clip-a', -2);
    expect(useEditorStore.getState().clips[0].volume).toBe(0);

    updateClipVolume('clip-a', 5);
    expect(useEditorStore.getState().clips[0].volume).toBe(2);
  });

  it('allows image clips to extend beyond their original metadata duration', () => {
    useEditorStore.setState({
      clips: [
        {
          id: 'photo-a',
          url: 'blob:photo',
          startTime: 0,
          startOffset: 0,
          duration: 5,
          name: 'Photo A',
          layer: 0,
          mediaType: 'image',
          sourceDuration: 5,
        },
      ],
    });

    useEditorStore.getState().updateClipDuration('photo-a', 18);

    expect(useEditorStore.getState().clips[0].duration).toBe(18);
  });

  it('splits a clip into two parts while preserving offsets', () => {
    useEditorStore.setState({
      clips: [
        {
          id: 'clip-a',
          url: 'blob:clip',
          startTime: 10,
          startOffset: 2,
          duration: 8,
          name: 'Clip A',
          layer: 0,
        },
      ],
      duration: 60,
    });

    const { splitClip } = useEditorStore.getState();
    splitClip('clip-a', 13);

    const state = useEditorStore.getState();
    expect(state.clips).toHaveLength(2);
    expect(state.clips[0]).toMatchObject({
      id: 'clip-a',
      startTime: 10,
      startOffset: 2,
      duration: 3,
    });
    expect(state.clips[1]).toMatchObject({
      id: 'clip-id-1',
      startTime: 13,
      startOffset: 5,
      duration: 5,
    });
    expect(state.duration).toBe(23);
  });

  it('removes a clip, clears selection, and revokes blob urls', () => {
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);

    useEditorStore.setState({
      clips: [
        {
          id: 'clip-a',
          url: 'blob:clip-a',
          startTime: 5,
          startOffset: 0,
          duration: 4,
          name: 'Clip A',
          layer: 0,
        },
        {
          id: 'clip-b',
          url: 'https://example.com/video.mp4',
          startTime: 15,
          startOffset: 0,
          duration: 6,
          name: 'Clip B',
          layer: 1,
        },
      ],
      selectedClipId: 'clip-a',
      duration: 60,
    });

    const { removeClip } = useEditorStore.getState();
    removeClip('clip-a');

    const state = useEditorStore.getState();
    expect(state.clips).toHaveLength(1);
    expect(state.clips[0].id).toBe('clip-b');
    expect(state.selectedClipId).toBeNull();
    expect(revokeSpy).toHaveBeenCalledWith('blob:clip-a');

    revokeSpy.mockRestore();
  });

  it('clamps clip movement to valid time and layer bounds', () => {
    useEditorStore.setState({
      clips: [
        {
          id: 'clip-a',
          url: 'blob:clip-a',
          startTime: 5,
          startOffset: 0,
          duration: 4,
          name: 'Clip A',
          layer: 1,
        },
      ],
      layersCount: 3,
      duration: 60,
    });

    const { updateClipPosition } = useEditorStore.getState();
    updateClipPosition('clip-a', -3, 99);

    expect(useEditorStore.getState().clips[0]).toMatchObject({
      startTime: 0,
      layer: 2,
    });
  });

  it('adds and removes layers while keeping clips in range', () => {
    useEditorStore.setState({
      clips: [
        {
          id: 'clip-a',
          url: 'blob:clip-a',
          startTime: 5,
          startOffset: 0,
          duration: 4,
          name: 'Clip A',
          layer: 2,
        },
      ],
      layersCount: 3,
      selectedClipId: 'clip-a',
      duration: 60,
    });

    const { addLayer, removeLayer } = useEditorStore.getState();
    addLayer();
    expect(useEditorStore.getState().layersCount).toBe(4);

    removeLayer();
    expect(useEditorStore.getState().layersCount).toBe(3);
    expect(useEditorStore.getState().clips[0].layer).toBe(2);
    expect(useEditorStore.getState().selectedClipId).toBe('clip-a');

    removeLayer();
    removeLayer();
    expect(useEditorStore.getState().layersCount).toBe(1);
    expect(useEditorStore.getState().clips[0].layer).toBe(0);
  });
});
