# Client Deduplication Service (CRM + 1C)

Сервис объединения дубликатов клиентов из CRM и 1С для тестового задания «Бизнес Системы».

Публичный API (production prefix `/ooobs-task`):

- `GET /ooobs-task/` — индекс сервиса
- `GET /ooobs-task/health` — healthcheck
- `GET /ooobs-task/result` — объединённые клиенты и статистика

Live:

- https://simpledev.botsaray.ru/ooobs-task/health
- https://simpledev.botsaray.ru/ooobs-task/result

## Стек

- Node.js 20+
- TypeScript
- Express
- Vitest
- Native `fetch`
- PM2 + Nginx (production на `46.8.200.9`)

## Быстрый старт (локально)

```bash
cp .env.example .env
# задайте UPSTREAM_API_TOKEN
npm install
npm test
npm run build
npm start
```

Сервис слушает `PORT` (по умолчанию `3000`).

## Переменные окружения

| Переменная | Описание |
|---|---|
| `UPSTREAM_API_TOKEN` | Токен upstream API (**не коммитить**) |
| `UPSTREAM_API_BASE_URL` | Базовый URL API (`https://test.ooobs.ru`) |
| `PORT` | HTTP-порт приложения |
| `BASE_PATH` | URL-префикс (`/ooobs-task` в production) |
| `CACHE_TTL_MS` | TTL кэша `/result` в миллисекундах |

Пример: `.env.example`. Локальный `.env` в `.gitignore`.

## Алгоритм

1. Параллельно забрать все страницы CRM и ERP (по `total_pages`, с concurrency limit, timeout, без частичного успеха).
2. Нормализовать телефоны → `+7XXXXXXXXXX`, email → trim + lowercase.
3. Исключить CRM `status: spam` (trim + lowercase) и записи без валидных контактов → `records_dropped`.
4. Найти служебные контакты: контакт связывает ≥3 независимых групп (кластеризация без этого контакта) — не участвует в merge и не попадает в итог.
5. Union-Find: транзитивное объединение по оставшимся телефонам/email (CRM↔ERP и внутри источников).
6. Имя — из самой свежей `updated_at` / `changed`; `amount` = сумма CRM `amount` + ERP `balance`.
7. После объединения исключить клиентов с итоговым `amount < 200`.

### Статистика

- `records_dropped` — только spam и записи без валидных контактов (до объединения).
- `duplicates_merged` = число допущенных исходных записей − число групп **до** фильтра `amount < 200`.
- `unique_clients` = длина итогового `clients[]`.

## Структура

```text
src/
  clients/          # CrmClient, ErpClient
  services/         # fetch, normalize, dedup, merge, result cache
  routes/           # /result, /health
  utils/            # UnionFind, http helpers
  app.ts
  server.ts
tests/
```

## Production (свой сервер)

Сервер: `46.8.200.9` (SSH порт `35148`).

Размещение **не затрагивает** существующие проекты (`/var/www/game-keys`, `/var/www/yandex-map-parser`):

| Параметр | Значение |
|---|---|
| Каталог | `/var/www/test.ooobs.ru` |
| Процесс PM2 | `client-dedup` |
| Порт | `3100` |
| Секреты | только серверный `/var/www/test.ooobs.ru/.env` |
| Публичный HTTPS | `simpledev.botsaray.ru/ooobs-task/*` через edge nginx `game-keys-nginx` |

Публичные URL:

- https://simpledev.botsaray.ru/ooobs-task/
- https://simpledev.botsaray.ru/ooobs-task/health
- https://simpledev.botsaray.ru/ooobs-task/result

Бэкап nginx: `/var/www/game-keys/docker/nginx/backups/`.

### Пример обновления

```bash
cd /var/www/test.ooobs.ru
git pull --ff-only
npm ci
npm run build
pm2 restart client-dedup
```

## Тесты

```bash
npm test
```

Покрыты нормализация, spam, shared contacts, транзитивное объединение, порог `amount < 200`, HTTP integration с mock upstream.
