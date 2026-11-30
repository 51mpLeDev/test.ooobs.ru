import type { DedupResult, MergedClient, NormalizedRecord, Source } from '../types/index.js';
import { UnionFind } from '../utils/UnionFind.js';
import { uniqueSorted } from './NormalizationService.js';

type ContactKind = 'phone' | 'email';

interface ContactIndex {
  phones: Map<string, Set<string>>;
  emails: Map<string, Set<string>>;
}

function buildContactIndex(records: NormalizedRecord[]): ContactIndex {
  const phones = new Map<string, Set<string>>();
  const emails = new Map<string, Set<string>>();

  for (const record of records) {
    for (const phone of record.phones) {
      const set = phones.get(phone) ?? new Set<string>();
      set.add(record.id);
      phones.set(phone, set);
    }
    for (const email of record.emails) {
      const set = emails.get(email) ?? new Set<string>();
      set.add(record.id);
      emails.set(email, set);
    }
  }

  return { phones, emails };
}

/**
 * Build Union-Find over records using all contacts except those in `excluded`.
 */
function clusterByContacts(
  records: NormalizedRecord[],
  excluded: Set<string>,
): UnionFind {
  const uf = new UnionFind();
  for (const record of records) uf.add(record.id);

  const byContact = new Map<string, string[]>();

  for (const record of records) {
    for (const phone of record.phones) {
      if (excluded.has(phone)) continue;
      const list = byContact.get(`p:${phone}`) ?? [];
      list.push(record.id);
      byContact.set(`p:${phone}`, list);
    }
    for (const email of record.emails) {
      if (excluded.has(email)) continue;
      const list = byContact.get(`e:${email}`) ?? [];
      list.push(record.id);
      byContact.set(`e:${email}`, list);
    }
  }

  for (const ids of byContact.values()) {
    for (let i = 1; i < ids.length; i += 1) {
      uf.union(ids[0]!, ids[i]!);
    }
  }

  return uf;
}

/**
 * A contact is shared/service if it links 3+ independent client groups
 * when clustering is done WITHOUT that contact.
 */
export function findSharedContacts(records: NormalizedRecord[]): Set<string> {
  const index = buildContactIndex(records);
  const shared = new Set<string>();

  const candidates: Array<{ value: string; kind: ContactKind; owners: string[] }> = [];

  for (const [phone, owners] of index.phones) {
    if (owners.size >= 3) {
      candidates.push({ value: phone, kind: 'phone', owners: [...owners] });
    }
  }
  for (const [email, owners] of index.emails) {
    if (owners.size >= 3) {
      candidates.push({ value: email, kind: 'email', owners: [...owners] });
    }
  }

  for (const candidate of candidates) {
    // Cluster without this contact (and without already-known shared ones —
    // but for detection we only exclude the candidate itself).
    const excluded = new Set<string>([candidate.value]);
    const uf = clusterByContacts(records, excluded);

    const independentRoots = new Set<string>();
    for (const ownerId of candidate.owners) {
      independentRoots.add(uf.find(ownerId));
    }

    if (independentRoots.size >= 3) {
      shared.add(candidate.value);
    }
  }

  return shared;
}

function pickName(group: NormalizedRecord[]): string {
  let best: NormalizedRecord | null = null;

  for (const record of group) {
    if (!best) {
      best = record;
      continue;
    }

    const a = record.updatedAt;
    const b = best.updatedAt;

    if (a !== null && b !== null) {
      if (a > b) best = record;
      else if (a === b && record.id.localeCompare(best.id) < 0) best = record;
      continue;
    }
    if (a !== null && b === null) {
      best = record;
      continue;
    }
    if (a === null && b === null && record.id.localeCompare(best.id) < 0) {
      best = record;
    }
  }

  return best?.name ?? '';
}

function mergeGroup(
  group: NormalizedRecord[],
  shared: Set<string>,
): MergedClient {
  const phones = uniqueSorted(
    group.flatMap((r) => r.phones).filter((p) => !shared.has(p)),
  );
  const emails = uniqueSorted(
    group.flatMap((r) => r.emails).filter((e) => !shared.has(e)),
  );
  const amount = group.reduce((sum, r) => sum + r.amount, 0);
  const sources = uniqueSorted(group.map((r) => r.source)) as Source[];

  return {
    name: pickName(group),
    phones,
    emails,
    amount,
    sources,
  };
}

/** Minimum final amount to keep a merged client in the response. */
export const MIN_CLIENT_AMOUNT = 200;

export function deduplicate(records: NormalizedRecord[]): DedupResult {
  const shared = findSharedContacts(records);
  const uf = clusterByContacts(records, shared);

  const byId = new Map(records.map((r) => [r.id, r]));
  const groups = uf.groups();

  const mergedClients: MergedClient[] = [];
  for (const memberIds of groups.values()) {
    const group = memberIds
      .map((id) => byId.get(id))
      .filter((r): r is NormalizedRecord => Boolean(r));
    mergedClients.push(mergeGroup(group, shared));
  }

  // duplicates_merged uses group count BEFORE the amount threshold filter.
  const groupsBeforeAmountFilter = mergedClients.length;
  const duplicates_merged = records.length - groupsBeforeAmountFilter;

  // Client amendment: drop merged clients with final amount < 200.
  const clients = mergedClients.filter((c) => c.amount >= MIN_CLIENT_AMOUNT);

  // Stable deterministic order for reproducible responses.
  clients.sort((a, b) => {
    const byName = a.name.localeCompare(b.name, 'ru');
    if (byName !== 0) return byName;
    return (a.phones[0] ?? a.emails[0] ?? '').localeCompare(
      b.phones[0] ?? b.emails[0] ?? '',
    );
  });

  return {
    clients,
    stats: {
      crm_fetched: 0,
      erp_fetched: 0,
      records_dropped: 0,
      duplicates_merged,
      unique_clients: clients.length,
    },
    sharedContacts: [...shared].sort(),
  };
}

export class DeduplicationService {
  run(records: NormalizedRecord[]): DedupResult {
    return deduplicate(records);
  }
}
