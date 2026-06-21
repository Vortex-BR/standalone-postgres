import { describe, expect, it } from 'vitest';
import { resolveMessageTemplate } from './message.service';

describe('resolveMessageTemplate', () => {
  it('resolves standard and custom contact fields', () => {
    expect(resolveMessageTemplate(
      'Olá {name}, telefone {phone}, cidade {city}.',
      {
        name: 'Ana',
        phone: '11999999999',
        customFields: { city: 'São Paulo' },
      },
    )).toBe('Olá Ana, telefone 11999999999, cidade São Paulo.');
  });

  it('replaces unknown fields with an empty string', () => {
    expect(resolveMessageTemplate('Olá {unknown}', {
      name: 'Ana',
      phone: '11999999999',
      customFields: {},
    })).toBe('Olá ');
  });
});
