export type Source = 'crm' | 'erp';

export interface CrmRecord {
  id: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  amount?: number | string | null;
  updated_at?: string | null;
  status?: string | null;
}

export interface ErpRecord {
  code: string;
  full_name: string;
  contacts?: {
    phones?: Array<string | null> | null;
    emails?: Array<string | null> | null;
  } | null;
  balance?: number | string | null;
  changed?: string | null;
}

export interface PageResponse<T> {
  page: number;
  total_pages: number;
  total: number;
  items: T[];
}

export interface NormalizedRecord {
  id: string;
  source: Source;
  name: string;
  phones: string[];
  emails: string[];
  amount: number;
  updatedAt: number | null;
  rawStatus?: string;
}

export interface MergedClient {
  name: string;
  phones: string[];
  emails: string[];
  amount: number;
  sources: Source[];
}

export interface Stats {
  crm_fetched: number;
  erp_fetched: number;
  records_dropped: number;
  duplicates_merged: number;
  unique_clients: number;
}

export interface DedupResult {
  clients: MergedClient[];
  stats: Stats;
  sharedContacts: string[];
}
