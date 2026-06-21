import bcrypt from 'bcryptjs';
import { getEnv } from '../config/env';
import { EncryptionService } from '../services/encryption.service';
import { prisma } from './client';

export async function seed(): Promise<void> {
  const env = getEnv();
  if (!env.ADMIN_PASSWORD && env.NODE_ENV === 'production') {
    throw new Error('ADMIN_PASSWORD is required for the initial production seed');
  }

  if (env.ADMIN_PASSWORD) {
    await prisma.user.upsert({
      where: { email: env.ADMIN_EMAIL.toLowerCase() },
      update: {
        name: env.ADMIN_NAME,
        isActive: true,
      },
      create: {
        name: env.ADMIN_NAME,
        email: env.ADMIN_EMAIL.toLowerCase(),
        passwordHash: await bcrypt.hash(env.ADMIN_PASSWORD, 12),
        role: 'admin',
      },
    });
  }

  const encryption = new EncryptionService(env.ENCRYPTION_KEY);
  const existing = await prisma.globalSettings.findFirst();
  if (!existing) {
    await prisma.globalSettings.create({
      data: {
        evolutionBaseUrl: env.EVOLUTION_BASE_URL,
        evolutionApiKeyEncrypted: env.EVOLUTION_API_KEY
          ? encryption.encrypt(env.EVOLUTION_API_KEY)
          : undefined,
        n8nWebhookBaseUrl: env.N8N_WEBHOOK_BASE,
        n8nApiKeyEncrypted: env.N8N_API_KEY ? encryption.encrypt(env.N8N_API_KEY) : undefined,
        automationTokenEncrypted: env.AUTOMATION_TOKEN
          ? encryption.encrypt(env.AUTOMATION_TOKEN)
          : undefined,
        defaultMinSec: env.DEFAULT_MIN_SEC,
        defaultMaxSec: env.DEFAULT_MAX_SEC,
        defaultMaxAttempts: env.DISPATCH_MAX_ATTEMPTS,
      },
    });
  }
}
