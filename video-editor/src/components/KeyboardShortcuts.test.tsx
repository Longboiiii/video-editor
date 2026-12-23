// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, fireEvent } from '@testing-library/react';
import KeyboardShortcuts from './KeyboardShortcuts';
import { useEditorStore } from '../store/useEditorStore';

vi.mock('uuid', () => ({
  v4: vi.fn(() => 'clip-id-1'),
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

const seedSingleClip = () => {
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
    ],
    currentTime: 6,
    duration: 60,
    selectedClipId: 'clip-a',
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
});

describe('KeyboardShortcuts', () => {
  it('toggles play on Space and prevents default', () => {
    const { getState } = useEditorStore;
    render(<KeyboardShortcuts />);

    const event = new KeyboardEvent('keydown', {
      key: 'Space',
      code: 'Space',
      bubbles: true,
      cancelable: true,
    });

    const dispatched = window.dispatchEvent(event);

    expect(dispatched).toBe(false);
    expect(event.defaultPrevented).toBe(true);
    expect(getState().isPlaying).toBe(true);
  });

  it('ignores editable targets', () => {
    const toggleStateBefore = useEditorStore.getState().isPlaying;
    render(<KeyboardShortcuts />);

    const input = document.createElement('input');
    document.body.appendChild(input);

    fireEvent.keyDown(input, { key: 'Space', code: 'Space' });

    expect(useEditorStore.getState().isPlaying).toBe(toggleStateBefore);
  });

  it('steps the playhead one frame backward and forward', () => {
    useEditorStore.setState({ currentTime: 1 });
    render(<KeyboardShortcuts />);

    fireEvent.keyDown(window, { key: '<', bubbles: true, cancelable: true });
    expect(useEditorStore.getState().currentTime).toBeCloseTo(1 - 1 / 30, 5);

    fireEvent.keyDown(window, { key: '>', bubbles: true, cancelable: true });
    expect(useEditorStore.getState().currentTime).toBeCloseTo(1, 5);
  });

  it('moves the selected clip one frame with arrows and ten frames with shift', () => {
    seedSingleClip();
    render(<KeyboardShortcuts />);

    fireEvent.keyDown(window, { key: 'ArrowLeft', bubbles: true, cancelable: true });
    expect(useEditorStore.getState().clips[0].startTime).toBeCloseTo(5 - 1 / 30, 5);

    fireEvent.keyDown(window, { key: 'ArrowRight', shiftKey: true, bubbles: true, cancelable: true });
    expect(useEditorStore.getState().clips[0].startTime).toBeCloseTo(5 - 1 / 30 + 10 / 30, 5);
  });

  it('clamps clip movement at zero', () => {
    useEditorStore.setState({
      clips: [
        {
          id: 'clip-a',
          url: 'blob:clip-a',
          startTime: 0.01,
          startOffset: 0,
          duration: 4,
          name: 'Clip A',
          layer: 0,
        },
      ],
      selectedClipId: 'clip-a',
      currentTime: 0,
    });
    render(<KeyboardShortcuts />);

    fireEvent.keyDown(window, { key: 'ArrowLeft', bubbles: true, cancelable: true });

    expect(useEditorStore.getState().clips[0].startTime).toBe(0);
  });

  it('does nothing when arrows are pressed without a selected clip', () => {
    render(<KeyboardShortcuts />);
    const before = useEditorStore.getState().clips;

    fireEvent.keyDown(window, { key: 'ArrowRight', bubbles: true, cancelable: true });

    expect(useEditorStore.getState().clips).toEqual(before);
  });

  it('splits the selected clip on Ctrl+S', () => {
    seedSingleClip();
    render(<KeyboardShortcuts />);

    fireEvent.keyDown(window, {
      key: 's',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });

    const state = useEditorStore.getState();
    expect(state.clips).toHaveLength(2);
    expect(state.clips[0]).toMatchObject({
      id: 'clip-a',
      duration: 1,
    });
    expect(state.clips[1]).toMatchObject({
      startTime: 6,
      startOffset: 1,
      duration: 3,
    });
  });

  it('splits the clip under the playhead when nothing is selected', () => {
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
      ],
      currentTime: 6,
      selectedClipId: null,
      duration: 60,
    });
    render(<KeyboardShortcuts />);

    fireEvent.keyDown(window, {
      key: 's',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });

    const state = useEditorStore.getState();
    expect(state.clips).toHaveLength(2);
    expect(state.clips[0]).toMatchObject({
      id: 'clip-a',
      duration: 1,
    });
    expect(state.clips[1]).toMatchObject({
      startTime: 6,
      startOffset: 1,
      duration: 3,
    });
  });

  it('clears selection on Escape', () => {
    useEditorStore.setState({ selectedClipId: 'clip-a' });
    render(<KeyboardShortcuts />);

    fireEvent.keyDown(window, { key: 'Escape', bubbles: true, cancelable: true });

    expect(useEditorStore.getState().selectedClipId).toBeNull();
  });

  it('copies and pastes the selected clip with a new id', () => {
    seedSingleClip();
    render(<KeyboardShortcuts />);

    fireEvent.keyDown(window, {
      key: 'c',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });

    fireEvent.keyDown(window, {
      key: 'v',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });

    const state = useEditorStore.getState();
    expect(state.clips).toHaveLength(2);
    expect(state.clips[1]).toMatchObject({
      id: 'clip-id-1',
      startTime: 6,
      startOffset: 0,
      duration: 4,
      layer: 0,
    });
    expect(state.selectedClipId).toBe('clip-id-1');
  });
});
