import { describe, expect, it } from 'vitest';
import { nextCampaignStatus, nextContactStatusAfterFailure } from './campaign-state';

describe('campaign state transitions', () => {
  it('allows the operational lifecycle', () => {
    expect(nextCampaignStatus('ready', 'start')).toBe('running');
    expect(nextCampaignStatus('running', 'pause')).toBe('paused');
    expect(nextCampaignStatus('paused', 'resume')).toBe('running');
    expect(nextCampaignStatus('running', 'cancel')).toBe('cancelled');
  });

  it('rejects starting an invalid state', () => {
    expect(() => nextCampaignStatus('completed', 'start')).toThrow();
  });

  it('requeues failed contacts while attempts remain', () => {
    expect(nextContactStatusAfterFailure(1, 3)).toBe('pending');
    expect(nextContactStatusAfterFailure(3, 3)).toBe('failed');
  });
});
