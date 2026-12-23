// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildFilterComplex } from './renderFilters';

describe('buildFilterComplex', () => {
  it('applies clip volume values and defaults to 1', () => {
    const filter = buildFilterComplex(
      [
        {
          id: 'clip-a',
          url: '/uploads/clip-a.mp4',
          startTime: 0,
          startOffset: 0,
          duration: 2,
          name: 'Clip A',
          layer: 0,
          volume: 0.5,
        },
        {
          id: 'clip-b',
          url: '/uploads/clip-b.mp4',
          startTime: 2,
          startOffset: 1,
          duration: 3,
          name: 'Clip B',
          layer: 1,
        },
      ],
      5,
      1280,
      720
    );

    expect(filter).toContain('volume=0.5');
    expect(filter).toContain('volume=1');
    expect(filter).toContain('colorchannelmixer=aa=1');
    expect(filter).toContain('amix=inputs=2:duration=longest [outa]');
  });

  it('applies clip opacity to the video overlay chain', () => {
    const filter = buildFilterComplex(
      [
        {
          id: 'clip-a',
          url: '/uploads/clip-a.mp4',
          startTime: 0,
          startOffset: 0,
          duration: 2,
          name: 'Clip A',
          layer: 0,
          opacity: 0.35,
        },
      ],
      2,
      1280,
      720
    );

    expect(filter).toContain('colorchannelmixer=aa=0.35');
  });

  it('applies clip speed to the video and audio chains', () => {
    const filter = buildFilterComplex(
      [
        {
          id: 'clip-a',
          url: '/uploads/clip-a.mp4',
          startTime: 0,
          startOffset: 0,
          duration: 4,
          name: 'Clip A',
          layer: 0,
          speed: 2,
        },
      ],
      2,
      1280,
      720
    );

    expect(filter).toContain('setpts=(PTS-STARTPTS)/2');
    expect(filter).toContain('atempo=2');
  });

  it('mixes audio-only clips without adding a video overlay chain', () => {
    const filter = buildFilterComplex(
      [
        {
          id: 'clip-a',
          url: '/renders/audio-clip.m4a',
          startTime: 3,
          startOffset: 0.5,
          duration: 2,
          name: 'Audio Clip',
          layer: 0,
          mediaType: 'audio',
        },
      ],
      6,
      1280,
      720
    );

    expect(filter).not.toContain('[0:v]');
    expect(filter).not.toContain('overlay=eof_action=pass');
    expect(filter).toContain('format=yuv420p [vout]');
    expect(filter).toContain('amix=inputs=1:duration=longest [outa]');
  });

  it('uses transparent padding so upper layers do not hide lower layers', () => {
    const filter = buildFilterComplex(
      [
        {
          id: 'clip-a',
          url: '/uploads/clip-a.mp4',
          startTime: 0,
          startOffset: 0,
          duration: 4,
          name: 'Clip A',
          layer: 0,
          positionX: 25,
          positionY: 75,
          scale: 80,
          rotation: 15,
          cropLeft: 5,
          cropRight: 10,
          cropTop: 3,
          cropBottom: 2,
        },
      ],
      4,
      1080,
      1080
    );

    expect(filter).not.toContain('pad=1080:1080:(ow-iw)/2:(oh-ih)/2:color=black@0');
  });

  it('applies position, scale, rotation, and crop transforms', () => {
    const filter = buildFilterComplex(
      [
        {
          id: 'clip-a',
          url: '/uploads/clip-a.mp4',
          startTime: 0,
          startOffset: 0,
          duration: 4,
          name: 'Clip A',
          layer: 0,
          positionX: 25,
          positionY: 75,
          scale: 80,
          rotation: 15,
          cropLeft: 5,
          cropRight: 10,
          cropTop: 3,
          cropBottom: 2,
        },
      ],
      4,
      1280,
      720
    );

    expect(filter).toContain("crop=w='max(2\\,iw*(1-5/100-10/100))'");
    expect(filter).toContain('rotate=15*PI/180');
    expect(filter).toContain("scale=w='max(2\\,iw*0.8)'");
    expect(filter).toContain('setsar=1');
    expect(filter).toContain('overlay=x=main_w*25/100-overlay_w/2');
    expect(filter).toContain('y=main_h*75/100-overlay_h/2');
  });

  it('builds a silent fallback when there are no clips', () => {
    const filter = buildFilterComplex([], 7, 1920, 1080);

    expect(filter).toContain('anullsrc=r=44100:cl=stereo,atrim=0:7 [outa]');
  });
});
