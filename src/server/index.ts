import 'dotenv/config';
import { createServer as createHttpServer } from 'node:http';
import packageJson from '../../package.json' with { type: 'json' };
import { createApp } from './app';
import { getEnv } from './config/env';
import { PrismaAuthRepository } from './db/auth.repository';
import { prisma } from './db/client';
import { registerRoutes } from './routes';
import { AuthService } from './services/auth.service';

const env = getEnv();
const authService = new AuthService(
  new PrismaAuthRepository(prisma),
  { sessionDays: env.SESSION_DAYS },
);

const vite = env.NODE_ENV === 'development'
  ? await import('vite').then(({ createServer }) => createServer({
      server: { middlewareMode: true, hmr: !env.DISABLE_HMR },
      appType: 'spa',
    }))
  : null;

const app = createApp({
  authService,
  version: packageJson.version,
  appUrl: env.APP_URL,
  isProduction: env.NODE_ENV === 'production',
  databaseHealth: async () => {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  },
  registerApiRoutes: (expressApp) => {
    registerRoutes({ app: expressApp, prisma, authService, env });
    if (vite) expressApp.use(vite.middlewares);
  },
});

const server = createHttpServer(app);
server.listen(env.PORT, '0.0.0.0', () => {
  console.log(`Campaign Hub listening on 0.0.0.0:${env.PORT}`);
});

async function shutdown() {
  server.close();
  await vite?.close();
  await prisma.$disconnect();
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
