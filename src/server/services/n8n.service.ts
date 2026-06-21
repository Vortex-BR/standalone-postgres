import type { PrismaClient } from '@prisma/client';
import { AppError } from '../utils/app-error';
import { EncryptionService } from './encryption.service';

export function resolveWebhookUrl(
  baseUrl: string | null | undefined,
  webhookPath: string | null | undefined,
  resolvedUrl: string | null | undefined,
): string {
  if (resolvedUrl) return resolvedUrl;
  if (!baseUrl || !webhookPath) {
    throw new AppError('Webhook n8n não configurado.', 409, 'N8N_NOT_CONFIGURED');
  }
  return `${baseUrl.replace(/\/+$/, '')}/${webhookPath.replace(/^\/+/, '')}`;
}

export class N8nService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly encryption: EncryptionService,
  ) {}

  async validate(userId: string) {
    const [settings, config] = await Promise.all([
      this.prisma.globalSettings.findFirst(),
      this.prisma.userConfig.findUnique({ where: { userId } }),
    ]);
    const url = resolveWebhookUrl(
      settings?.n8nWebhookBaseUrl,
      config?.webhookPath,
      config?.resolvedWebhookUrl,
    );
    if (!config?.evolutionInstance) {
      throw new AppError('Instância Evolution não configurada.', 409, 'EVOLUTION_INSTANCE_REQUIRED');
    }
    return { url, config, settings };
  }

  async trigger(campaignId: string, userId: string, action: 'start' | 'resume') {
    const { url, settings } = await this.validate(userId);
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (settings?.n8nApiKeyEncrypted) {
      headers.authorization = `Bearer ${this.encryption.decrypt(settings.n8nApiKeyEncrypted)}`;
    }
    let response: globalThis.Response;
    let body = '';
    try {
      response = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({ campaignId, action }),
        signal: AbortSignal.timeout(15_000),
      });
      body = await response.text();
    } catch (error) {
      await this.logFailure(campaignId, url, 0, String(error));
      throw new AppError(
        'Não foi possível alcançar o webhook n8n. Verifique se o workflow está ativo.',
        502,
        'N8N_WEBHOOK_UNREACHABLE',
        { url },
      );
    }
    if (!response.ok) {
      await this.logFailure(campaignId, url, response.status, body);
      throw new AppError(
        'O webhook n8n rejeitou a campanha. Verifique se o workflow está ativo.',
        502,
        'N8N_WEBHOOK_FAILED',
        { url, status: response.status, body: body.slice(0, 1000) },
      );
    }
    await this.prisma.campaignLog.create({
      data: {
        campaignId,
        eventType: 'webhook_triggered',
        status: String(response.status),
        message: 'Webhook n8n acionado.',
        rawPayload: { url, action },
      },
    });
    return { url, status: response.status };
  }

  private async logFailure(campaignId: string, url: string, status: number, body: string) {
    await this.prisma.campaignLog.create({
      data: {
        campaignId,
        eventType: 'error',
        status: String(status),
        message: 'Falha ao acionar webhook n8n.',
        rawPayload: { url, status, body: body.slice(0, 1000) },
      },
    });
  }
}
