import type { Prisma, PrismaClient } from '@prisma/client';
import { unlink } from 'node:fs/promises';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  campaignInputSchema,
  contactInputSchema,
  linkInputSchema,
  messageInputSchema,
  paginationSchema,
} from '../../shared/contracts/api';
import { CampaignService } from '../services/campaign.service';
import {
  ContactImportService,
  parseContactFile,
} from '../services/contact-import.service';
import { MediaService } from '../services/media.service';
import { N8nService } from '../services/n8n.service';
import { AppError } from '../utils/app-error';
import { normalizeBrazilianPhone } from '../utils/phone';
import { sendSuccess } from '../utils/response';

const contactQuerySchema = paginationSchema.extend({
  status: z.enum(['pending', 'processing', 'sent', 'failed', 'skipped', 'blocked', 'invalid']).optional(),
  leadTemperature: z.enum(['hot', 'warm', 'cold', 'unknown']).optional(),
  search: z.string().trim().max(160).optional(),
});

export function campaignRoutes(dependencies: {
  prisma: PrismaClient;
  campaigns: CampaignService;
  imports: ContactImportService;
  media: MediaService;
  n8n: N8nService;
  maxUploadMb: number;
}): Router {
  const { prisma, campaigns, imports, media, n8n } = dependencies;
  const router = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: dependencies.maxUploadMb * 1024 * 1024 },
  });

  async function validateMessageReferences(input: z.infer<typeof messageInputSchema>, campaignId: string, userId: string) {
    const mediaIds = [input.audioMediaId, input.imageMediaId, input.videoMediaId].filter(
      (id): id is string => Boolean(id),
    );
    if (mediaIds.length) {
      const count = await prisma.mediaAsset.count({
        where: { id: { in: mediaIds }, campaignId, userId },
      });
      if (count !== new Set(mediaIds).size) {
        throw new AppError('Uma ou mais mídias não pertencem à campanha.', 403, 'INVALID_MEDIA_REFERENCE');
      }
    }
    if (input.linkId) {
      const link = await prisma.campaignLink.findFirst({
        where: { id: input.linkId, campaignId, userId },
        select: { id: true },
      });
      if (!link) throw new AppError('O link não pertence à campanha.', 403, 'INVALID_LINK_REFERENCE');
    }
  }

  router.get('/campaigns', async (req, res) => {
    const page = paginationSchema.parse(req.query);
    return sendSuccess(res, await campaigns.list(req.auth!.effectiveUserId, page.page, page.pageSize));
  });

  router.post('/campaigns', async (req, res) => {
    const input = campaignInputSchema.parse(req.body);
    const campaign = await campaigns.create(
      req.auth!.effectiveUserId,
      req.auth!.actor.id,
      input,
    );
    return sendSuccess(res, campaign, 201);
  });

  router.get('/campaigns/:id', async (req, res) => {
    await campaigns.requireOwned(req.params.id, req.auth!.effectiveUserId);
    const campaign = await prisma.campaign.findUnique({
      where: { id: req.params.id },
      include: {
        messages: { include: { audioMedia: true, imageMedia: true, videoMedia: true, link: true } },
        links: true,
        mediaAssets: true,
      },
    });
    return sendSuccess(res, campaign ? {
      ...campaign,
      mediaAssets: campaign.mediaAssets.map((item) => ({
        ...item,
        signedUrl: media.signedUrl(item.fileName),
      })),
    } : null);
  });

  router.put('/campaigns/:id', async (req, res) => {
    const campaign = await campaigns.update(
      req.params.id,
      req.auth!.effectiveUserId,
      req.auth!.actor.id,
      campaignInputSchema.parse(req.body),
    );
    return sendSuccess(res, campaign);
  });

  router.delete('/campaigns/:id', async (req, res) => {
    const assets = await prisma.mediaAsset.findMany({
      where: { campaignId: req.params.id, userId: req.auth!.effectiveUserId },
      select: { storagePath: true },
    });
    await campaigns.remove(req.params.id, req.auth!.effectiveUserId);
    await Promise.all(assets.map((asset) => unlink(asset.storagePath).catch(() => undefined)));
    return sendSuccess(res, { deleted: true });
  });

  for (const action of ['start', 'pause', 'resume', 'cancel'] as const) {
    router.post(`/campaigns/:id/${action}`, async (req, res) => {
      if (action === 'start') {
        const current = await campaigns.requireOwned(req.params.id, req.auth!.effectiveUserId);
        if (current.safeModeEnabled && req.body?.confirmed !== true) {
          throw new AppError(
            'Confirme explicitamente o início da campanha em modo seguro.',
            409,
            'SAFE_MODE_CONFIRMATION_REQUIRED',
          );
        }
      }
      if (action === 'start' || action === 'resume') {
        await n8n.validate(req.auth!.effectiveUserId);
      }
      const campaign = await campaigns.transition(
        req.params.id,
        req.auth!.effectiveUserId,
        req.auth!.actor.id,
        action,
      );
      let webhook = null;
      if (action === 'start' || action === 'resume') {
        webhook = await n8n.trigger(campaign.id, campaign.userId, action);
      }
      return sendSuccess(res, { campaign, webhook });
    });
  }

  router.get('/campaigns/:id/stats', async (req, res) => {
    return sendSuccess(res, await campaigns.stats(req.params.id, req.auth!.effectiveUserId));
  });

  router.get('/campaigns/:id/logs', async (req, res) => {
    const page = paginationSchema.parse(req.query);
    return sendSuccess(
      res,
      await campaigns.logs(req.params.id, req.auth!.effectiveUserId, page.page, page.pageSize),
    );
  });

  router.get('/campaigns/:id/contacts', async (req, res) => {
    await campaigns.requireOwned(req.params.id, req.auth!.effectiveUserId);
    const query = contactQuerySchema.parse(req.query);
    const where: Prisma.CampaignContactWhereInput = {
      campaignId: req.params.id,
      status: query.status,
      leadTemperature: query.leadTemperature,
      ...(query.search ? {
        OR: [
          { name: { contains: query.search, mode: 'insensitive' } },
          { phone: { contains: query.search } },
          { normalizedPhone: { contains: query.search.replace(/\D/g, '') } },
        ],
      } : {}),
    };
    const [items, total] = await prisma.$transaction([
      prisma.campaignContact.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.campaignContact.count({ where }),
    ]);
    return sendSuccess(res, { items, total, page: query.page, pageSize: query.pageSize });
  });

  router.post('/campaigns/:id/contacts', async (req, res) => {
    await campaigns.requireOwned(req.params.id, req.auth!.effectiveUserId);
    const input = contactInputSchema.parse(req.body);
    const normalized = normalizeBrazilianPhone(input.phone);
    const contact = await prisma.campaignContact.create({
      data: {
        campaignId: req.params.id,
        name: input.name,
        phone: input.phone,
        email: input.email,
        source: input.source,
        tags: input.tags as Prisma.InputJsonValue,
        customFields: input.customFields as Prisma.InputJsonValue,
        consentStatus: input.consentStatus,
        leadTemperature: input.leadTemperature,
        optOut: input.optOut,
        normalizedPhone: normalized.normalized,
        status: !normalized.valid
          ? 'invalid'
          : input.optOut
            ? 'blocked'
            : 'pending',
        optOutAt: input.optOut ? new Date() : null,
      },
    });
    await campaigns.reconcileCounters(req.params.id);
    return sendSuccess(res, contact, 201);
  });

  router.put('/campaigns/:id/contacts/:contactId', async (req, res) => {
    await campaigns.requireOwned(req.params.id, req.auth!.effectiveUserId);
    const input = contactInputSchema.parse(req.body);
    const existing = await prisma.campaignContact.findFirst({
      where: { id: req.params.contactId, campaignId: req.params.id },
    });
    if (!existing) throw new AppError('Contato não encontrado.', 404, 'CONTACT_NOT_FOUND');
    const normalized = normalizeBrazilianPhone(input.phone);
    const contact = await prisma.campaignContact.update({
      where: { id: existing.id },
      data: {
        name: input.name,
        phone: input.phone,
        email: input.email,
        source: input.source,
        tags: input.tags as Prisma.InputJsonValue,
        customFields: input.customFields as Prisma.InputJsonValue,
        consentStatus: input.consentStatus,
        leadTemperature: input.leadTemperature,
        optOut: input.optOut,
        normalizedPhone: normalized.normalized,
        status: !normalized.valid
          ? 'invalid'
          : input.optOut
            ? 'blocked'
            : existing.status === 'invalid' || existing.status === 'blocked'
              ? 'pending'
              : existing.status,
        optOutAt: input.optOut ? existing.optOutAt || new Date() : null,
      },
    });
    await campaigns.reconcileCounters(req.params.id);
    return sendSuccess(res, contact);
  });

  router.delete('/campaigns/:id/contacts/:contactId', async (req, res) => {
    await campaigns.requireOwned(req.params.id, req.auth!.effectiveUserId);
    const deleted = await prisma.campaignContact.deleteMany({
      where: { id: req.params.contactId, campaignId: req.params.id },
    });
    if (!deleted.count) throw new AppError('Contato não encontrado.', 404, 'CONTACT_NOT_FOUND');
    await campaigns.reconcileCounters(req.params.id);
    return sendSuccess(res, { deleted: true });
  });

  router.post(
    '/campaigns/:id/contacts/import-preview',
    upload.single('file'),
    async (req, res) => {
      let rows: Record<string, unknown>[];
      let sourceFileName: string | undefined;
      if (req.file) {
        rows = await parseContactFile(req.file.buffer, req.file.originalname);
        sourceFileName = req.file.originalname;
      } else {
        const parsed = z.object({
          contacts: z.array(z.record(z.string(), z.unknown())).min(1).max(50_000),
          sourceFileName: z.string().max(255).optional(),
        }).parse(req.body);
        rows = parsed.contacts;
        sourceFileName = parsed.sourceFileName;
      }
      const batch = await imports.preview({
        userId: req.auth!.effectiveUserId,
        campaignId: req.params.id,
        sourceFileName,
        rows,
      });
      return sendSuccess(res, batch, 201);
    },
  );

  router.post('/campaigns/:id/contacts/import-confirm', async (req, res) => {
    const input = z.object({
      batchId: z.uuid(),
      duplicateStrategy: z.enum(['skip', 'update']).default('skip'),
    }).parse(req.body);
    return sendSuccess(res, await imports.confirm({
      userId: req.auth!.effectiveUserId,
      campaignId: req.params.id,
      actorUserId: req.auth!.actor.id,
      ...input,
    }));
  });

  router.get('/campaigns/:id/messages', async (req, res) => {
    await campaigns.requireOwned(req.params.id, req.auth!.effectiveUserId);
    return sendSuccess(res, await prisma.messageVariation.findMany({
      where: { campaignId: req.params.id },
      include: { audioMedia: true, imageMedia: true, videoMedia: true, link: true },
      orderBy: { createdAt: 'asc' },
    }));
  });

  router.post('/campaigns/:id/messages', async (req, res) => {
    await campaigns.requireOwned(req.params.id, req.auth!.effectiveUserId);
    const input = messageInputSchema.parse(req.body);
    await validateMessageReferences(input, req.params.id, req.auth!.effectiveUserId);
    const message = await prisma.messageVariation.create({
      data: { campaignId: req.params.id, ...input },
    });
    await campaigns.refreshReadiness(req.params.id);
    return sendSuccess(res, message, 201);
  });

  router.put('/campaigns/:id/messages/:messageId', async (req, res) => {
    await campaigns.requireOwned(req.params.id, req.auth!.effectiveUserId);
    const existing = await prisma.messageVariation.findFirst({
      where: { id: req.params.messageId, campaignId: req.params.id },
    });
    if (!existing) throw new AppError('Mensagem não encontrada.', 404, 'MESSAGE_NOT_FOUND');
    const input = messageInputSchema.parse(req.body);
    await validateMessageReferences(input, req.params.id, req.auth!.effectiveUserId);
    const message = await prisma.messageVariation.update({
      where: { id: existing.id },
      data: input,
    });
    await campaigns.refreshReadiness(req.params.id);
    return sendSuccess(res, message);
  });

  router.delete('/campaigns/:id/messages/:messageId', async (req, res) => {
    await campaigns.requireOwned(req.params.id, req.auth!.effectiveUserId);
    const deleted = await prisma.messageVariation.deleteMany({
      where: { id: req.params.messageId, campaignId: req.params.id },
    });
    if (!deleted.count) throw new AppError('Mensagem não encontrada.', 404, 'MESSAGE_NOT_FOUND');
    await campaigns.refreshReadiness(req.params.id);
    return sendSuccess(res, { deleted: true });
  });

  router.get('/campaigns/:id/links', async (req, res) => {
    await campaigns.requireOwned(req.params.id, req.auth!.effectiveUserId);
    return sendSuccess(res, await prisma.campaignLink.findMany({
      where: { campaignId: req.params.id },
      orderBy: { createdAt: 'asc' },
    }));
  });

  router.post('/campaigns/:id/links', async (req, res) => {
    await campaigns.requireOwned(req.params.id, req.auth!.effectiveUserId);
    const link = await prisma.campaignLink.create({
      data: {
        campaignId: req.params.id,
        userId: req.auth!.effectiveUserId,
        ...linkInputSchema.parse(req.body),
      },
    });
    return sendSuccess(res, link, 201);
  });

  router.put('/campaigns/:id/links/:linkId', async (req, res) => {
    await campaigns.requireOwned(req.params.id, req.auth!.effectiveUserId);
    const existing = await prisma.campaignLink.findFirst({
      where: { id: req.params.linkId, campaignId: req.params.id },
    });
    if (!existing) throw new AppError('Link não encontrado.', 404, 'LINK_NOT_FOUND');
    return sendSuccess(res, await prisma.campaignLink.update({
      where: { id: existing.id },
      data: linkInputSchema.parse(req.body),
    }));
  });

  router.delete('/campaigns/:id/links/:linkId', async (req, res) => {
    await campaigns.requireOwned(req.params.id, req.auth!.effectiveUserId);
    const deleted = await prisma.campaignLink.deleteMany({
      where: { id: req.params.linkId, campaignId: req.params.id },
    });
    if (!deleted.count) throw new AppError('Link não encontrado.', 404, 'LINK_NOT_FOUND');
    return sendSuccess(res, { deleted: true });
  });

  router.get('/campaigns/:id/media', async (req, res) => {
    await campaigns.requireOwned(req.params.id, req.auth!.effectiveUserId);
    const items = await prisma.mediaAsset.findMany({
      where: { campaignId: req.params.id, userId: req.auth!.effectiveUserId },
      orderBy: { createdAt: 'desc' },
    });
    return sendSuccess(res, items.map((item) => ({ ...item, signedUrl: media.signedUrl(item.fileName) })));
  });

  router.post('/campaigns/:id/media', upload.single('file'), async (req, res) => {
    if (!req.file) throw new AppError('Arquivo obrigatório.', 400, 'FILE_REQUIRED');
    const asset = await media.save({
      userId: req.auth!.effectiveUserId,
      campaignId: req.params.id,
      originalName: req.file.originalname,
      buffer: req.file.buffer,
      context: typeof req.body.context === 'string' ? req.body.context : undefined,
    });
    await prisma.campaignLog.create({
      data: {
        campaignId: req.params.id,
        actorUserId: req.auth!.actor.id,
        eventType: 'media_uploaded',
        message: `Mídia ${asset.originalName} enviada.`,
        rawPayload: { mediaId: asset.id, mimeType: asset.mimeType, size: asset.fileSize },
      },
    });
    return sendSuccess(res, { ...asset, signedUrl: media.signedUrl(asset.fileName) }, 201);
  });

  router.delete('/media/:mediaId', async (req, res) => {
    await media.remove(req.params.mediaId, req.auth!.effectiveUserId);
    return sendSuccess(res, { deleted: true });
  });

  return router;
}
