import { describe, expect, it } from 'vitest';
import { MediaSigningService } from './media-signing.service';

describe('MediaSigningService', () => {
  it('accepts valid signatures and rejects changed file names', () => {
    const service = new MediaSigningService('session-secret');
    const signed = service.sign('asset.jpg', 1_700_000_000);

    expect(service.verify('asset.jpg', signed.expires, signed.signature, 1_699_999_999)).toBe(true);
    expect(service.verify('other.jpg', signed.expires, signed.signature, 1_699_999_999)).toBe(false);
  });

  it('rejects expired signatures', () => {
    const service = new MediaSigningService('session-secret');
    const signed = service.sign('asset.jpg', 1_700_000_000);

    expect(service.verify('asset.jpg', signed.expires, signed.signature, 1_700_000_001)).toBe(false);
  });
});
