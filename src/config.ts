import 'dotenv/config';

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
}

export const config = {
  port: Number(process.env.PORT ?? 3000),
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
