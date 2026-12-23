// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import Timeline from './Timeline';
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

  class MockResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }

  vi.stubGlobal('ResizeObserver', MockResizeObserver as typeof ResizeObserver);
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.stubGlobal('requestAnimationFrame', vi.fn((callback: FrameRequestCallback) => {
    callback(0);
    return 1;
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Timeline', () => {
  it('renders the ruler and all layer labels when there are no clips', () => {
    render(<Timeline />);

    expect(screen.getByText('L-0')).toBeTruthy();
    expect(screen.getByText('L-1')).toBeTruthy();
    expect(screen.getByText('L-2')).toBeTruthy();
    expect(screen.queryByText('Clip A')).toBeNull();
  });

  it('seeks based on ruler clicks with scroll offset applied', () => {
    const { container } = render(<Timeline />);
    const timelineRoot = container.firstElementChild as HTMLDivElement;
    const rulerSvg = container.querySelector('svg') as SVGSVGElement;

    Object.defineProperty(timelineRoot, 'scrollLeft', {
      value: 100,
      writable: true,
      configurable: true,
    });
    Object.defineProperty(timelineRoot, 'clientWidth', {
      value: 200,
      configurable: true,
    });
    timelineRoot.getBoundingClientRect = vi.fn(() => ({
      left: 0,
      top: 0,
      right: 200,
      bottom: 200,
      width: 200,
      height: 200,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })) as unknown as () => DOMRect;

    fireEvent.mouseDown(rulerSvg, {
      clientX: 50,
      bubbles: true,
      cancelable: true,
    });

    expect(useEditorStore.getState().currentTime).toBe(3);
  });

  it('zooms on Alt+wheel and ignores ordinary wheel scrolling', () => {
    const { container } = render(<Timeline />);
    const timelineRoot = container.firstElementChild as HTMLDivElement;

    Object.defineProperty(timelineRoot, 'scrollLeft', {
      value: 100,
      writable: true,
      configurable: true,
    });
    Object.defineProperty(timelineRoot, 'clientWidth', {
      value: 200,
      configurable: true,
    });
    timelineRoot.getBoundingClientRect = vi.fn(() => ({
      left: 0,
      top: 0,
      right: 200,
      bottom: 200,
      width: 200,
      height: 200,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })) as unknown as () => DOMRect;

    const zoomEvent = new WheelEvent('wheel', {
      altKey: true,
      deltaY: -1000,
      clientX: 100,
      bubbles: true,
      cancelable: true,
    });
    let zoomDispatched = true;
    act(() => {
      zoomDispatched = timelineRoot.dispatchEvent(zoomEvent);
    });

    expect(zoomDispatched).toBe(false);
    expect(useEditorStore.getState().pxPerSecond).toBe(100);
    expect(timelineRoot.scrollLeft).toBe(300);

    const beforeWheelPx = useEditorStore.getState().pxPerSecond;
    const regularWheel = new WheelEvent('wheel', {
      altKey: false,
      deltaY: 1000,
      clientX: 100,
      bubbles: true,
      cancelable: true,
    });
    let regularDispatched = false;
    act(() => {
      regularDispatched = timelineRoot.dispatchEvent(regularWheel);
    });

    expect(regularDispatched).toBe(true);
    expect(useEditorStore.getState().pxPerSecond).toBe(beforeWheelPx);
    expect(timelineRoot.scrollLeft).toBe(300);
  });

  it('resizes a clip from the end handle and updates the timeline duration', () => {
    const originalClientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true,
      get: () => 1000,
    });

    try {
      useEditorStore.setState({
        clips: [
          {
            id: 'clip-a',
            url: '/uploads/clip-a.mp4',
            startTime: 10,
            startOffset: 0,
            duration: 5,
            sourceDuration: 10,
            name: 'Clip A',
            layer: 0,
          },
        ],
        duration: 60,
      });

      render(<Timeline />);
      const handle = screen.getByTestId('clip-resize-end-clip-a') as SVGRectElement;

      fireEvent.mouseDown(handle, {
        clientX: 500,
        bubbles: true,
        cancelable: true,
      });

      fireEvent.mouseMove(document, {
        clientX: 550,
        bubbles: true,
        cancelable: true,
      });

      fireEvent.mouseUp(document, {
        bubbles: true,
        cancelable: true,
      });

      const state = useEditorStore.getState();
      expect(state.clips[0].duration).toBe(6);
      expect(state.duration).toBe(21);
    } finally {
      if (originalClientWidth) {
        Object.defineProperty(HTMLElement.prototype, 'clientWidth', originalClientWidth);
      }
    }
  });
});
