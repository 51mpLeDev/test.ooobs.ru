import 'dotenv/config';

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
}

function normalizeBasePath(raw: string | undefined): string {
  const value = (raw ?? '').trim();
  if (!value || value === '/') return '';
  return `/${value.replace(/^\/+|\/+$/g, '')}`;
}

export const config = {
  port: Number(process.env.PORT ?? 3000),
  /** Public URL prefix, e.g. `/ooobs-task`. Empty means routes at root. */
  basePath: normalizeBasePath(process.env.BASE_PATH),
  upstreamBaseUrl: (process.env.UPSTREAM_API_BASE_URL ?? 'https://test.ooobs.ru').replace(
    /\/$/,
    '',
  ),
  get upstreamToken(): string {
    return required('UPSTREAM_API_TOKEN');
  },
  cacheTtlMs: Number(process.env.CACHE_TTL_MS ?? 60_000),
  fetchConcurrency: Number(process.env.FETCH_CONCURRENCY ?? 5),
  requestTimeoutMs: Number(process.env.REQUEST_TIMEOUT_MS ?? 15_000),
};
