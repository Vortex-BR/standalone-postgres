import { createHash, randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { MediaKind, PrismaClient } from '@prisma/client';
import { fileTypeFromBuffer } from 'file-type';
import { AppError } from '../utils/app-error';
import { CampaignService } from './campaign.service';
import { MediaSigningService } from './media-signing.service';

const MIME_KINDS: Record<string, MediaKind> = {
  'image/jpeg': 'image',
  'image/png': 'image',
  'image/webp': 'image',
  'image/gif': 'image',
  'audio/mpeg': 'audio',
  'audio/ogg': 'audio',
  'audio/wav': 'audio',
  'audio/mp4': 'audio',
  'video/mp4': 'video',
  'video/webm': 'video',
  'application/pdf': 'document',
};

export function mediaKindForMime(mime: string): MediaKind {
  const kind = MIME_KINDS[mime];
  if (!kind) throw new AppError('Tipo de arquivo não permitido.', 415, 'UNSUPPORTED_MEDIA_TYPE');
  return kind;
}

export class MediaService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly campaigns: CampaignService,
    private readonly signer: MediaSigningService,
    private readonly options: {
      uploadDir: string;
      appUrl?: string;
      signedUrlTtlSeconds: number;
    },
  ) {}

  async save(input: {
    userId: string;
    campaignId: string;
    originalName: string;
    buffer: Buffer;
    context?: string;
  }) {
    await this.campaigns.requireOwned(input.campaignId, input.userId);
    if (/\.(exe|bat|cmd|com|msi|ps1|sh|php|js|html?)$/i.test(input.originalName)) {
      throw new AppError('Arquivos executáveis ou scripts não são permitidos.', 415, 'DANGEROUS_FILE');
    }
    const detected = await fileTypeFromBuffer(input.buffer);
    if (!detected) throw new AppError('Não foi possível identificar o arquivo.', 415, 'UNKNOWN_MEDIA_TYPE');
    const kind = mediaKindForMime(detected.mime);
    const fileName = `${randomUUID()}.${detected.ext}`;
    const resolvedUploadDir = path.resolve(this.options.uploadDir);
    const storagePath = path.resolve(resolvedUploadDir, fileName);
    if (!storagePath.startsWith(`${resolvedUploadDir}${path.sep}`)) {
      throw new AppError('Caminho de upload inválido.', 400, 'INVALID_STORAGE_PATH');
    }
    await mkdir(resolvedUploadDir, { recursive: true });
    await writeFile(storagePath, input.buffer, { flag: 'wx' });
    const checksum = createHash('sha256').update(input.buffer).digest('hex');

    try {
      return await this.prisma.mediaAsset.create({
        data: {
          userId: input.userId,
          campaignId: input.campaignId,
          originalName: path.basename(input.originalName),
          fileName,
          mimeType: detected.mime,
          fileSize: input.buffer.length,
          storagePath,
          kind,
          context: input.context,
          checksum,
        },
      });
    } catch (error) {
      await unlink(storagePath).catch(() => undefined);
      throw error;
    }
  }

  signedUrl(fileName: string): string {
    const expires = Math.floor(Date.now() / 1000) + this.options.signedUrlTtlSeconds;
    const signed = this.signer.sign(fileName, expires);
    const relative = `/api/v1/media/download/${encodeURIComponent(fileName)}?expires=${expires}&signature=${encodeURIComponent(signed.signature)}`;
    return this.options.appUrl ? new URL(relative, this.options.appUrl).toString() : relative;
  }

  async remove(mediaId: string, userId: string): Promise<void> {
    const media = await this.prisma.mediaAsset.findFirst({ where: { id: mediaId, userId } });
    if (!media) throw new AppError('Mídia não encontrada.', 404, 'MEDIA_NOT_FOUND');
    await this.prisma.mediaAsset.delete({ where: { id: media.id } });
    await unlink(media.storagePath).catch(() => undefined);
  }
}
