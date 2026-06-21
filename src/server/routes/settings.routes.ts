import type { PrismaClient } from '@prisma/client';
import { Router } from 'express';
import {
  globalSettingsSchema,
  userConfigSchema,
} from '../../shared/contracts/api';
import { requireAdmin } from '../middleware/auth.middleware';
import { EncryptionService } from '../services/encryption.service';
import { sendSuccess } from '../utils/response';

export function settingsRoutes(
  prisma: PrismaClient,
  encryption: EncryptionService,
): Router {
  const router = Router();

  router.get('/settings/global', requireAdmin, async (_req, res) => {
    const settings = await prisma.globalSettings.findFirst();
    return sendSuccess(res, settings ? {
      id: settings.id,
      evolutionBaseUrl: settings.evolutionBaseUrl,
      n8nWebhookBaseUrl: settings.n8nWebhookBaseUrl,
      defaultMinSec: settings.defaultMinSec,
      defaultMaxSec: settings.defaultMaxSec,
      defaultMaxAttempts: settings.defaultMaxAttempts,
      hasEvolutionApiKey: Boolean(settings.evolutionApiKeyEncrypted),
      hasN8nApiKey: Boolean(settings.n8nApiKeyEncrypted),
      hasAutomationToken: Boolean(settings.automationTokenEncrypted),
    } : null);
  });

  router.post('/settings/global', requireAdmin, async (req, res) => {
    const input = globalSettingsSchema.parse(req.body);
    const current = await prisma.globalSettings.findFirst();
    const data = {
      evolutionBaseUrl: input.evolutionBaseUrl,
      n8nWebhookBaseUrl: input.n8nWebhookBaseUrl,
      defaultMinSec: input.defaultMinSec,
      defaultMaxSec: input.defaultMaxSec,
      defaultMaxAttempts: input.defaultMaxAttempts,
      evolutionApiKeyEncrypted: input.evolutionApiKey
        ? encryption.encrypt(input.evolutionApiKey)
        : undefined,
      n8nApiKeyEncrypted: input.n8nApiKey ? encryption.encrypt(input.n8nApiKey) : undefined,
      automationTokenEncrypted: input.automationToken
        ? encryption.encrypt(input.automationToken)
        : undefined,
    };
    const settings = current
      ? await prisma.globalSettings.update({ where: { id: current.id }, data })
      : await prisma.globalSettings.create({ data });
    return sendSuccess(res, {
      id: settings.id,
      hasEvolutionApiKey: Boolean(settings.evolutionApiKeyEncrypted),
      hasN8nApiKey: Boolean(settings.n8nApiKeyEncrypted),
      hasAutomationToken: Boolean(settings.automationTokenEncrypted),
    });
  });

  router.get('/settings/user-config', async (req, res) => {
    const config = await prisma.userConfig.findUnique({
      where: { userId: req.auth!.effectiveUserId },
    });
    return sendSuccess(res, config);
  });

  router.post('/settings/user-config', async (req, res) => {
    const input = userConfigSchema.parse(req.body);
    const config = await prisma.userConfig.upsert({
      where: { userId: req.auth!.effectiveUserId },
      create: { userId: req.auth!.effectiveUserId, ...input },
      update: input,
    });
    return sendSuccess(res, config);
  });

  return router;
}
