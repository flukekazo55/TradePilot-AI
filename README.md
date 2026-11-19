# TradePilot AI — Personal Edition

Local research workspace for NASDAQ/NYSE daily market data, with a Thai beginner lesson and a saved virtual-money exercise. Phase 1 implements **Watchlist → Sync → Daily candlestick/volume chart** with a real NestJS API and PostgreSQL persistence. Prices are deterministic **synthetic fixture data**. There is no live provider, live market assessment, brokerage connection or automatic trading.

## Requirements

- Node.js 20.11+ (20.x recommended) or 22.x; Corepack; pnpm **9.12.3**.
- Docker with Compose v2 and a running Docker daemon.
- Ports `127.0.0.1:4200` (web), `127.0.0.1:3000` (API), and `127.0.0.1:54329` (PostgreSQL) available.

Angular **18.2**, NestJS **10**, TypeScript **5.5**, PostgreSQL **16** are intentionally retained from the implementation spec. Version upgrades are a separate task.

## Fresh checkout

Run from the repository root:

```sh
corepack pnpm db:init
corepack pnpm install --frozen-lockfile
corepack pnpm db:up
corepack pnpm db:migrate
corepack pnpm db:seed
corepack pnpm dev
```

`db:init` generates a unique PostgreSQL password and writes the matching connection URLs to the ignored `.env` file with owner-only permissions. It leaves an existing `.env` untouched.

Open [หน้าแรก / Home](http://127.0.0.1:4200/home), the default route. It introduces **Tech** (AAPL, MSFT, NVDA, AMD) and **Automotive** (TSLA, F, GM, TM) companies with Thai business descriptions, study prompts and official company links. **ติดตามหุ้นนี้** adds the company to Watchlist and loads its fixture chart automatically; a failed sync can be retried without removing the company or overwriting notes. These are editorial starting points based on interests, not buy signals, rankings or live market analysis. TM is identified as Toyota's US ADR. Company details and listing sources were checked on 2026-11-19; see [discovery catalog](docs/discovery.md).

Open [เรียนรู้ / Learn](http://127.0.0.1:4200/learn) from the home-page beginner link or main navigation. It explains shares, cash, holdings and realized/unrealized P&L in Thai with English terms, then lets you buy one fictional share, advance scripted days and sell using virtual money. The review explains what the exercise cannot establish about real trading. Details and limitations: [beginner learning mode](docs/beginner-learning.md).

To explore daily charts, open [Watchlist](http://127.0.0.1:4200/watchlist). Click **Add symbol**, search for `AAPL`, then **Add & sync**. Its daily prices load automatically; choose **Open chart** when ready. Expand **Notes & options** to save research notes or remove a company. Unsaved notes survive status refreshes, and removing an item retains its price history. Sync defaults to the last 90 calendar days through today in New York, including only completed sessions.

The chart offers **1M / 3M / 6M / 1Y** presets and a **Custom** date range. **Sync latest** updates recent history while keeping the displayed range; **Load this range** fills the selected range when data is missing. **Data details** contains provenance, freshness and sync history. Hover, tap, or focus the chart and use arrow keys to inspect candles. See the [UX review](docs/ux-review.md) for the redesign decisions and checks.

Open [OpenAPI / Swagger](http://127.0.0.1:3000/api/docs). Readiness is at `/api/health`; it returns `503` when the database or schema is unavailable. The frontend uses relative `/api` URLs through the Angular dev proxy, whose target port comes from `.env`. Use `corepack pnpm dev:api` and `corepack pnpm dev:web` to run them separately.

The database persists in the `tradepilot-ai_postgres_data` Docker volume. To stop it without deleting data:

```sh
docker compose --env-file .env -f deploy/docker-compose.yml stop
```

This is a single-user local application: API and web bind to loopback, CORS is not enabled, and the API rejects non-local hosts and browser origins. Do not expose these development servers through a public tunnel. Market-data credentials belong only in API environment variables when a separately reviewed live adapter is added.

## Checks

Scan staged changes for secrets before committing with `gitleaks git --staged --redact=100 .`. The repository configuration extends the default rules to catch PostgreSQL passwords and connection URLs. Use `gitleaks git --log-opts='--all' --redact=100 .` for a history scan. Historical findings require credential rotation, even after the values are removed from current files.

```sh
corepack pnpm lint
corepack pnpm build
corepack pnpm test
corepack pnpm test:integration
corepack pnpm exec playwright install chromium
corepack pnpm test:e2e
docker compose --env-file .env -f deploy/docker-compose.yml config --quiet
```

- Unit tests check NY holidays, exceptional closures, early close, DST in both directions, incomplete sessions, deterministic fixtures, ingest validation, bounded retry, `Retry-After`, and the practice account's exact cash/P&L arithmetic and allowed actions.
- Integration tests run HTTP requests against NestJS and **real PostgreSQL**: readiness, migration/seed idempotency, DTO validation, watchlist, upsert, connection-level sync contention, failure persistence, transaction rollback, abandoned-run recovery, gap reporting, history retention, saved practice state, revision conflicts and atomic practice fills.
- Playwright tests run real Angular and API servers, covering desktop and mobile add-and-sync/notes/chart/date-range/removal, retained charts and drafts after errors, retry of the original action and date range, keyboard navigation, session-date formatting, narrow-screen layout, and stale/empty/error states. The failed HTTP responses in browser retry tests are intercepted; real provider failures are exercised separately in API integration tests.

`TEST_DATABASE_URL` must point to a separate database ending in `_test`. Compose initializes `tradepilot_test` alongside the app DB on the **first** startup of a fresh volume. Tests create and remove only their own uniquely named schemas. Integration tests refuse to use the app database. Browser tests use API port `3100`, web port `4200`, and a fixed fixture clock of `2026-11-19T22:00:00Z`; stop a development web server before running them. Run `corepack pnpm build` first because browser tests start the compiled API.

If the development web server is already using `127.0.0.1:4200`, keep it running and use `E2E_WEB_IPV6=1 corepack pnpm test:e2e` to bind only the test web server to `[::1]:4200`. Both servers still use loopback and tests retain their isolated database. Existing checkouts must run `corepack pnpm db:migrate` for the added practice tables and automotive symbols. The idempotent seed now contains 15 companies; neither migration nor seed deletes saved research.

If an existing volume predates the test database, create that database once without recreating the volume:

```sh
docker compose --env-file .env -f deploy/docker-compose.yml exec database sh -c 'createdb -U "$POSTGRES_USER" tradepilot_test'
```

On macOS sandbox environments where Angular's native persistent cache aborts with `SIGABRT`, use `CI=true corepack pnpm build` (and `CI=true corepack pnpm dev:web` if needed). This disables that cache for the command while preserving template checking, optimization and build budgets.

## Data model and behavior

| Table | Purpose |
| --- | --- |
| `symbols` | Seeded active symbol master, exchange and USD currency |
| `watchlist_items` | One row per symbol, notes, timestamps |
| `ohlcv_bars` | `NUMERIC(20,8)` OHLC, bigint volume, UTC times, series provenance |
| `market_data_sync_runs` | Requested range, state, counts, data timestamp and error |
| `schema_migrations` | Ordered SQL migrations and SHA-256 checksums |
| `learning_practice_accounts` | One local fictional lesson, virtual cash, one-share position, realized P&L and revision |
| `learning_practice_trades` | Lesson-only buy/sell history; reset removes only these practice records |

Series identity is `(symbol, timeframe, session, provider, feed, adjustment)`. Queries use a single configured series (`fixture / synthetic / unadjusted / 1d`). API prices and volume are strings; chart coordinates alone convert them to numbers. `barTime` is the exchange session close in UTC. `dataTimestamp` is the last bar's market timestamp; ingestion and sync-attempt timestamps are tracked separately.

Sync uses a PostgreSQL session advisory lock per symbol plus a partial unique index for running syncs. A competing request returns `409 SYNC_IN_PROGRESS` with `Retry-After`. A new sync can recover an interrupted run after its connection lock is gone. The provider result is validated against the exchange sessions and its declared missing-session manifest before any writes. All upserts and successful-run completion commit together; failures are saved outside the rolled-back transaction. Provider transient errors have at most 3 attempts and 5 seconds of retry waits; long `Retry-After` values are returned to the caller rather than shortened. Providers must honor the 10-second abort signal.

Freshness is derived from the latest stored session against the latest completed exchange session. It is independent of the last sync outcome and of the selected chart date range. Gaps are listed for the selected range and are never filled with synthetic replacement candles. A successful historical sync can still leave a symbol stale. During a US session, today's incomplete candle is excluded and explained in the UI.

Date ranges are inclusive, both dates or neither, ordered, at most 366 calendar days, and cannot end after today in New York. The bundled calendar is intentionally bounded to **2025–2028**; dates and clocks outside its coverage fail explicitly. See [calendar sources and maintenance](docs/calendar.md).

## Failure demonstrations

After a successful sync, change `FIXTURE_MODE` in `.env` and restart **only the API**:

| Mode | Result |
| --- | --- |
| `none` | Deterministic valid fixture bars |
| `unavailable` | Bounded retries, `503 PROVIDER_UNAVAILABLE`; existing chart remains |
| `rate-limited` | Honors 2-second `Retry-After`, at most 3 attempts, then `429 PROVIDER_RATE_LIMITED` |
| `invalid` | Invalid OHLC rejected with `502 INVALID_PROVIDER_DATA`; no bars changed |
| `gaps` | Declares missing sessions; use a previously unsynced symbol/range to see gaps |

Reset to `none`, restart the API, and click **Retry sync** to recover. `FIXTURE_NOW` optionally pins a UTC clock for session-state demonstrations; it changes the calendar/data time, while database run timestamps still record the actual attempt time.

## Layout and scope

```text
apps/web/                  Angular 18 standalone components and lazy routes
apps/api/src/modules/      NestJS health, symbols, watchlist, market-data modules
apps/api/migrations/       Versioned PostgreSQL SQL
apps/api/test/             Unit and isolated PostgreSQL tests
packages/shared-types/     Shared API contracts; no frontend strategy calculations
deploy/                    Local PostgreSQL Compose and test DB initialization
e2e/                       Playwright desktop/mobile flows
docs/                      Spec copy, calendar sources, validation record
```

The supplied root `tradepilot-ai-implementation-spec.md` is retained unchanged, with a copy in `docs/`. The referenced personal blueprint was not supplied. The separately requested beginner exercise is a scripted lesson, not a strategy engine, backtest, real-symbol paper broker or production journal. Full Phases 2–4 and a live market-data adapter remain outside this implementation. A live adapter must verify provider plans, price/feed rights, adjustment policy, limits, and calendar maintenance before being enabled.
