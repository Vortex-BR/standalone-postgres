import { describe, expect, it } from 'vitest';
import { normalizeImportRows, parseContactFile } from './contact-import.service';

describe('normalizeImportRows', () => {
  it('maps common Portuguese column names and marks duplicate phones', () => {
    const rows = normalizeImportRows([
      { Nome: 'Ana', Celular: '(11) 98765-4321', Cidade: 'São Paulo' },
      { name: 'Outra Ana', whatsapp: '11987654321' },
      { cliente: 'Sem telefone' },
    ], new Set());

    expect(rows[0]).toMatchObject({
      status: 'valid',
      name: 'Ana',
      normalizedPhone: '5511987654321',
      customFields: { Cidade: 'São Paulo' },
    });
    expect(rows[1].status).toBe('duplicate');
    expect(rows[2].status).toBe('invalid');
  });

  it('parses CSV files with headers', async () => {
    await expect(parseContactFile(
      Buffer.from('Nome,Telefone\nAna,11987654321', 'utf8'),
      'contatos.csv',
    )).resolves.toEqual([{ Nome: 'Ana', Telefone: '11987654321' }]);
  });
});
