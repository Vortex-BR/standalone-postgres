import { describe, expect, it } from 'vitest';
import { mediaKindForMime } from './media.service';

describe('mediaKindForMime', () => {
  it('accepts supported media types', () => {
    expect(mediaKindForMime('image/jpeg')).toBe('image');
    expect(mediaKindForMime('audio/mpeg')).toBe('audio');
    expect(mediaKindForMime('video/mp4')).toBe('video');
    expect(mediaKindForMime('application/pdf')).toBe('document');
  });

  it('rejects executable and unknown types', () => {
    expect(() => mediaKindForMime('application/x-msdownload')).toThrow();
    expect(() => mediaKindForMime('application/octet-stream')).toThrow();
  });
});
