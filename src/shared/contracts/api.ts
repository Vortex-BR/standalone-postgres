import { z } from 'zod';

export const paginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(25),
});

export const campaignInputSchema = z.object({
  name: z.string().trim().min(1).max(160),
  description: z.string().trim().max(2000).nullish(),
  deliveryProfile: z.string().trim().max(100).nullish(),
  minSec: z.coerce.number().int().nonnegative().default(75),
  maxSec: z.coerce.number().int().positive().default(120),
  safeModeEnabled: z.boolean().default(true),
}).refine((value) => value.maxSec >= value.minSec, {
  message: 'maxSec deve ser maior ou igual a minSec',
  path: ['maxSec'],
});

export const contactInputSchema = z.object({
  name: z.string().trim().min(1).max(160),
  phone: z.string().trim().min(8).max(40),
  email: z.email().nullish(),
  source: z.string().max(100).nullish(),
  tags: z.array(z.string().max(80)).default([]),
  customFields: z.record(z.string(), z.unknown()).default({}),
  consentStatus: z.enum(['unknown', 'consented', 'not_consented']).default('unknown'),
  leadTemperature: z.enum(['hot', 'warm', 'cold', 'unknown']).default('unknown'),
  optOut: z.boolean().default(false),
});

export const messageInputSchema = z.object({
  name: z.string().trim().min(1).max(160),
  text: z.string().max(10000).nullish(),
  weight: z.coerce.number().int().positive().max(1000).default(1),
  active: z.boolean().default(true),
  audioMediaId: z.uuid().nullish(),
  imageMediaId: z.uuid().nullish(),
  videoMediaId: z.uuid().nullish(),
  linkId: z.uuid().nullish(),
}).refine((value) => Boolean(
  value.text || value.audioMediaId || value.imageMediaId || value.videoMediaId || value.linkId,
), 'A mensagem deve conter texto, link ou mídia.');

export const linkInputSchema = z.object({
  label: z.string().trim().min(1).max(160),
  url: z.url(),
  shortCode: z.string().trim().min(3).max(80).regex(/^[a-zA-Z0-9_-]+$/).nullish(),
  trackingEnabled: z.boolean().default(false),
});

export const userConfigSchema = z.object({
  workflowId: z.string().trim().max(200).nullish(),
  webhookPath: z.string().trim().max(500).nullish(),
  resolvedWebhookUrl: z.url().nullish(),
  evolutionInstance: z.string().trim().max(200).nullish(),
});

export const globalSettingsSchema = z.object({
  evolutionBaseUrl: z.url().nullish(),
  evolutionApiKey: z.string().min(1).max(1000).optional(),
  n8nWebhookBaseUrl: z.url().nullish(),
  n8nApiKey: z.string().min(1).max(1000).optional(),
  automationToken: z.string().min(16).max(1000).optional(),
  defaultMinSec: z.coerce.number().int().nonnegative(),
  defaultMaxSec: z.coerce.number().int().positive(),
  defaultMaxAttempts: z.coerce.number().int().positive().max(20),
}).refine((value) => value.defaultMaxSec >= value.defaultMinSec, {
  message: 'defaultMaxSec deve ser maior ou igual a defaultMinSec',
  path: ['defaultMaxSec'],
});

export const dispatchNextSchema = z.object({
  campaignId: z.uuid(),
  workerId: z.string().trim().min(1).max(200),
});

export const dispatchResultSchema = z.object({
  campaignId: z.uuid(),
  contactId: z.uuid(),
  messageVariationId: z.uuid().nullish(),
  attemptId: z.uuid(),
  status: z.enum(['sent', 'failed']),
  error: z.string().max(5000).optional(),
  evolutionResponse: z.unknown().optional(),
  n8nResponse: z.unknown().optional(),
});

export const dispatchLogSchema = z.object({
  campaignId: z.uuid(),
  contactId: z.uuid().nullish(),
  eventType: z.enum([
    'webhook_triggered',
    'dispatch_next',
    'dispatch_result',
    'n8n_response',
    'evolution_response',
    'error',
  ]),
  status: z.string().max(100).nullish(),
  message: z.string().min(1).max(5000),
  rawPayload: z.unknown().optional(),
});

export type CampaignInput = z.infer<typeof campaignInputSchema>;
export type ContactInput = z.infer<typeof contactInputSchema>;
