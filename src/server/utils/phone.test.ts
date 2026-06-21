import { describe, expect, it } from 'vitest';
import { normalizeBrazilianPhone } from './phone';

describe('normalizeBrazilianPhone', () => {
  it('prefixes Brazilian country code for valid local mobile numbers', () => {
    expect(normalizeBrazilianPhone('(11) 98765-4321')).toEqual({
      original: '(11) 98765-4321',
      normalized: '5511987654321',
      valid: true,
    });
  });

  it('keeps a valid country code', () => {
    expect(normalizeBrazilianPhone('+55 21 99876-5432').normalized).toBe('5521998765432');
  });

  it('rejects invalid area codes and lengths', () => {
    expect(normalizeBrazilianPhone('001234')).toMatchObject({ valid: false });
    expect(normalizeBrazilianPhone('119876543')).toMatchObject({ valid: false });
  });
});
