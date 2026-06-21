import { describe, expect, it } from 'vitest';
import { parseEnv } from './env';

const valid = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/app',
  SESSION_SECRET: 'a'.repeat(32),
  ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
};

describe('parseEnv', () => {
  it('applies operational defaults', () => {
    expect(parseEnv(valid)).toMatchObject({
      PORT: 3000,
      UPLOAD_DIR: './storage/uploads',
      MAX_UPLOAD_MB: 25,
      DEFAULT_MIN_SEC: 75,
      DEFAULT_MAX_SEC: 120,
    });
  });

  it('rejects encryption keys that are not 32 bytes', () => {
    expect(() => parseEnv({ ...valid, ENCRYPTION_KEY: 'short' })).toThrow();
  });
});
