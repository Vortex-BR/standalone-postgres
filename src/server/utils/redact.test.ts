import { describe, expect, it } from 'vitest';
import { redactSecrets } from './redact';

describe('redactSecrets', () => {
  it('redacts nested credential-like keys while preserving ordinary values', () => {
    expect(redactSecrets({
      ok: true,
      authorization: 'Bearer secret',
      nested: { apiKey: 'secret', message: 'safe' },
      items: [{ token: 'secret' }],
    })).toEqual({
      ok: true,
      authorization: '[REDACTED]',
      nested: { apiKey: '[REDACTED]', message: 'safe' },
      items: [{ token: '[REDACTED]' }],
    });
  });
});
