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

describe('spam filtering', () => {
  it('drops spam with valid phone', () => {
    const record = normalizeCrmRecord({
      id: 'S1',
      name: 'Spam',
      phone: '+79995550077',
      email: '',
      amount: 500,
      status: 'spam',
    });
    const { kept, dropped } = filterRecords([record]);
    expect(dropped).toBe(1);
    expect(kept).toHaveLength(0);
  });

  it('drops spam with valid email', () => {
    const record = normalizeCrmRecord({
      id: 'S2',
      name: 'Spam',
      phone: '',
      email: 'win@spam.ru',
      amount: 500,
      status: 'spam',
    });
    const { kept, dropped } = filterRecords([record]);
    expect(dropped).toBe(1);
    expect(kept).toHaveLength(0);
  });

  it('drops spam with phone and email', () => {
    const record = normalizeCrmRecord({
      id: 'S3',
      name: 'Spam',
      phone: '+79995550077',
      email: 'promo@spam.ru',
      amount: 500,
      status: 'spam',
    });
    const { kept, dropped } = filterRecords([record]);
    expect(dropped).toBe(1);
    expect(kept).toHaveLength(0);
  });

  it('handles status case and whitespace', () => {
    for (const status of ['spam', 'Spam', ' SPAM ', 'SpAm']) {
      const record = normalizeCrmRecord({
        id: `S-${status}`,
        name: 'Spam',
        phone: '+79995550077',
        email: 'x@spam.ru',
        amount: 900,
        status,
      });
      const { kept, dropped } = filterRecords([record]);
      expect(dropped).toBe(1);
      expect(kept).toHaveLength(0);
    }
  });

  it('spam does not affect merged amount/phones/emails/sources', () => {
    const spam = normalizeCrmRecord({
      id: 'SP',
      name: 'Bot',
      phone: '+79991111111',
      email: 'real@mail.ru',
      amount: 9999,
      status: 'spam',
    });
    const real = normalizeCrmRecord({
      id: 'R1',
      name: 'Real',
      phone: '+79991111111',
      email: 'real@mail.ru',
      amount: 250,
      status: 'active',
    });
    const { kept, dropped } = filterRecords([spam, real]);
    expect(dropped).toBe(1);
    const result = deduplicate(kept);
    expect(result.clients).toHaveLength(1);
    expect(result.clients[0]!.amount).toBe(250);
    expect(result.clients[0]!.phones).toEqual(['+79991111111']);
    expect(result.clients[0]!.emails).toEqual(['real@mail.ru']);
    expect(result.clients[0]!.sources).toEqual(['crm']);
  });

  it('increments records_dropped for each spam record', () => {
    const records = [
      normalizeCrmRecord({
        id: 'A',
        name: 'A',
        phone: '+79991111111',
        email: 'a@x.ru',
        amount: 10,
        status: 'spam',
      }),
      normalizeCrmRecord({
        id: 'B',
        name: 'B',
        phone: '+79992222222',
        email: 'b@x.ru',
        amount: 10,
        status: ' SPAM ',
      }),
      normalizeCrmRecord({
        id: 'C',
        name: 'C',
        phone: '+79993333333',
        email: 'c@x.ru',
        amount: 300,
        status: 'active',
      }),
    ];
    const { kept, dropped } = filterRecords(records);
    expect(dropped).toBe(2);
    expect(kept).toHaveLength(1);
  });
});

describe('filtering', () => {
  it('drops records without valid contacts', () => {
    const { kept, dropped } = filterRecords([
      crm({ id: '1', phones: [], emails: [] }),
      crm({ id: '2', phones: ['+79991111111'], emails: [], amount: 300 }),
    ]);
    expect(dropped).toBe(1);
    expect(kept).toHaveLength(1);
  });
});

describe('deduplication', () => {
  it('merges by phone', () => {
    const result = deduplicate([
      crm({ id: 'A', phones: ['+79991111111'], emails: ['a@mail.ru'], amount: 200 }),
      erp({ id: 'B', phones: ['+79991111111'], emails: ['b@mail.ru'], amount: 100 }),
    ]);
    expect(result.clients).toHaveLength(1);
    expect(result.clients[0]!.amount).toBe(300);
    expect(result.clients[0]!.sources).toEqual(['crm', 'erp']);
  });

  it('merges by email', () => {
    const result = deduplicate([
      crm({
        id: 'A',
        phones: ['+79991111111'],
        emails: ['same@mail.ru'],
        amount: 200,
      }),
      erp({
        id: 'B',
        phones: ['+79992222222'],
        emails: ['same@mail.ru'],
        amount: 50,
      }),
    ]);
    expect(result.clients).toHaveLength(1);
    expect(result.clients[0]!.phones).toEqual(['+79991111111', '+79992222222']);
  });

  it('transitive merge A→B→C', () => {
    const result = deduplicate([
      crm({ id: 'A', phones: ['+79991111111'], emails: ['a@mail.ru'], amount: 100 }),
      crm({ id: 'B', phones: ['+79991111111'], emails: ['b@mail.ru'], amount: 100 }),
      crm({ id: 'C', phones: ['+79992222222'], emails: ['b@mail.ru'], amount: 100 }),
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
      crm({ id: 'A', phones: ['+74951234567'], emails: ['a@corp.ru'], amount: 200 }),
      crm({ id: 'B', phones: ['+74951234567'], emails: ['b@corp.ru'], amount: 200 }),
      erp({ id: 'C', phones: ['+74951234567'], emails: ['c@corp.ru'], amount: 200 }),
    ]);
    expect(result.sharedContacts).toContain('+74951234567');
    expect(result.clients).toHaveLength(3);
    for (const client of result.clients) {
      expect(client.phones).not.toContain('+74951234567');
    }
  });

  it('detects shared email and excludes it from result', () => {
    const result = deduplicate([
      crm({
        id: 'A',
        phones: ['+79201110001'],
        emails: ['info@bestcompany.ru'],
        amount: 200,
      }),
      crm({
        id: 'B',
        phones: ['+79201110002'],
        emails: ['info@bestcompany.ru'],
        amount: 200,
      }),
      erp({
        id: 'C',
        phones: ['+79201110003'],
        emails: ['info@bestcompany.ru'],
        amount: 200,
      }),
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
        amount: 100,
        updatedAt: Date.parse('2026-10-01T10:00:00Z'),
      }),
      crm({
        id: 'B',
        name: 'Fresh',
        emails: ['x@y.ru'],
        phones: ['+79991111111'],
        amount: 150,
        updatedAt: Date.parse('2026-10-07T10:00:00Z'),
      }),
    ]);
    expect(result.clients[0]!.name).toBe('Fresh');
  });

  it('computes duplicates_merged correctly', () => {
    const result = deduplicate([
      crm({ id: 'A', phones: ['+79991111111'], amount: 100 }),
      crm({ id: 'B', phones: ['+79991111111'], amount: 100 }),
      crm({ id: 'C', phones: ['+79993333333'], amount: 200 }),
    ]);
    // 3 admitted → 2 groups before amount filter → duplicates_merged = 1
    expect(result.stats.duplicates_merged).toBe(1);
    expect(result.stats.unique_clients).toBe(2);
  });

  it('repeated run does not accumulate duplicates', () => {
    const records = [
      crm({ id: 'A', phones: ['+79991111111'], emails: ['a@mail.ru'], amount: 200 }),
      erp({ id: 'B', phones: ['+79991111111'], emails: ['b@mail.ru'], amount: 100 }),
    ];
    const first = deduplicate(records);
    const second = deduplicate(records);
    expect(second.clients).toHaveLength(first.clients.length);
    expect(second.stats.unique_clients).toBe(first.stats.unique_clients);
    expect(second.stats.duplicates_merged).toBe(first.stats.duplicates_merged);
  });
});

describe('amount threshold after merge', () => {
  it('excludes client with amount 199', () => {
    const result = deduplicate([
      crm({ id: 'A', phones: ['+79991111111'], amount: 199 }),
    ]);
    expect(result.clients).toHaveLength(0);
    expect(result.stats.unique_clients).toBe(0);
    expect(result.stats.duplicates_merged).toBe(0);
  });

  it('keeps client with amount 200', () => {
    const result = deduplicate([
      crm({ id: 'A', phones: ['+79991111111'], amount: 200 }),
    ]);
    expect(result.clients).toHaveLength(1);
    expect(result.clients[0]!.amount).toBe(200);
    expect(result.stats.unique_clients).toBe(1);
  });

  it('keeps merged 100 + 150 = 250', () => {
    const result = deduplicate([
      crm({ id: 'A', phones: ['+79991111111'], amount: 100 }),
      erp({ id: 'B', phones: ['+79991111111'], amount: 150 }),
    ]);
    expect(result.clients).toHaveLength(1);
    expect(result.clients[0]!.amount).toBe(250);
  });

  it('excludes merged 100 + 50 = 150', () => {
    const result = deduplicate([
      crm({ id: 'A', phones: ['+79991111111'], amount: 100 }),
      erp({ id: 'B', phones: ['+79991111111'], amount: 50 }),
    ]);
    expect(result.clients).toHaveLength(0);
    expect(result.stats.unique_clients).toBe(0);
    // 2 admitted records → 1 group before filter → duplicates_merged = 1
    expect(result.stats.duplicates_merged).toBe(1);
  });

  it('recalculates stats correctly with mixed amounts', () => {
    const result = deduplicate([
      crm({ id: 'A', phones: ['+79991111111'], amount: 100 }),
      erp({ id: 'B', phones: ['+79991111111'], amount: 50 }), // merged 150 → drop
      crm({ id: 'C', phones: ['+79992222222'], amount: 200 }), // keep
      crm({ id: 'D', phones: ['+79993333333'], amount: 50 }), // drop alone
    ]);
    // groups before filter: 3; admitted: 4 → duplicates_merged = 1
    expect(result.stats.duplicates_merged).toBe(1);
    expect(result.stats.unique_clients).toBe(1);
    expect(result.clients).toHaveLength(1);
    expect(result.clients[0]!.amount).toBe(200);
  });
});
