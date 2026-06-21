import type { PrismaClient } from '@prisma/client';
import type { NextFunction, Request, Response } from 'express';
import type { AuthServiceContract } from '../app';
import { sendError } from '../utils/response';

export function requireAuth(authService: AuthServiceContract) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const token = req.cookies.sid;
    const actor = token ? await authService.authenticate(token) : null;
    if (!actor) {
      return sendError(res, 401, 'Sessão inválida ou expirada.', 'UNAUTHENTICATED');
    }
    req.auth = { actor, effectiveUserId: actor.id };
    return next();
  };
}

export function resolveUserScope(prisma: PrismaClient) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!req.auth) return sendError(res, 401, 'Autenticação necessária.', 'UNAUTHENTICATED');
    const requestedId = req.get('X-Act-As-User-Id');
    if (!requestedId || requestedId === req.auth.actor.id) return next();
    if (req.auth.actor.role !== 'admin') {
      return sendError(res, 403, 'Escopo administrativo não autorizado.', 'FORBIDDEN_SCOPE');
    }
    const target = await prisma.user.findFirst({
      where: { id: requestedId, isActive: true },
      select: { id: true },
    });
    if (!target) return sendError(res, 404, 'Usuário de escopo não encontrado.', 'SCOPE_USER_NOT_FOUND');
    req.auth.effectiveUserId = target.id;
    return next();
  };
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (req.auth?.actor.role !== 'admin') {
    return sendError(res, 403, 'Acesso restrito a administradores.', 'ADMIN_REQUIRED');
  }
  return next();
}
