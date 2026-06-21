import path from 'node:path';
import type { Express } from 'express';
import express from 'express';
import type { PrismaClient } from '@prisma/client';
import type { AuthServiceContract } from '../app';
import type { AppEnv } from '../config/env';
import { requireAuth, resolveUserScope } from '../middleware/auth.middleware';
import { requireAutomationToken } from '../middleware/automation-token.middleware';
import { CampaignService } from '../services/campaign.service';
import { ContactImportService } from '../services/contact-import.service';
import { DispatchService } from '../services/dispatch.service';
import { EncryptionService } from '../services/encryption.service';
import { EvolutionService } from '../services/evolution.service';
import { MediaService } from '../services/media.service';
import { MediaSigningService } from '../services/media-signing.service';
import { N8nService } from '../services/n8n.service';
import { sendError } from '../utils/response';
import { adminRoutes } from './admin.routes';
import { bootstrapRoutes } from './bootstrap.routes';
import { campaignRoutes } from './campaigns.routes';
import { dispatchRoutes } from './dispatch.routes';
import { evolutionRoutes } from './evolution.routes';
import { settingsRoutes } from './settings.routes';

export function registerRoutes(input: {
  app: Express;
  prisma: PrismaClient;
  authService: AuthServiceContract;
  env: AppEnv;
}) {
  const { app, prisma, authService, env } = input;
  const encryption = new EncryptionService(env.ENCRYPTION_KEY);
  const signer = new MediaSigningService(env.SESSION_SECRET);
  const campaigns = new CampaignService(prisma);
  const media = new MediaService(prisma, campaigns, signer, {
    uploadDir: env.UPLOAD_DIR,
    appUrl: env.APP_URL,
    signedUrlTtlSeconds: env.MEDIA_URL_TTL_SECONDS,
  });
  const imports = new ContactImportService(prisma, campaigns);
  const n8n = new N8nService(prisma, encryption);
  const evolution = new EvolutionService(prisma, encryption);
  const dispatch = new DispatchService(
    prisma,
    campaigns,
    media,
    env.DISPATCH_PROCESSING_TIMEOUT_MINUTES,
  );

  app.get('/api/v1/media/download/:fileName', async (req, res) => {
    const expires = Number(req.query.expires);
    const signature = typeof req.query.signature === 'string' ? req.query.signature : '';
    if (!signer.verify(req.params.fileName, expires, signature)) {
      return sendError(res, 403, 'URL de mídia inválida ou expirada.', 'INVALID_MEDIA_SIGNATURE');
    }
    const asset = await prisma.mediaAsset.findUnique({
      where: { fileName: req.params.fileName },
    });
    if (!asset) return sendError(res, 404, 'Mídia não encontrada.', 'MEDIA_NOT_FOUND');
    res.type(asset.mimeType);
    return res.sendFile(path.resolve(asset.storagePath));
  });

  app.use(
    '/api/v1/dispatch',
    requireAutomationToken(prisma, encryption),
    dispatchRoutes(prisma, dispatch),
  );

  const browserAuth = [
    requireAuth(authService),
    resolveUserScope(prisma),
  ];
  app.use('/api/v1', ...browserAuth, bootstrapRoutes(prisma));
  app.use('/api/v1', ...browserAuth, adminRoutes(prisma));
  app.use('/api/v1', ...browserAuth, settingsRoutes(prisma, encryption));
  app.use('/api/v1', ...browserAuth, campaignRoutes({
    prisma,
    campaigns,
    imports,
    media,
    n8n,
    maxUploadMb: env.MAX_UPLOAD_MB,
  }));
  app.use('/api/v1', ...browserAuth, evolutionRoutes(prisma, evolution));

  if (env.NODE_ENV === 'production') {
    const clientDir = path.resolve('dist/client');
    app.use(express.static(clientDir, { index: false }));
    app.use((req, res, next) => {
      if (req.method !== 'GET') return next();
      if (req.path.startsWith('/api/') || req.path === '/health') return next();
      return res.sendFile(path.join(clientDir, 'index.html'));
    });
  }
}
