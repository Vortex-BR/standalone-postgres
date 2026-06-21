import type { CampaignStatus, ContactStatus } from '@prisma/client';
import { AppError } from '../utils/app-error';

type CampaignAction = 'start' | 'pause' | 'resume' | 'cancel';

const transitions: Record<CampaignAction, Partial<Record<CampaignStatus, CampaignStatus>>> = {
  start: { ready: 'running' },
  pause: { running: 'paused' },
  resume: { paused: 'running' },
  cancel: {
    draft: 'cancelled',
    ready: 'cancelled',
    running: 'cancelled',
    paused: 'cancelled',
  },
};

export function nextCampaignStatus(
  current: CampaignStatus,
  action: CampaignAction,
): CampaignStatus {
  const next = transitions[action][current];
  if (!next) {
    throw new AppError(
      `Não é possível executar ${action} em uma campanha ${current}.`,
      409,
      'INVALID_CAMPAIGN_TRANSITION',
    );
  }
  return next;
}

export function nextContactStatusAfterFailure(
  attempts: number,
  maxAttempts: number,
): ContactStatus {
  return attempts < maxAttempts ? 'pending' : 'failed';
}
