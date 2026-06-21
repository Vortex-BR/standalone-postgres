import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { EncryptionService } from './encryption.service';

describe('EncryptionService', () => {
  it('round-trips secrets without storing plaintext', () => {
    const service = new EncryptionService(randomBytes(32).toString('base64'));
    const encrypted = service.encrypt('top-secret');

    expect(encrypted).not.toContain('top-secret');
    expect(service.decrypt(encrypted)).toBe('top-secret');
  });

  it('rejects tampered ciphertext', () => {
    const service = new EncryptionService(randomBytes(32).toString('base64'));
    const encrypted = service.encrypt('top-secret');
    const tampered = `${encrypted.slice(0, -2)}aa`;

    expect(() => service.decrypt(tampered)).toThrow();
  });
});
