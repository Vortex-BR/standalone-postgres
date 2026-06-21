import { z } from 'zod';

const booleanFromString = z.preprocess(
  (value) => value === true || value === 'true',
  z.boolean(),
);

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  APP_URL: z.url().optional(),
  DATABASE_URL: z.string().min(1),
  SESSION_SECRET: z.string().min(32),
  ENCRYPTION_KEY: z.string().refine((value) => {
    try {
      return Buffer.from(value, 'base64').length === 32;
    } catch {
      return false;
    }
  }, 'ENCRYPTION_KEY must be a base64 encoded 32 byte value'),
  ADMIN_NAME: z.string().default('Admin'),
  ADMIN_EMAIL: z.email().default('admin@example.com'),
  ADMIN_PASSWORD: z.string().min(8).optional(),
  EVOLUTION_BASE_URL: z.url().optional(),
  EVOLUTION_API_KEY: z.string().optional(),
  EVOLUTION_DEFAULT_INSTANCE: z.string().optional(),
  N8N_WEBHOOK_BASE: z.url().optional(),
  N8N_API_KEY: z.string().optional(),
  AUTOMATION_TOKEN: z.string().min(16).optional(),
  UPLOAD_DIR: z.string().default('./storage/uploads'),
  MAX_UPLOAD_MB: z.coerce.number().int().positive().default(25),
  DISPATCH_MAX_ATTEMPTS: z.coerce.number().int().positive().default(3),
  DISPATCH_PROCESSING_TIMEOUT_MINUTES: z.coerce.number().int().positive().default(15),
  DEFAULT_MIN_SEC: z.coerce.number().int().nonnegative().default(75),
  DEFAULT_MAX_SEC: z.coerce.number().int().positive().default(120),
  SESSION_DAYS: z.coerce.number().int().positive().default(30),
  MEDIA_URL_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  DISABLE_HMR: booleanFromString.default(false),
});

export type AppEnv = z.infer<typeof schema>;

export function parseEnv(input: Record<string, unknown>): AppEnv {
  const result = schema.parse(input);
  if (result.DEFAULT_MAX_SEC < result.DEFAULT_MIN_SEC) {
    throw new Error('DEFAULT_MAX_SEC must be greater than or equal to DEFAULT_MIN_SEC');
  }
  return result;
}

let cachedEnv: AppEnv | undefined;

export function getEnv(): AppEnv {
  cachedEnv ??= parseEnv(process.env);
  return cachedEnv;
}
