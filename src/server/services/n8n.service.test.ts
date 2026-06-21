import { describe, expect, it } from 'vitest';
import { resolveWebhookUrl } from './n8n.service';

describe('resolveWebhookUrl', () => {
  it('prefers an explicitly resolved URL', () => {
    expect(resolveWebhookUrl(
      'https://n8n.example.com/webhook',
      '/campaign',
      'https://custom.example.com/hook',
    )).toBe('https://custom.example.com/hook');
  });

  it('joins base URL and path without duplicate slashes', () => {
    expect(resolveWebhookUrl(
      'https://n8n.example.com/webhook/',
      '/campaign',
      null,
    )).toBe('https://n8n.example.com/webhook/campaign');
  });
});
