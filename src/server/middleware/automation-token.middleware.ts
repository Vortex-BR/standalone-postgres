import { timingSafeEqual } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import type { NextFunction, Request, Response } from 'express';
import { EncryptionService } from '../services/encryption.service';
import { sendError } from '../utils/response';

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function requireAutomationToken(
  prisma: PrismaClient,
  encryption: EncryptionService,
) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const bearer = req.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
    const supplied = bearer || (typeof req.query.token === 'string' ? req.query.token : undefined);
    const settings = await prisma.globalSettings.findFirst({
      select: { automationTokenEncrypted: true },
    });
    if (!supplied || !settings?.automationTokenEncrypted) {
      return sendError(res, 401, 'Token de automação ausente ou não configurado.', 'AUTOMATION_UNAUTHENTICATED');
    }
    const expected = encryption.decrypt(settings.automationTokenEncrypted);
    if (!safeEqual(supplied, expected)) {
      return sendError(res, 401, 'Token de automação inválido.', 'AUTOMATION_UNAUTHENTICATED');
    }
    return next();
  };
}
