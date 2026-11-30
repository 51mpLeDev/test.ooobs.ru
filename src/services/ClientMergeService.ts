import type { CrmRecord, ErpRecord, NormalizedRecord } from '../types/index.js';
import { parseAmount, parseDateMs } from '../utils/http.js';
import { normalizeEmail, normalizePhone, uniqueSorted } from './NormalizationService.js';

export function isSpamStatus(status: unknown): boolean {
  if (status === null || status === undefined) return false;
  return String(status).trim().toLowerCase() === 'spam';
}

export function normalizeCrmRecord(record: CrmRecord): NormalizedRecord {
  const phones = uniqueSorted(
    [normalizePhone(record.phone)].filter((v): v is string => Boolean(v)),
  );
  const emails = uniqueSorted(
    [normalizeEmail(record.email)].filter((v): v is string => Boolean(v)),
  );

  return {
    id: `crm:${record.id}`,
    source: 'crm',
    name: record.name ?? '',
    phones,
    emails,
    amount: parseAmount(record.amount),
    updatedAt: parseDateMs(record.updated_at),
    rawStatus: record.status ?? undefined,
  };
}

export function normalizeErpRecord(record: ErpRecord): NormalizedRecord {
  const phones = uniqueSorted(
    (record.contacts?.phones ?? [])
      .map((p) => normalizePhone(p))
      .filter((v): v is string => Boolean(v)),
  );
  const emails = uniqueSorted(
    (record.contacts?.emails ?? [])
      .map((e) => normalizeEmail(e))
      .filter((v): v is string => Boolean(v)),
  );

  return {
    id: `erp:${record.code}`,
    source: 'erp',
    name: record.full_name ?? '',
    phones,
    emails,
    amount: parseAmount(record.balance),
    updatedAt: parseDateMs(record.changed),
  };
}

export function filterRecords(records: NormalizedRecord[]): {
  kept: NormalizedRecord[];
  dropped: number;
} {
  let dropped = 0;
  const kept: NormalizedRecord[] = [];

  for (const record of records) {
    if (record.source === 'crm' && isSpamStatus(record.rawStatus)) {
      dropped += 1;
      continue;
    }
    if (record.phones.length === 0 && record.emails.length === 0) {
      dropped += 1;
      continue;
    }
    kept.push(record);
  }

  return { kept, dropped };
}

export class ClientMergeService {
  prepare(crm: CrmRecord[], erp: ErpRecord[]): {
    kept: NormalizedRecord[];
    records_dropped: number;
  } {
    const normalized = [
      ...crm.map(normalizeCrmRecord),
      ...erp.map(normalizeErpRecord),
    ];
    const { kept, dropped } = filterRecords(normalized);
    return { kept, records_dropped: dropped };
  }
}
