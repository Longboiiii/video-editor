// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import Toolbar from './Toolbar';
import { useEditorStore } from '@/store/useEditorStore';

vi.mock('./exportButton', () => ({
  default: () => <div data-testid="export-button" />,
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

const seedSingleClip = (overrides: Partial<Parameters<typeof useEditorStore.setState>[0]> = {}) => {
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
    ...overrides,
  });
};

beforeEach(() => {
  resetStore();
});

afterEach(() => {
  cleanup();
});

describe('Toolbar', () => {
  it('disables transport and cut controls when there are no clips', () => {
    render(<Toolbar />);

    expect((screen.getByTitle('Play') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTitle('At start') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTitle('Cut') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTitle('Remove layer') as HTMLButtonElement).disabled).toBe(false);
  });

  it('adds and removes layers and blocks removal at the minimum layer count', () => {
    useEditorStore.setState({ layersCount: 1 });
    render(<Toolbar />);

    expect(screen.getByText('L:1')).toBeTruthy();
    expect((screen.getByTitle('Remove layer') as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByTitle('Add layer'));
    expect(useEditorStore.getState().layersCount).toBe(2);
    expect(screen.getByText('L:2')).toBeTruthy();
    expect((screen.getByTitle('Remove layer') as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(screen.getByTitle('Remove layer'));
    expect(useEditorStore.getState().layersCount).toBe(1);
    expect(screen.getByText('L:1')).toBeTruthy();
    expect((screen.getByTitle('Remove layer') as HTMLButtonElement).disabled).toBe(true);
  });

  it('splits the selected clip when the playhead is inside it', () => {
    seedSingleClip();
    render(<Toolbar />);

    fireEvent.click(screen.getByTitle('Cut'));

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
    expect(state.duration).toBe(14);
  });

  it.each([5, 9])('does not split when the playhead is on the clip boundary %s', (currentTime) => {
    seedSingleClip({ currentTime });
    render(<Toolbar />);

    fireEvent.click(screen.getByTitle('Cut'));

    const state = useEditorStore.getState();
    expect(state.clips).toHaveLength(1);
    expect(state.clips[0]).toMatchObject({
      id: 'clip-a',
      startTime: 5,
      duration: 4,
    });
  });

  it('toggles playback from the play button', () => {
    seedSingleClip();
    render(<Toolbar />);

    fireEvent.click(screen.getByTitle('Play'));
    expect(useEditorStore.getState().isPlaying).toBe(true);
    expect(screen.getByTitle('Pause')).toBeTruthy();

    fireEvent.click(screen.getByTitle('Pause'));
    expect(useEditorStore.getState().isPlaying).toBe(false);
  });
});
