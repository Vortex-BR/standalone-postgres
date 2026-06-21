import { Router } from 'express';
import type { PrismaClient } from '@prisma/client';
import { sendSuccess } from '../utils/response';

export function bootstrapRoutes(prisma: PrismaClient): Router {
  const router = Router();

  router.get('/bootstrap', async (req, res) => {
    const [settings, config] = await Promise.all([
      prisma.globalSettings.findFirst(),
      prisma.userConfig.findUnique({ where: { userId: req.auth!.effectiveUserId } }),
    ]);
    return sendSuccess(res, {
      user: req.auth!.actor,
      effectiveUserId: req.auth!.effectiveUserId,
      apiBaseUrl: '/api/v1',
      status: {
        evolutionConfigured: Boolean(
          settings?.evolutionBaseUrl
          && settings.evolutionApiKeyEncrypted
          && config?.evolutionInstance,
        ),
        n8nConfigured: Boolean(
          (config?.resolvedWebhookUrl || (settings?.n8nWebhookBaseUrl && config?.webhookPath)),
        ),
      },
    });
  });

  router.get('/status', async (req, res) => {
    const campaignCounts = await prisma.campaign.groupBy({
      by: ['status'],
      where: { userId: req.auth!.effectiveUserId },
      _count: { _all: true },
    });
    return sendSuccess(res, { campaignCounts });
  });

  return router;
}
