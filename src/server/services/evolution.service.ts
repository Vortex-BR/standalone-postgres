import type { PrismaClient } from '@prisma/client';
import { AppError } from '../utils/app-error';
import { EncryptionService } from './encryption.service';

export class EvolutionService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly encryption: EncryptionService,
  ) {}

  async request(path: string, init?: RequestInit) {
    const settings = await this.prisma.globalSettings.findFirst();
    if (!settings?.evolutionBaseUrl || !settings.evolutionApiKeyEncrypted) {
      throw new AppError('Evolution API não configurada.', 409, 'EVOLUTION_NOT_CONFIGURED');
    }
    const response = await fetch(
      `${settings.evolutionBaseUrl.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`,
      {
        ...init,
        headers: {
          apikey: this.encryption.decrypt(settings.evolutionApiKeyEncrypted),
          'content-type': 'application/json',
          ...init?.headers,
        },
        signal: AbortSignal.timeout(15_000),
      },
    ).catch((error) => {
      throw new AppError(
        `Falha de conexão com a Evolution API: ${String(error)}`,
        502,
        'EVOLUTION_UNREACHABLE',
      );
    });
    const text = await response.text();
    const data = text ? JSON.parse(text) : null;
    if (!response.ok) {
      throw new AppError(
        data?.message || 'Evolution API retornou erro.',
        502,
        'EVOLUTION_REQUEST_FAILED',
        { status: response.status },
      );
    }
    return data;
  }
}
