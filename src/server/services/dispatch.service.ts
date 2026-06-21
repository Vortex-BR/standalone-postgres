import { Prisma, type PrismaClient } from '@prisma/client';
import { AppError } from '../utils/app-error';
import { redactSecrets } from '../utils/redact';
import { nextContactStatusAfterFailure } from './campaign-state';
import { CampaignService } from './campaign.service';
import { MediaService } from './media.service';
import { resolveMessageTemplate } from './message.service';

interface WeightedMessage {
  id: string;
  weight: number;
}

export function selectWeightedMessage<T extends WeightedMessage>(
  messages: T[],
  random = Math.random,
): T | null {
  if (messages.length === 0) return null;
  const total = messages.reduce((sum, message) => sum + Math.max(1, message.weight), 0);
  let target = random() * total;
  for (const message of messages) {
    target -= Math.max(1, message.weight);
    if (target < 0) return message;
  }
  return messages[messages.length - 1];
}

const messageInclude = {
  audioMedia: true,
  imageMedia: true,
  videoMedia: true,
  link: true,
} satisfies Prisma.MessageVariationInclude;

export class DispatchService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly campaigns: CampaignService,
    private readonly media: MediaService,
    private readonly processingTimeoutMinutes: number,
  ) {}

  async config(campaignId: string) {
    const campaign = await this.prisma.campaign.findUnique({
      where: { id: campaignId },
      include: {
        user: { include: { config: true } },
        messages: { where: { active: true }, include: messageInclude },
      },
    });
    if (!campaign) throw new AppError('Campanha não encontrada.', 404, 'CAMPAIGN_NOT_FOUND');
    return {
      campaign: {
        id: campaign.id,
        name: campaign.name,
        status: campaign.status,
        minSec: campaign.minSec,
        maxSec: campaign.maxSec,
        safeModeEnabled: campaign.safeModeEnabled,
      },
      evolutionInstance: campaign.user.config?.evolutionInstance || null,
      messageVariations: campaign.messages.map((message) => this.serializeMessage(message)),
    };
  }

  async next(campaignId: string, workerId: string) {
    const result = await this.prisma.$transaction(async (tx) => {
      const campaign = await tx.campaign.findUnique({ where: { id: campaignId } });
      if (!campaign) return { hasNext: false as const, reason: 'campaign_not_found' as const };
      if (campaign.status === 'paused') return { hasNext: false as const, reason: 'campaign_paused' as const };
      if (campaign.status === 'completed') return { hasNext: false as const, reason: 'campaign_completed' as const };
      if (campaign.status === 'cancelled') return { hasNext: false as const, reason: 'campaign_cancelled' as const };
      if (campaign.status !== 'running') return { hasNext: false as const, reason: 'campaign_not_running' as const };

      const timeout = new Date(Date.now() - this.processingTimeoutMinutes * 60_000);
      await tx.campaignContact.updateMany({
        where: {
          campaignId,
          status: 'processing',
          processingStartedAt: { lt: timeout },
        },
        data: {
          status: 'pending',
          processingStartedAt: null,
          lastError: 'Reserva expirada; contato devolvido à fila.',
        },
      });

      const rows = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT id
        FROM campaign_contacts
        WHERE campaign_id = CAST(${campaignId} AS uuid)
          AND status = 'pending'::"ContactStatus"
          AND opt_out = false
          AND attempts < max_attempts
        ORDER BY created_at ASC
        FOR UPDATE SKIP LOCKED
        LIMIT 1
      `);
      const selected = rows[0];
      if (!selected) {
        const remaining = await tx.campaignContact.count({
          where: { campaignId, status: { in: ['pending', 'processing'] } },
        });
        if (remaining === 0) {
          await tx.campaign.update({
            where: { id: campaignId },
            data: { status: 'completed', completedAt: new Date() },
          });
          await tx.dispatchJob.updateMany({
            where: { campaignId, status: { in: ['queued', 'running', 'paused'] } },
            data: { status: 'completed' },
          });
          await tx.campaignLog.create({
            data: {
              campaignId,
              eventType: 'campaign_completed',
              message: 'Campanha concluída automaticamente.',
            },
          });
          return { hasNext: false as const, reason: 'campaign_completed' as const };
        }
        return { hasNext: false as const, reason: 'no_pending_contacts' as const };
      }

      const messages = await tx.messageVariation.findMany({
        where: { campaignId, active: true },
        include: messageInclude,
      });
      const message = selectWeightedMessage(messages);
      if (!message) throw new AppError('Nenhuma mensagem ativa disponível.', 409, 'NO_ACTIVE_MESSAGE');
      const now = new Date();
      const contact = await tx.campaignContact.update({
        where: { id: selected.id },
        data: {
          status: 'processing',
          attempts: { increment: 1 },
          lastAttemptAt: now,
          processingStartedAt: now,
          lastError: null,
        },
      });
      const attempt = await tx.dispatchAttempt.create({
        data: {
          campaignId,
          contactId: contact.id,
          messageVariationId: message.id,
          attemptNumber: contact.attempts,
          requestPayload: { workerId },
        },
      });
      const job = await tx.dispatchJob.findFirst({
        where: { campaignId, status: 'running' },
        orderBy: { createdAt: 'desc' },
      });
      if (job) {
        await tx.dispatchJob.update({
          where: { id: job.id },
          data: { lockedBy: workerId, lockedAt: now, currentContactId: contact.id },
        });
      }
      await tx.campaignLog.create({
        data: {
          campaignId,
          contactId: contact.id,
          jobId: job?.id,
          eventType: 'dispatch_next',
          status: 'processing',
          message: `Contato reservado pelo worker ${workerId}.`,
          rawPayload: { attemptId: attempt.id, workerId },
        },
      });
      return { hasNext: true as const, campaign, contact, message, attemptId: attempt.id };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });

    if (!result.hasNext) return result;
    const contactFields = (result.contact.customFields || {}) as Record<string, unknown>;
    const message = this.serializeMessage(result.message, {
      name: result.contact.name,
      phone: result.contact.phone,
      customFields: contactFields,
    });
    return {
      hasNext: true as const,
      attemptId: result.attemptId,
      campaign: {
        id: result.campaign.id,
        name: result.campaign.name,
        minSec: result.campaign.minSec,
        maxSec: result.campaign.maxSec,
      },
      contact: {
        id: result.contact.id,
        name: result.contact.name,
        phone: result.contact.phone,
        normalizedPhone: result.contact.normalizedPhone,
        email: result.contact.email,
        customFields: result.contact.customFields,
      },
      message,
    };
  }

  async result(input: {
    campaignId: string;
    contactId: string;
    messageVariationId?: string | null;
    attemptId: string;
    status: 'sent' | 'failed';
    error?: string;
    evolutionResponse?: unknown;
    n8nResponse?: unknown;
  }) {
    const consolidated = await this.prisma.$transaction(async (tx) => {
      const attempt = await tx.dispatchAttempt.findFirst({
        where: {
          id: input.attemptId,
          campaignId: input.campaignId,
          contactId: input.contactId,
        },
        include: { contact: true, campaign: true },
      });
      if (!attempt) throw new AppError('Tentativa não encontrada.', 404, 'ATTEMPT_NOT_FOUND');
      if (attempt.status !== 'processing') {
        return { idempotent: true, contactStatus: attempt.contact.status };
      }
      const now = new Date();
      if (attempt.campaign.status === 'cancelled') {
        await tx.dispatchAttempt.update({
          where: { id: attempt.id },
          data: {
            status: 'failed',
            errorMessage: 'Resultado tardio recebido após cancelamento.',
            finishedAt: now,
          },
        });
        await tx.campaignContact.update({
          where: { id: input.contactId },
          data: { status: 'skipped', processingStartedAt: null },
        });
        await tx.campaignLog.create({
          data: {
            campaignId: input.campaignId,
            contactId: input.contactId,
            eventType: 'dispatch_result',
            status: 'late_after_cancel',
            message: 'Resultado tardio ignorado após cancelamento.',
          },
        });
        return { idempotent: false, contactStatus: 'skipped' as const };
      }

      const contactStatus = input.status === 'sent'
        ? 'sent'
        : nextContactStatusAfterFailure(attempt.contact.attempts, attempt.contact.maxAttempts);
      await tx.campaignContact.update({
        where: { id: input.contactId },
        data: {
          status: contactStatus,
          sentAt: input.status === 'sent' ? now : undefined,
          lastError: input.status === 'failed' ? input.error || 'Falha sem detalhe.' : null,
          processingStartedAt: null,
        },
      });
      await tx.dispatchAttempt.update({
        where: { id: attempt.id },
        data: {
          status: input.status,
          messageVariationId: input.messageVariationId,
          evolutionResponse: input.evolutionResponse as Prisma.InputJsonValue,
          n8nResponse: input.n8nResponse as Prisma.InputJsonValue,
          errorMessage: input.error,
          finishedAt: now,
        },
      });
      await tx.dispatchJob.updateMany({
        where: { campaignId: input.campaignId, currentContactId: input.contactId },
        data: {
          currentContactId: null,
          lockedAt: null,
          lockedBy: null,
          processedCount: { increment: 1 },
          lastError: input.status === 'failed' ? input.error : null,
        },
      });
      await tx.campaignLog.create({
        data: {
          campaignId: input.campaignId,
          contactId: input.contactId,
          eventType: input.status === 'sent' ? 'contact_sent' : 'contact_failed',
          status: input.status,
          message: input.status === 'sent' ? 'Mensagem enviada.' : input.error || 'Falha no envio.',
          rawPayload: {
            attemptId: input.attemptId,
            evolutionResponse: redactSecrets(input.evolutionResponse) ?? null,
            n8nResponse: redactSecrets(input.n8nResponse) ?? null,
          } as Prisma.InputJsonValue,
        },
      });
      return { idempotent: false, contactStatus };
    });
    await this.campaigns.reconcileCounters(input.campaignId);
    return consolidated;
  }

  private serializeMessage(
    message: Prisma.MessageVariationGetPayload<{ include: typeof messageInclude }>,
    contact?: { name: string; phone: string; customFields: Record<string, unknown> },
  ) {
    const media = (asset: typeof message.audioMedia) => asset
      ? {
          id: asset.id,
          url: this.media.signedUrl(asset.fileName),
          fileName: asset.originalName,
          mimeType: asset.mimeType,
          context: asset.context,
        }
      : null;
    return {
      id: message.id,
      name: message.name,
      text: contact && message.text ? resolveMessageTemplate(message.text, contact) : message.text,
      weight: message.weight,
      link: message.link ? { label: message.link.label, url: message.link.url } : null,
      audio: media(message.audioMedia),
      image: media(message.imageMedia),
      video: media(message.videoMedia),
    };
  }
}
