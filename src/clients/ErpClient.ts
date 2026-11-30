import pLimit from 'p-limit';
import { config } from '../config.js';
import type { ErpRecord, PageResponse } from '../types/index.js';
import { fetchJson, HttpError } from '../utils/http.js';

export class ErpClient {
  constructor(
    private readonly baseUrl = config.upstreamBaseUrl,
    private readonly token = config.upstreamToken,
    private readonly concurrency = config.fetchConcurrency,
    private readonly timeoutMs = config.requestTimeoutMs,
  ) {}

  private url(page: number): string {
    const u = new URL(`${this.baseUrl}/api/v3/erp`);
    u.searchParams.set('page', String(page));
    return u.toString();
  }

  private async fetchPage(page: number): Promise<PageResponse<ErpRecord>> {
    return fetchJson<PageResponse<ErpRecord>>(this.url(page), {
      headers: { 'X-Auth-Token': this.token },
      timeoutMs: this.timeoutMs,
    });
  }

  async fetchAll(): Promise<ErpRecord[]> {
    const first = await this.fetchPage(1);
    const totalPages = Number(first.total_pages);
    if (!Number.isFinite(totalPages) || totalPages < 1) {
      throw new HttpError('Invalid ERP pagination: total_pages', 502);
    }
    if (totalPages > 10_000) {
      throw new HttpError('ERP pagination guard: too many pages', 502);
    }

    const items: ErpRecord[] = [...(first.items ?? [])];
    if (totalPages === 1) return items;

    const limit = pLimit(this.concurrency);
    const seen = new Set<number>([1]);
    const pages = Array.from({ length: totalPages - 1 }, (_, i) => i + 2);

    const rest = await Promise.all(
      pages.map((page) =>
        limit(async () => {
          if (seen.has(page)) {
            throw new HttpError(`ERP page ${page} requested twice`, 502);
          }
          seen.add(page);
          const data = await this.fetchPage(page);
          return data.items ?? [];
        }),
      ),
    );

    for (const pageItems of rest) items.push(...pageItems);
    return items;
  }
}
