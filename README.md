# Client Deduplication Service (CRM + 1C)

Production-ready сервис объединения дубликатов клиентов из CRM и 1С.

## Стек

- Node.js 20+
- TypeScript
- Express
- Vitest
- Native fetch

## Быстрый старт

```bash
cp .env.example .env
# задайте UPSTREAM_API_TOKEN
npm install
npm test
npm run build
npm start
```

Эндпоинты:

- `GET /health` — healthcheck
- `GET /result` — объединённые клиенты + статистика

## Переменные окружения

| Переменная | Описание |
|---|---|
| `UPSTREAM_API_TOKEN` | Токен upstream API (не коммитить) |
| `UPSTREAM_API_BASE_URL` | Базовый URL API (по умолчанию `https://test.ooobs.ru`) |
| `PORT` | Порт HTTP (Render задаёт сам) |
| `CACHE_TTL_MS` | TTL кэша результата (мс) |

## Алгоритм

1. Параллельно забираем все страницы CRM и ERP с лимитом concurrency.
2. Нормализуем телефоны (`+7XXXXXXXXXX`) и email.
3. Отбрасываем CRM `status: spam` (trim + lowercase) и записи без валидных контактов → `records_dropped`.
4. Помечаем служебные контакты: контакт, который связывает ≥3 независимых групп (кластеризация без этого контакта).
5. Union-Find объединяет записи по оставшимся телефонам/email транзитивно.
6. Имя берётся из самой свежей записи; `amount` = сумма CRM `amount` + ERP `balance`.
7. **После объединения** исключаем клиентов с итоговым `amount < 200` (мелочёвка). Это не увеличивает `records_dropped`.

### Статистика

- `records_dropped` — только spam и записи без валидных контактов (до объединения).
- `duplicates_merged` = число допущенных исходных записей − число групп **до** фильтра `amount < 200`.
- `unique_clients` = длина итогового `clients[]` (после фильтра по сумме).

## Деплой (Render)

1. Создайте Web Service из репозитория.
2. Build: `npm ci && npm run build`
3. Start: `npm start`
4. Добавьте `UPSTREAM_API_TOKEN` в Environment.
5. `render.yaml` уже подготовлен.

Или через CLI:

```bash
# после авторизации в Render
render blueprint apply
```
