import { describe, expect, it } from 'vitest';
import {
  filterRecords,
  normalizeCrmRecord,
  normalizeErpRecord,
} from '../src/services/ClientMergeService.js';
import { deduplicate } from '../src/services/DeduplicationService.js';
import type { NormalizedRecord } from '../src/types/index.js';

function crm(partial: Partial<NormalizedRecord> & { id: string }): NormalizedRecord {
  return {
    source: 'crm',
    name: partial.name ?? partial.id,
    phones: partial.phones ?? [],
    emails: partial.emails ?? [],
    amount: partial.amount ?? 0,
    updatedAt: partial.updatedAt ?? null,
    rawStatus: partial.rawStatus,
    id: `crm:${partial.id}`,
  };
}

function erp(partial: Partial<NormalizedRecord> & { id: string }): NormalizedRecord {
  return {
    source: 'erp',
    name: partial.name ?? partial.id,
    phones: partial.phones ?? [],
    emails: partial.emails ?? [],
    amount: partial.amount ?? 0,
    updatedAt: partial.updatedAt ?? null,
    id: `erp:${partial.id}`,
  };
}

describe('filtering', () => {
  it('drops records without valid contacts', () => {
    const { kept, dropped } = filterRecords([
      crm({ id: '1', phones: [], emails: [] }),
      crm({ id: '2', phones: ['+79991111111'], emails: [] }),
    ]);
    expect(dropped).toBe(1);
    expect(kept).toHaveLength(1);
  });

  it('drops spam even with valid phone', () => {
    const record = normalizeCrmRecord({
      id: 'S1',
      name: 'Spam',
      phone: '+79995550077',
      email: 'promo@spam.ru',
      amount: 500,
      updated_at: '2026-10-05T10:00:00Z',
      status: ' Spam ',
    });
    const { kept, dropped } = filterRecords([record]);
    expect(dropped).toBe(1);
    expect(kept).toHaveLength(0);
  });
});

describe('deduplication', () => {
  it('merges by phone', () => {
    const result = deduplicate([
      crm({ id: 'A', phones: ['+79991111111'], emails: ['a@mail.ru'], amount: 100 }),
      erp({ id: 'B', phones: ['+79991111111'], emails: ['b@mail.ru'], amount: 50 }),
    ]);
    expect(result.clients).toHaveLength(1);
    expect(result.clients[0]!.amount).toBe(150);
    expect(result.clients[0]!.sources).toEqual(['crm', 'erp']);
  });

  it('merges by email', () => {
    const result = deduplicate([
      crm({ id: 'A', phones: ['+79991111111'], emails: ['same@mail.ru'] }),
      erp({ id: 'B', phones: ['+79992222222'], emails: ['same@mail.ru'] }),
    ]);
    expect(result.clients).toHaveLength(1);
    expect(result.clients[0]!.phones).toEqual(['+79991111111', '+79992222222']);
  });

  it('transitive merge A→B→C', () => {
    const result = deduplicate([
      crm({ id: 'A', phones: ['+79991111111'], emails: ['a@mail.ru'] }),
      crm({ id: 'B', phones: ['+79991111111'], emails: ['b@mail.ru'] }),
      crm({ id: 'C', phones: ['+79992222222'], emails: ['b@mail.ru'] }),
    ]);
    expect(result.clients).toHaveLength(1);
    expect(result.stats.duplicates_merged).toBe(2);
  });

  it('merges CRM and ERP', () => {
    const a = normalizeCrmRecord({
      id: 'L1',
      name: 'Ivan',
      phone: '8 999 123 45 67',
      email: 'ivan@x.ru',
      amount: 1000,
      updated_at: '2026-10-01T10:00:00Z',
      status: 'active',
    });
    const b = normalizeErpRecord({
      code: 'C1',
      full_name: 'Petrov',
      contacts: { phones: ['+7 (999) 123-45-67'], emails: ['ivan@x.ru'] },
      balance: 500,
      changed: '2026-10-02T10:00:00Z',
    });
    const result = deduplicate([a, b]);
    expect(result.clients).toHaveLength(1);
    expect(result.clients[0]!.name).toBe('Petrov');
    expect(result.clients[0]!.amount).toBe(1500);
  });

  it('detects shared phone and excludes it from result', () => {
    const result = deduplicate([
      crm({ id: 'A', phones: ['+74951234567'], emails: ['a@corp.ru'], amount: 1 }),
      crm({ id: 'B', phones: ['+74951234567'], emails: ['b@corp.ru'], amount: 2 }),
      erp({ id: 'C', phones: ['+74951234567'], emails: ['c@corp.ru'], amount: 3 }),
    ]);
    expect(result.sharedContacts).toContain('+74951234567');
    expect(result.clients).toHaveLength(3);
    for (const client of result.clients) {
      expect(client.phones).not.toContain('+74951234567');
    }
  });

  it('detects shared email and excludes it from result', () => {
    const result = deduplicate([
      crm({ id: 'A', phones: ['+79201110001'], emails: ['info@bestcompany.ru'] }),
      crm({ id: 'B', phones: ['+79201110002'], emails: ['info@bestcompany.ru'] }),
      erp({ id: 'C', phones: ['+79201110003'], emails: ['info@bestcompany.ru'] }),
    ]);
    expect(result.sharedContacts).toContain('info@bestcompany.ru');
    expect(result.clients).toHaveLength(3);
    for (const client of result.clients) {
      expect(client.emails).not.toContain('info@bestcompany.ru');
    }
  });

  it('sums amount and balance', () => {
    const result = deduplicate([
      crm({ id: 'A', phones: ['+79991111111'], amount: 1000 }),
      erp({ id: 'B', phones: ['+79991111111'], amount: 500 }),
    ]);
    expect(result.clients[0]!.amount).toBe(1500);
  });

  it('picks newest name', () => {
    const result = deduplicate([
      crm({
        id: 'A',
        name: 'Old',
        phones: ['+79991111111'],
        updatedAt: Date.parse('2026-10-01T10:00:00Z'),
      }),
      crm({
        id: 'B',
        name: 'Fresh',
        emails: ['x@y.ru'],
        phones: ['+79991111111'],
        updatedAt: Date.parse('2026-10-07T10:00:00Z'),
      }),
    ]);
    expect(result.clients[0]!.name).toBe('Fresh');
  });

  it('computes duplicates_merged correctly', () => {
    const result = deduplicate([
      crm({ id: 'A', phones: ['+79991111111'] }),
      crm({ id: 'B', phones: ['+79991111111'] }),
      crm({ id: 'C', phones: ['+79993333333'] }),
    ]);
    expect(result.stats.unique_clients).toBe(2);
    expect(result.stats.duplicates_merged).toBe(1);
  });

  it('repeated run does not accumulate duplicates', () => {
    const records = [
      crm({ id: 'A', phones: ['+79991111111'], emails: ['a@mail.ru'] }),
      erp({ id: 'B', phones: ['+79991111111'], emails: ['b@mail.ru'] }),
    ];
    const first = deduplicate(records);
    const second = deduplicate(records);
    expect(second.clients).toHaveLength(first.clients.length);
    expect(second.stats.unique_clients).toBe(first.stats.unique_clients);
    expect(second.stats.duplicates_merged).toBe(first.stats.duplicates_merged);
  });
});
