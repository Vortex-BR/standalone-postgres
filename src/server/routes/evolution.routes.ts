import type { PrismaClient } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { EvolutionService } from '../services/evolution.service';
import { AppError } from '../utils/app-error';
import { sendSuccess } from '../utils/response';

export function evolutionRoutes(
  prisma: PrismaClient,
  evolution: EvolutionService,
): Router {
  const router = Router();

  async function resolveInstance(userId: string, requested?: string): Promise<string> {
    if (requested) return requested;
    const config = await prisma.userConfig.findUnique({ where: { userId } });
    if (!config?.evolutionInstance) {
      throw new AppError('Instância Evolution não configurada.', 409, 'EVOLUTION_INSTANCE_REQUIRED');
    }
    return config.evolutionInstance;
  }

  router.get('/evolution/instances', async (_req, res) => {
    return sendSuccess(res, await evolution.request('/instance/fetchInstances'));
  });

  router.get('/evolution/status', async (req, res) => {
    const query = z.object({ instance: z.string().optional() }).parse(req.query);
    const instance = await resolveInstance(req.auth!.effectiveUserId, query.instance);
    return sendSuccess(
      res,
      await evolution.request(`/instance/connectionState/${encodeURIComponent(instance)}`),
    );
  });

  router.get('/evolution/qrcode', async (req, res) => {
    const query = z.object({ instance: z.string().optional() }).parse(req.query);
    const instance = await resolveInstance(req.auth!.effectiveUserId, query.instance);
    return sendSuccess(
      res,
      await evolution.request(`/instance/connect/${encodeURIComponent(instance)}`),
    );
  });

  router.post('/evolution/disconnect', async (req, res) => {
    const input = z.object({ instance: z.string().optional() }).parse(req.body);
    const instance = await resolveInstance(req.auth!.effectiveUserId, input.instance);
    return sendSuccess(res, await evolution.request(
      `/instance/logout/${encodeURIComponent(instance)}`,
      { method: 'DELETE' },
    ));
  });

  return router;
}
