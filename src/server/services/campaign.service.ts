import type {
  CampaignEventType,
  CampaignStatus,
  ContactStatus,
  Prisma,
  PrismaClient,
} from '@prisma/client';
import type { CampaignInput } from '../../shared/contracts/api';
import { AppError } from '../utils/app-error';
import { nextCampaignStatus } from './campaign-state';

export class CampaignService {
  constructor(private readonly prisma: PrismaClient) {}

  async requireOwned(campaignId: string, userId: string) {
    const campaign = await this.prisma.campaign.findFirst({
      where: { id: campaignId, userId },
    });
    if (!campaign) throw new AppError('Campanha não encontrada.', 404, 'CAMPAIGN_NOT_FOUND');
    return campaign;
  }

  async list(userId: string, page: number, pageSize: number) {
    const where = { userId };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.campaign.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.campaign.count({ where }),
    ]);
    return { items, page, pageSize, total };
  }

  async create(userId: string, actorUserId: string, input: CampaignInput) {
    return this.prisma.$transaction(async (tx) => {
      const campaign = await tx.campaign.create({
        data: {
          userId,
          name: input.name,
          description: input.description,
          deliveryProfile: input.deliveryProfile,
          minSec: input.minSec,
          maxSec: input.maxSec,
          safeModeEnabled: input.safeModeEnabled,
        },
      });
      await tx.campaignLog.create({
        data: {
          campaignId: campaign.id,
          actorUserId,
          eventType: 'campaign_created',
          message: `Campanha "${campaign.name}" criada.`,
        },
      });
      return campaign;
    });
  }

  async update(campaignId: string, userId: string, actorUserId: string, input: CampaignInput) {
    const campaign = await this.requireOwned(campaignId, userId);
    if (['running', 'completed', 'cancelled'].includes(campaign.status)) {
      throw new AppError('Esta campanha não pode ser editada no estado atual.', 409, 'CAMPAIGN_NOT_EDITABLE');
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.campaign.update({
        where: { id: campaignId },
        data: input,
      });
      await tx.campaignLog.create({
        data: {
          campaignId,
          actorUserId,
          eventType: 'campaign_updated',
          message: 'Campanha atualizada.',
        },
      });
      return updated;
    });
  }

  async remove(campaignId: string, userId: string): Promise<void> {
    const campaign = await this.requireOwned(campaignId, userId);
    if (campaign.status === 'running') {
      throw new AppError('Pause ou cancele a campanha antes de excluir.', 409, 'CAMPAIGN_RUNNING');
    }
    await this.prisma.campaign.delete({ where: { id: campaignId } });
  }

  async reconcileCounters(campaignId: string): Promise<void> {
    const groups = await this.prisma.campaignContact.groupBy({
      by: ['status'],
      where: { campaignId },
      _count: { _all: true },
    });
    const counts = Object.fromEntries(
      groups.map((entry) => [entry.status, entry._count._all]),
    ) as Partial<Record<ContactStatus, number>>;
    const totalContacts = groups.reduce((sum, entry) => sum + entry._count._all, 0);

    await this.prisma.campaign.update({
      where: { id: campaignId },
      data: {
        totalContacts,
        totalPending: counts.pending || 0,
        totalProcessing: counts.processing || 0,
        totalSent: counts.sent || 0,
        totalFailed: counts.failed || 0,
        totalSkipped: counts.skipped || 0,
        totalInvalid: counts.invalid || 0,
        totalBlocked: counts.blocked || 0,
      },
    });
    await this.refreshReadiness(campaignId);
  }

  async refreshReadiness(campaignId: string): Promise<void> {
    const campaign = await this.prisma.campaign.findUnique({
      where: { id: campaignId },
      select: {
        status: true,
        _count: {
          select: {
            contacts: { where: { status: { in: ['pending', 'failed'] }, optOut: false } },
            messages: { where: { active: true } },
          },
        },
      },
    });
    if (!campaign || !['draft', 'ready'].includes(campaign.status)) return;
    const ready = campaign._count.contacts > 0 && campaign._count.messages > 0;
    const status: CampaignStatus = ready ? 'ready' : 'draft';
    if (campaign.status !== status) {
      await this.prisma.campaign.update({ where: { id: campaignId }, data: { status } });
    }
  }

  async transition(
    campaignId: string,
    userId: string,
    actorUserId: string,
    action: 'start' | 'pause' | 'resume' | 'cancel',
  ) {
    const campaign = await this.requireOwned(campaignId, userId);
    if (action === 'start' || action === 'resume') {
      await this.reconcileCounters(campaignId);
    }
    const current = await this.requireOwned(campaignId, userId);
    const status = nextCampaignStatus(current.status, action);
    const now = new Date();
    const timestamp: Prisma.CampaignUpdateInput = action === 'start'
      ? { startedAt: now }
      : action === 'pause'
        ? { pausedAt: now }
        : action === 'resume'
          ? { resumedAt: now }
          : { cancelledAt: now };
    const eventType: CampaignEventType = action === 'start'
      ? 'campaign_started'
      : action === 'pause'
        ? 'campaign_paused'
        : action === 'resume'
          ? 'campaign_resumed'
          : 'campaign_cancelled';

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.campaign.update({
        where: { id: campaignId },
        data: { status, ...timestamp },
      });
      await tx.dispatchJob.updateMany({
        where: { campaignId, status: { in: ['queued', 'running', 'paused'] } },
        data: {
          status: status === 'running'
            ? 'running'
            : status === 'paused'
              ? 'paused'
              : 'cancelled',
        },
      });
      if (action === 'start') {
        await tx.dispatchJob.create({ data: { campaignId, status: 'running' } });
      }
      await tx.campaignLog.create({
        data: {
          campaignId,
          actorUserId,
          eventType,
          message: `Campanha ${action}.`,
        },
      });
      return updated;
    });
  }

  async stats(campaignId: string, userId: string) {
    await this.requireOwned(campaignId, userId);
    await this.reconcileCounters(campaignId);
    return this.prisma.campaign.findUnique({ where: { id: campaignId } });
  }

  async logs(campaignId: string, userId: string, page: number, pageSize: number) {
    await this.requireOwned(campaignId, userId);
    const where = { campaignId };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.campaignLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.campaignLog.count({ where }),
    ]);
    return { items, page, pageSize, total };
  }
}
