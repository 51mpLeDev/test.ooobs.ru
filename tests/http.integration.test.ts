import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { CrmClient } from '../src/clients/CrmClient.js';
import { ErpClient } from '../src/clients/ErpClient.js';
import { ClientMergeService } from '../src/services/ClientMergeService.js';
import { DataFetchService } from '../src/services/DataFetchService.js';
import { DeduplicationService } from '../src/services/DeduplicationService.js';
import { ResultService } from '../src/services/ResultService.js';

function startMockUpstream() {
  const crmPages = {
    1: {
      page: 1,
      total_pages: 2,
      total: 3,
      items: [
        {
          id: 'L1',
          name: 'Ivan',
          phone: '89991234567',
          email: 'ivan@x.ru',
          amount: 1000,
          updated_at: '2026-10-01T10:00:00Z',
          status: 'active',
        },
        {
          id: 'L2',
          name: 'Spam',
          phone: '+79995550077',
          email: 'spam@x.ru',
          amount: 1,
          updated_at: '2026-10-01T10:00:00Z',
          status: 'spam',
        },
      ],
    },
    2: {
      page: 2,
      total_pages: 2,
      total: 3,
      items: [
        {
          id: 'L3',
          name: 'No contacts',
          phone: '',
          email: '',
          amount: 9,
          updated_at: '2026-10-01T10:00:00Z',
          status: 'active',
        },
      ],
    },
  } as const;

  const erpPages = {
    1: {
      page: 1,
      total_pages: 1,
      total: 1,
      items: [
        {
          code: 'C1',
          full_name: 'Petrov Ivan',
          contacts: { phones: ['+7 (999) 123-45-67'], emails: ['ivan@x.ru'] },
          balance: 500,
          changed: '2026-10-03T10:00:00Z',
        },
      ],
    },
  } as const;

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const token = req.headers['x-auth-token'];
    if (token !== 'test-token') {
      res.writeHead(401, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'unauthorized' }));
      return;
    }

    const page = Number(url.searchParams.get('page') ?? '1');
    if (url.pathname === '/api/v3/crm') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(crmPages[page as 1 | 2] ?? crmPages[1]));
      return;
    }
    if (url.pathname === '/api/v3/erp') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(erpPages[page as 1] ?? erpPages[1]));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  return new Promise<{ baseUrl: string; close: () => Promise<void> }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        close: () =>
          new Promise((r, j) => server.close((err) => (err ? j(err) : r()))),
      });
    });
  });
}

describe('HTTP /result integration', () => {
  let closeUpstream: () => Promise<void>;
  let closeApp: () => Promise<void>;
  let appBase: string;

  beforeAll(async () => {
    const upstream = await startMockUpstream();
    closeUpstream = upstream.close;

    const crmClient = new CrmClient(upstream.baseUrl, 'test-token', 3, 5000);
    const erpClient = new ErpClient(upstream.baseUrl, 'test-token', 3, 5000);
    const resultService = new ResultService(
      new DataFetchService(crmClient, erpClient),
      new ClientMergeService(),
      new DeduplicationService(),
      60_000,
    );

    const app = createApp(resultService, '');
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const { port } = server.address() as AddressInfo;
    appBase = `http://127.0.0.1:${port}`;
    closeApp = () =>
      new Promise((r, j) => server.close((err) => (err ? j(err) : r())));
  });

  afterAll(async () => {
    await closeApp();
    await closeUpstream();
  });

  it('returns merged JSON from mock upstream', async () => {
    const res = await fetch(`${appBase}/result`);
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.stats).toEqual({
      crm_fetched: 3,
      erp_fetched: 1,
      records_dropped: 2,
      duplicates_merged: 1,
      unique_clients: 1,
    });
    expect(body.clients).toHaveLength(1);
    expect(body.clients[0].name).toBe('Petrov Ivan');
    expect(body.clients[0].amount).toBe(1500);
    expect(body.clients[0].phones).toEqual(['+79991234567']);
    expect(body.clients[0].emails).toEqual(['ivan@x.ru']);
  });

  it('health works', async () => {
    const res = await fetch(`${appBase}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
  });
});

describe('HTTP base path /ooobs-task', () => {
  let closeUpstream: () => Promise<void>;
  let closeApp: () => Promise<void>;
  let appBase: string;

  beforeAll(async () => {
    const upstream = await startMockUpstream();
    closeUpstream = upstream.close;

    const crmClient = new CrmClient(upstream.baseUrl, 'test-token', 3, 5000);
    const erpClient = new ErpClient(upstream.baseUrl, 'test-token', 3, 5000);
    const resultService = new ResultService(
      new DataFetchService(crmClient, erpClient),
      new ClientMergeService(),
      new DeduplicationService(),
      60_000,
    );

    const app = createApp(resultService, '/ooobs-task');
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const { port } = server.address() as AddressInfo;
    appBase = `http://127.0.0.1:${port}/ooobs-task`;
    closeApp = () =>
      new Promise((r, j) => server.close((err) => (err ? j(err) : r())));
  });

  afterAll(async () => {
    await closeApp();
    await closeUpstream();
  });

  it('serves index, health and result under prefix', async () => {
    const index = await fetch(`${appBase}/`);
    expect(index.status).toBe(200);
    expect((await index.json()).service).toBe('client-dedup');

    const health = await fetch(`${appBase}/health`);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ status: 'ok' });

    const result = await fetch(`${appBase}/result`);
    expect(result.status).toBe(200);
    const body = await result.json();
    expect(body.stats.unique_clients).toBe(1);
  });
});
