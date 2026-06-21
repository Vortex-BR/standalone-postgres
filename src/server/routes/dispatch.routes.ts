import type { Prisma, PrismaClient } from '@prisma/client';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import {
  dispatchLogSchema,
  dispatchNextSchema,
  dispatchResultSchema,
} from '../../shared/contracts/api';
import { DispatchService } from '../services/dispatch.service';
import { redactSecrets } from '../utils/redact';
import { sendSuccess } from '../utils/response';

export function dispatchRoutes(
  prisma: PrismaClient,
  dispatch: DispatchService,
): Router {
  const router = Router();
  router.use(rateLimit({
    windowMs: 60_000,
    limit: 600,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  }));

  router.get('/config', async (req, res) => {
    const { campaignId } = z.object({ campaignId: z.uuid() }).parse(req.query);
    return sendSuccess(res, await dispatch.config(campaignId));
  });

  router.post('/next', async (req, res) => {
    const input = dispatchNextSchema.parse(req.body);
    return sendSuccess(res, await dispatch.next(input.campaignId, input.workerId));
  });

  router.post('/result', async (req, res) => {
    const input = dispatchResultSchema.parse(req.body);
    return sendSuccess(res, await dispatch.result(input));
  });

  router.post('/log', async (req, res) => {
    const input = dispatchLogSchema.parse(req.body);
    const log = await prisma.campaignLog.create({
      data: {
        campaignId: input.campaignId,
        contactId: input.contactId,
        eventType: input.eventType,
        status: input.status,
        message: input.message,
        rawPayload: redactSecrets(input.rawPayload) as Prisma.InputJsonValue,
      },
    });
    return sendSuccess(res, log, 201);
  });

  return router;
}
