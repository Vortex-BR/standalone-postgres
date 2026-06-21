import bcrypt from 'bcryptjs';
import { Router } from 'express';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { requireAdmin } from '../middleware/auth.middleware';
import { AppError } from '../utils/app-error';
import { sendSuccess } from '../utils/response';

const userInput = z.object({
  name: z.string().trim().min(1).max(160),
  email: z.email().transform((value) => value.toLowerCase()),
  password: z.string().min(8).max(200).optional(),
  role: z.enum(['admin', 'user']).default('user'),
  isActive: z.boolean().default(true),
});

export function adminRoutes(prisma: PrismaClient): Router {
  const router = Router();
  router.use(requireAdmin);

  router.get('/admin/users', async (_req, res) => {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
    return sendSuccess(res, users);
  });

  router.post('/admin/users', async (req, res) => {
    const input = userInput.extend({ password: z.string().min(8).max(200) }).parse(req.body);
    const user = await prisma.user.create({
      data: {
        name: input.name,
        email: input.email,
        role: input.role,
        isActive: input.isActive,
        passwordHash: await bcrypt.hash(input.password, 12),
      },
      select: { id: true, name: true, email: true, role: true, isActive: true },
    });
    return sendSuccess(res, user, 201);
  });

  router.put('/admin/users/:id', async (req, res) => {
    const input = userInput.partial().parse(req.body);
    const data = {
      ...input,
      password: undefined,
      passwordHash: input.password ? await bcrypt.hash(input.password, 12) : undefined,
    };
    const user = await prisma.user.update({
      where: { id: req.params.id },
      data,
      select: { id: true, name: true, email: true, role: true, isActive: true },
    });
    if (input.isActive === false) {
      await prisma.session.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return sendSuccess(res, user);
  });

  router.delete('/admin/users/:id', async (req, res) => {
    if (req.params.id === req.auth!.actor.id) {
      throw new AppError('O administrador não pode desativar a própria conta.', 409, 'CANNOT_DISABLE_SELF');
    }
    await prisma.$transaction([
      prisma.user.update({ where: { id: req.params.id }, data: { isActive: false } }),
      prisma.session.updateMany({
        where: { userId: req.params.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    return sendSuccess(res, { deactivated: true });
  });

  return router;
}
