import type { DedupResult } from '../types/index.js';
import { HttpError } from '../utils/http.js';
import { ClientMergeService } from './ClientMergeService.js';
import { DataFetchService } from './DataFetchService.js';
import { DeduplicationService } from './DeduplicationService.js';

interface CacheEntry {
  expiresAt: number;
  value: DedupResult;
}

export class ResultService {
  private cache: CacheEntry | null = null;
  private inflight: Promise<DedupResult> | null = null;

  constructor(
    private readonly fetchService = new DataFetchService(),
    private readonly mergeService = new ClientMergeService(),
    private readonly dedupService = new DeduplicationService(),
    private readonly ttlMs = Number(process.env.CACHE_TTL_MS ?? 60_000),
  ) {}

  async getResult(): Promise<DedupResult> {
    const now = Date.now();
    if (this.cache && this.cache.expiresAt > now) {
      return this.cache.value;
    }

    if (this.inflight) return this.inflight;

    this.inflight = this.compute()
      .then((value) => {
        this.cache = { value, expiresAt: Date.now() + this.ttlMs };
        return value;
      })
      .finally(() => {
        this.inflight = null;
      });

    return this.inflight;
  }

  /** Used by tests to reset state between runs. */
  clearCache(): void {
    this.cache = null;
    this.inflight = null;
  }

  private async compute(): Promise<DedupResult> {
    let fetched;
    try {
      fetched = await this.fetchService.fetchAll();
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError('Failed to fetch upstream data', 502);
    }

    const { kept, records_dropped } = this.mergeService.prepare(
      fetched.crm,
      fetched.erp,
    );
    const result = this.dedupService.run(kept);

    result.stats.crm_fetched = fetched.crm_fetched;
    result.stats.erp_fetched = fetched.erp_fetched;
    result.stats.records_dropped = records_dropped;

    return result;
  }
}
