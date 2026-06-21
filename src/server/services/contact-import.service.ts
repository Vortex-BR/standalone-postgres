import type {
  ImportRowStatus,
  Prisma,
  PrismaClient,
} from '@prisma/client';
import { parse as parseCsv } from 'csv-parse/sync';
import { readSheet } from 'read-excel-file/node';
import { AppError } from '../utils/app-error';
import { normalizeBrazilianPhone } from '../utils/phone';
import { CampaignService } from './campaign.service';

type RawRow = Record<string, unknown>;

interface NormalizedImportRow {
  rowNumber: number;
  status: ImportRowStatus;
  name: string | null;
  phone: string | null;
  normalizedPhone: string | null;
  email: string | null;
  tags: string[];
  customFields: Record<string, unknown>;
  errorMessage: string | null;
  rawPayload: RawRow;
}

function normalizedKey(key: string): string {
  return key.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

function pick(row: RawRow, aliases: string[]): unknown {
  const match = Object.entries(row).find(([key]) => aliases.includes(normalizedKey(key)));
  return match?.[1];
}

export function normalizeImportRows(
  rawRows: RawRow[],
  existingPhones: Set<string>,
): NormalizedImportRow[] {
  const seen = new Set(existingPhones);
  const knownKeys = new Set([
    'nome', 'name', 'cliente',
    'telefone', 'phone', 'whatsapp', 'celular', 'numero',
    'email', 'tags',
  ]);

  return rawRows.map((rawPayload, index) => {
    const name = String(pick(rawPayload, ['nome', 'name', 'cliente']) || '').trim();
    const phone = String(
      pick(rawPayload, ['telefone', 'phone', 'whatsapp', 'celular', 'numero']) || '',
    ).trim();
    const normalized = normalizeBrazilianPhone(phone);
    const duplicate = normalized.valid && seen.has(normalized.normalized);
    if (normalized.valid) seen.add(normalized.normalized);
    const status: ImportRowStatus = !name || !normalized.valid
      ? 'invalid'
      : duplicate
        ? 'duplicate'
        : 'valid';
    const tagsValue = pick(rawPayload, ['tags']);
    const tags = Array.isArray(tagsValue)
      ? tagsValue.map(String)
      : String(tagsValue || '').split(/[,;|]/).map((tag) => tag.trim()).filter(Boolean);
    const customFields = Object.fromEntries(
      Object.entries(rawPayload).filter(([key]) => !knownKeys.has(normalizedKey(key))),
    );

    return {
      rowNumber: index + 1,
      status,
      name: name || null,
      phone: phone || null,
      normalizedPhone: normalized.valid ? normalized.normalized : null,
      email: String(pick(rawPayload, ['email']) || '').trim() || null,
      tags,
      customFields,
      errorMessage: !name
        ? 'Nome ausente.'
        : !normalized.valid
          ? 'Telefone inválido.'
          : duplicate
            ? 'Telefone duplicado.'
            : null,
      rawPayload,
    };
  });
}

export async function parseContactFile(buffer: Buffer, fileName: string): Promise<RawRow[]> {
  let rows: RawRow[];
  if (/\.csv$/i.test(fileName)) {
    rows = parseCsv(buffer, {
      columns: true,
      bom: true,
      skip_empty_lines: true,
      trim: true,
    }) as RawRow[];
  } else if (/\.xlsx$/i.test(fileName)) {
    const matrix = await readSheet(buffer);
    const [headerRow, ...dataRows] = matrix;
    if (!headerRow) {
      throw new AppError('O arquivo não possui uma tabela legível.', 400, 'EMPTY_IMPORT_FILE');
    }
    const headers = headerRow.map((value, index) => String(value || `coluna_${index + 1}`));
    rows = dataRows.map((values) => Object.fromEntries(
      headers.map((header, index) => [header, values[index] ?? '']),
    ));
  } else {
    throw new AppError('Formato de importação não suportado.', 415, 'UNSUPPORTED_IMPORT_FILE');
  }
  if (rows.length === 0) throw new AppError('Nenhum contato encontrado no arquivo.', 400, 'EMPTY_IMPORT_FILE');
  if (rows.length > 50_000) throw new AppError('O arquivo excede 50.000 linhas.', 413, 'IMPORT_TOO_LARGE');
  return rows;
}

export class ContactImportService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly campaigns: CampaignService,
  ) {}

  async preview(input: {
    userId: string;
    campaignId: string;
    sourceFileName?: string;
    rows: RawRow[];
  }) {
    await this.campaigns.requireOwned(input.campaignId, input.userId);
    const existing = await this.prisma.campaignContact.findMany({
      where: { campaignId: input.campaignId },
      select: { normalizedPhone: true },
    });
    const normalized = normalizeImportRows(
      input.rows,
      new Set(existing.map((contact) => contact.normalizedPhone)),
    );
    const counts = normalized.reduce(
      (result, row) => ({ ...result, [row.status]: result[row.status] + 1 }),
      { valid: 0, invalid: 0, duplicate: 0 },
    );
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const batch = await this.prisma.contactImportBatch.create({
      data: {
        userId: input.userId,
        campaignId: input.campaignId,
        sourceFileName: input.sourceFileName,
        validCount: counts.valid,
        invalidCount: counts.invalid,
        duplicateCount: counts.duplicate,
        expiresAt,
        rows: {
          create: normalized.map((row) => ({
            ...row,
            tags: row.tags as Prisma.InputJsonValue,
            customFields: row.customFields as Prisma.InputJsonValue,
            rawPayload: row.rawPayload as Prisma.InputJsonValue,
          })),
        },
      },
      include: { rows: { take: 500, orderBy: { rowNumber: 'asc' } } },
    });
    return batch;
  }

  async confirm(input: {
    userId: string;
    campaignId: string;
    batchId: string;
    duplicateStrategy: 'skip' | 'update';
    actorUserId: string;
  }) {
    const batch = await this.prisma.contactImportBatch.findFirst({
      where: {
        id: input.batchId,
        userId: input.userId,
        campaignId: input.campaignId,
        status: 'preview',
      },
      include: { rows: { orderBy: { rowNumber: 'asc' } } },
    });
    if (!batch) throw new AppError('Preview de importação não encontrado.', 404, 'IMPORT_NOT_FOUND');
    if (batch.expiresAt.getTime() <= Date.now()) {
      await this.prisma.contactImportBatch.update({
        where: { id: batch.id },
        data: { status: 'expired' },
      });
      throw new AppError('O preview de importação expirou.', 410, 'IMPORT_EXPIRED');
    }

    let imported = 0;
    let updated = 0;
    await this.prisma.$transaction(async (tx) => {
      for (const row of batch.rows) {
        if (row.status === 'invalid') {
          await tx.campaignContact.create({
            data: {
              campaignId: input.campaignId,
              name: row.name || `Linha ${row.rowNumber}`,
              phone: row.phone || '',
              normalizedPhone: `invalid:${batch.id}:${row.rowNumber}`,
              email: row.email,
              source: batch.sourceFileName || 'manual',
              tags: row.tags,
              customFields: row.customFields,
              status: 'invalid',
              lastError: row.errorMessage,
            },
          });
          continue;
        }
        if (!row.name || !row.phone || !row.normalizedPhone) continue;
        const data = {
          campaignId: input.campaignId,
          name: row.name,
          phone: row.phone,
          normalizedPhone: row.normalizedPhone,
          email: row.email,
          source: batch.sourceFileName || 'manual',
          tags: row.tags,
          customFields: row.customFields,
        };
        if (input.duplicateStrategy === 'update') {
          const existing = await tx.campaignContact.findUnique({
            where: {
              campaignId_normalizedPhone: {
                campaignId: input.campaignId,
                normalizedPhone: row.normalizedPhone,
              },
            },
            select: { id: true },
          });
          await tx.campaignContact.upsert({
            where: {
              campaignId_normalizedPhone: {
                campaignId: input.campaignId,
                normalizedPhone: row.normalizedPhone,
              },
            },
            create: data,
            update: {
              name: data.name,
              phone: data.phone,
              email: data.email,
              tags: data.tags,
              customFields: data.customFields,
            },
          });
          existing ? updated++ : imported++;
        } else if (row.status === 'valid') {
          await tx.campaignContact.create({ data });
          imported++;
        }
      }
      await tx.contactImportBatch.update({
        where: { id: batch.id },
        data: { status: 'confirmed', confirmedAt: new Date() },
      });
      await tx.campaignLog.create({
        data: {
          campaignId: input.campaignId,
          actorUserId: input.actorUserId,
          eventType: 'contact_imported',
          message: `${imported} contatos importados e ${updated} atualizados.`,
          rawPayload: { imported, updated, invalid: batch.invalidCount },
        },
      });
    });
    await this.campaigns.reconcileCounters(input.campaignId);
    return { imported, updated, invalid: batch.invalidCount, duplicates: batch.duplicateCount };
  }
}
