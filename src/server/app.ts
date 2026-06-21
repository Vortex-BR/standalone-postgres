import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { AppError } from './utils/app-error';
import { sendError, sendSuccess } from './utils/response';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'user';
}

export interface AuthServiceContract {
  login(
    email: string,
    password: string,
    metadata: { ipAddress?: string; userAgent?: string },
  ): Promise<{ token: string; expiresAt: Date; user: PublicUser }>;
  authenticate(token: string): Promise<PublicUser | null>;
  logout(token: string): Promise<void>;
}

export interface AppDependencies {
  authService: AuthServiceContract;
  databaseHealth: () => Promise<boolean>;
  version: string;
  appUrl?: string;
  isProduction?: boolean;
  registerApiRoutes?: (app: express.Express) => void;
}

const loginSchema = z.object({
  email: z.email().transform((value) => value.trim().toLowerCase()),
  password: z.string().min(8).max(200),
});

function sessionCookie(isProduction = false) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: isProduction,
    path: '/',
  };
}

export function createApp(dependencies: AppDependencies): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({
    origin: dependencies.appUrl || true,
    credentials: true,
  }));
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: false }));
  app.use(cookieParser());

  if (dependencies.appUrl) {
    const expectedOrigin = new URL(dependencies.appUrl).origin;
    app.use((req, res, next) => {
      if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
      if (req.path.startsWith('/api/v1/dispatch')) return next();
      const origin = req.get('origin');
      if (!origin || origin === expectedOrigin) return next();
      return sendError(res, 403, 'Origem não autorizada.', 'INVALID_ORIGIN');
    });
  }

  app.get('/health', async (_req, res) => {
    const connected = await dependencies.databaseHealth().catch(() => false);
    res.status(connected ? 200 : 503).json({
      ok: connected,
      uptime: Math.floor(process.uptime()),
      version: dependencies.version,
      database: connected ? 'connected' : 'disconnected',
    });
  });

  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  });

  app.post('/api/v1/auth/login', loginLimiter, async (req, res, next) => {
    try {
      const input = loginSchema.parse(req.body);
      const session = await dependencies.authService.login(input.email, input.password, {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.cookie('sid', session.token, {
        ...sessionCookie(dependencies.isProduction),
        expires: session.expiresAt,
      });
      return sendSuccess(res, { user: session.user });
    } catch (error) {
      return next(error);
    }
  });

  app.post('/api/v1/auth/logout', async (req, res, next) => {
    try {
      const token = req.cookies.sid;
      if (token) await dependencies.authService.logout(token);
      res.clearCookie('sid', sessionCookie(dependencies.isProduction));
      return sendSuccess(res, { loggedOut: true });
    } catch (error) {
      return next(error);
    }
  });

  app.get('/api/v1/auth/me', async (req, res, next) => {
    try {
      const token = req.cookies.sid;
      const user = token ? await dependencies.authService.authenticate(token) : null;
      if (!user) return sendError(res, 401, 'Sessão inválida ou expirada.', 'UNAUTHENTICATED');
      return sendSuccess(res, { user });
    } catch (error) {
      return next(error);
    }
  });

  dependencies.registerApiRoutes?.(app);

  app.use((_req, res) => sendError(res, 404, 'Rota não encontrada.', 'NOT_FOUND'));
  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof z.ZodError) {
      return sendError(res, 400, 'Payload inválido.', 'VALIDATION_ERROR', {
        issues: error.issues,
      });
    }

    if (error instanceof AppError) {
      return sendError(res, error.status, error.message, error.code, error.details);
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') {
        return sendError(res, 409, 'Registro duplicado.', 'DUPLICATE_RESOURCE');
      }
      if (error.code === 'P2025') {
        return sendError(res, 404, 'Registro não encontrado.', 'RESOURCE_NOT_FOUND');
      }
    }

    const status = 500;
    const message = status >= 500
      ? 'Erro interno do servidor.'
      : String((error as { message?: string }).message || 'Falha na requisição.');
    return sendError(res, status, message, status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR');
  });

  return app;
}
