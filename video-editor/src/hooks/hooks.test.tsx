// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook, act } from '@testing-library/react';
import { useTimelineKeyboard } from './useTimelineKeyboard';
import { useTimelineSeek } from './useTimelineSeek';
import { usePlaybackAnimation } from './usePlaybackAnimation';
import { useVideoSync } from './useVideoSync';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('useTimelineKeyboard', () => {
  it('deletes the selected clip on Delete only', () => {
    const onDeleteClip = vi.fn();
    renderHook(({ selectedClipId }) =>
      useTimelineKeyboard({ selectedClipId, onDeleteClip }),
    {
      initialProps: { selectedClipId: 'clip-1' as string | null },
    });

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }));

    expect(onDeleteClip).toHaveBeenCalledTimes(1);
    expect(onDeleteClip).toHaveBeenNthCalledWith(1, 'clip-1');
  });

  it('does nothing when there is no selected clip', () => {
    const onDeleteClip = vi.fn();
    renderHook(() => useTimelineKeyboard({ selectedClipId: null, onDeleteClip }));

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }));

    expect(onDeleteClip).not.toHaveBeenCalled();
  });

  it('removes the listener on unmount', () => {
    const onDeleteClip = vi.fn();
    const { unmount } = renderHook(() =>
      useTimelineKeyboard({ selectedClipId: 'clip-1', onDeleteClip }),
    );

    unmount();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));

    expect(onDeleteClip).not.toHaveBeenCalled();
  });
});

describe('useTimelineSeek', () => {
  it('maps a click to time using scroll offset and clamps to duration', () => {
    const onSeek = vi.fn();
    const container = {
      getBoundingClientRect: () => ({ left: 100 } as DOMRect),
      scrollLeft: 50,
    } as HTMLDivElement;

    const { result } = renderHook(() =>
      useTimelineSeek({
        containerRef: { current: container },
        pxPerSecond: 20,
        duration: 12,
        onSeek,
      }),
    );

    act(() => {
      result.current.handleSeek({ clientX: 250 } as any);
    });

    expect(onSeek).toHaveBeenCalledWith(10);
  });

  it('clamps seeks before the start to zero', () => {
    const onSeek = vi.fn();
    const container = {
      getBoundingClientRect: () => ({ left: 100 } as DOMRect),
      scrollLeft: 0,
    } as HTMLDivElement;

    const { result } = renderHook(() =>
      useTimelineSeek({
        containerRef: { current: container },
        pxPerSecond: 20,
        duration: 12,
        onSeek,
      }),
    );

    act(() => {
      result.current.handleSeek({ clientX: 80 } as any);
    });

    expect(onSeek).toHaveBeenCalledWith(0);
  });

  it('returns early when the container ref is missing', () => {
    const onSeek = vi.fn();
    const { result } = renderHook(() =>
      useTimelineSeek({
        containerRef: { current: null },
        pxPerSecond: 20,
        duration: 12,
        onSeek,
      }),
    );

    act(() => {
      result.current.handleSeek({ clientX: 80 } as any);
    });

    expect(onSeek).not.toHaveBeenCalled();
  });
});

describe('usePlaybackAnimation', () => {
  const rafCallbacks: FrameRequestCallback[] = [];

  beforeEach(() => {
    rafCallbacks.length = 0;
    vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
      rafCallbacks.push(callback);
      return rafCallbacks.length;
    }));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
  });

  const runNextFrame = (time: number) => {
    const callback = rafCallbacks.shift();
    if (!callback) {
      throw new Error('Expected a queued animation frame callback');
    }

    act(() => {
      callback(time);
    });
  };

  it('does not advance while paused', () => {
    const onTimeUpdate = vi.fn();
    const onPlaybackEnd = vi.fn();

    renderHook(() =>
      usePlaybackAnimation({
        isPlaying: false,
        currentTime: 5,
        duration: 10,
        onTimeUpdate,
        onPlaybackEnd,
      }),
    );

    runNextFrame(0);
    runNextFrame(1000);

    expect(onTimeUpdate).not.toHaveBeenCalled();
    expect(onPlaybackEnd).not.toHaveBeenCalled();
  });

  it('advances playback when playing', () => {
    const onTimeUpdate = vi.fn();
    const onPlaybackEnd = vi.fn();

    renderHook(() =>
      usePlaybackAnimation({
        isPlaying: true,
        currentTime: 5,
        duration: 10,
        onTimeUpdate,
        onPlaybackEnd,
      }),
    );

    runNextFrame(0);
    runNextFrame(1000);

    expect(onTimeUpdate).toHaveBeenCalledTimes(1);
    expect(onTimeUpdate).toHaveBeenCalledWith(6);
    expect(onPlaybackEnd).not.toHaveBeenCalled();
  });

  it('throttles playback commits to reduce rerenders', () => {
    const onTimeUpdate = vi.fn();
    const onPlaybackEnd = vi.fn();

    renderHook(() =>
      usePlaybackAnimation({
        isPlaying: true,
        currentTime: 5,
        duration: 10,
        onTimeUpdate,
        onPlaybackEnd,
      }),
    );

    runNextFrame(0);
    runNextFrame(10);
    runNextFrame(20);
    runNextFrame(34);

    expect(onTimeUpdate).toHaveBeenCalledTimes(1);
    expect(onPlaybackEnd).not.toHaveBeenCalled();
  });

  it('stops at the end of the timeline', () => {
    const onTimeUpdate = vi.fn();
    const onPlaybackEnd = vi.fn();

    renderHook(() =>
      usePlaybackAnimation({
        isPlaying: true,
        currentTime: 9.5,
        duration: 10,
        onTimeUpdate,
        onPlaybackEnd,
      }),
    );

    runNextFrame(0);
    runNextFrame(1000);

    expect(onTimeUpdate).not.toHaveBeenCalled();
    expect(onPlaybackEnd).toHaveBeenCalledTimes(1);
  });
});

describe('useVideoSync', () => {
  it('syncs the video time, playback state, and volume', () => {
    const video = {
      currentTime: 0,
      volume: 0,
      paused: true,
      play: vi.fn(() => {
        video.paused = false;
        return Promise.resolve();
      }),
      pause: vi.fn(() => {
        video.paused = true;
      }),
    } as unknown as HTMLVideoElement & { paused: boolean };

    renderHook(() =>
      useVideoSync({
        videoRef: { current: video },
        activeClip: {
          id: 'clip-1',
          url: '/uploads/clip-1.mp4',
          startTime: 2,
          startOffset: 1,
          duration: 5,
          name: 'Clip 1',
          layer: 0,
          volume: 0.4,
        },
        currentTime: 4,
        isPlaying: true,
      }),
    );

    expect(video.currentTime).toBe(3);
    expect(video.volume).toBe(0.4);
    expect(video.play).toHaveBeenCalledTimes(1);
    expect(video.pause).not.toHaveBeenCalled();
  });

  it('does not force a seek for small playback increments while running', () => {
    const video = {
      _currentTime: 1,
      volume: 1,
      paused: false,
      play: vi.fn(() => Promise.resolve()),
      pause: vi.fn(),
      get currentTime() {
        return this._currentTime;
      },
      set currentTime(value: number) {
        this._currentTime = value;
      },
      _currentTime: 1,
    } as unknown as HTMLVideoElement & { _currentTime: number; paused: boolean };

    const { rerender } = renderHook(
      ({ currentTime }) =>
        useVideoSync({
          videoRef: { current: video },
          activeClip: {
            id: 'clip-1',
            url: '/uploads/clip-1.mp4',
            startTime: 0,
            startOffset: 0,
            duration: 5,
            name: 'Clip 1',
            layer: 0,
            volume: 1,
          },
          currentTime,
          isPlaying: true,
        }),
      {
        initialProps: { currentTime: 1 },
      },
    );

    const seekSpy = vi.spyOn(video, 'currentTime', 'set');

    rerender({ currentTime: 1.1 });

    expect(seekSpy).not.toHaveBeenCalled();
  });

  it('forces a seek after a manual playhead jump', () => {
    const video = {
      _currentTime: 1,
      volume: 1,
      paused: false,
      play: vi.fn(() => Promise.resolve()),
      pause: vi.fn(),
      get currentTime() {
        return this._currentTime;
      },
      set currentTime(value: number) {
        this._currentTime = value;
      },
      _currentTime: 1,
    } as unknown as HTMLVideoElement & { _currentTime: number; paused: boolean };

    const seekSpy = vi.spyOn(video, 'currentTime', 'set');

    renderHook(() =>
      useVideoSync({
        videoRef: { current: video },
        activeClip: {
          id: 'clip-1',
          url: '/uploads/clip-1.mp4',
          startTime: 0,
          startOffset: 0,
          duration: 5,
          name: 'Clip 1',
          layer: 0,
          volume: 1,
        },
        currentTime: 3,
        isPlaying: true,
      }),
    );

    expect(seekSpy).toHaveBeenCalledWith(3);
  });
});
