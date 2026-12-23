// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { getActiveClip, getActiveClips } from './videoUtils';

describe('videoUtils', () => {
  const clips = [
    {
      id: 'low',
      url: '/uploads/low.mp4',
      startTime: 0,
      startOffset: 0,
      duration: 10,
      name: 'Low',
      layer: 0,
    },
    {
      id: 'high',
      url: '/uploads/high.mp4',
      startTime: 2,
      startOffset: 0,
      duration: 5,
      name: 'High',
      layer: 2,
    },
  ] as const;

  it('returns all overlapping clips ordered from bottom to top', () => {
    expect(getActiveClips([...clips], 3).map((clip) => clip.id)).toEqual(['low', 'high']);
  });

  it('keeps the top-most clip as the legacy active clip helper result', () => {
    expect(getActiveClip([...clips], 3)?.id).toBe('high');
  });
});