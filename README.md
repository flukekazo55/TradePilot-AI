# TradePilot AI — Personal Edition

Local research workspace for US stocks and Thai mutual funds, with a Thai beginner lesson, an investment screener, a DCA planner and a manual THB/USD portfolio ledger. Daily candlestick charts and practice use **synthetic fixture data**. Stock detail can show live Alpaca trades in a separate price panel when enabled.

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

The development servers bind to loopback for single-user access. HTTP requests and WebSocket upgrades enforce local host and browser origin checks. Keep provider credentials in the ignored `.env` file or the API process environment.

## Deploy to Vercel

Import this repository as one Vercel project. Use the repository root as **Root Directory**, **Other** as the framework preset, and **Node.js 22.x**. The root `vercel.json` builds Angular and serves NestJS under `/api` on the same domain. The hosted app asks for the workspace key before opening any page or reading private data.

Set these values in the project's **Environment Variables** for the target environment.

| Variable | Value |
| --- | --- |
| `ENABLE_EXPERIMENTAL_COREPACK` | `1` to use the pnpm version pinned in `package.json` |
| `TRADEPILOT_ORIGIN` | The exact HTTPS origin you will open in the browser, e.g. `https://tradepilot.example.com`, without a trailing slash |
| `DATABASE_URL` | A hosted PostgreSQL connection string using TLS, with a direct connection or a session-mode pooler |
| `INVESTMENT_ACCESS_KEY` | A dedicated hosted workspace key generated with `openssl rand -hex 32` |
| `ALPACA_API_KEY_ID`, `ALPACA_API_SECRET_KEY`, `ALPACA_DATA_FEED` | Optional for live trades. Use `iex` or `sip` as permitted by your Alpaca account |

Use the configured domain to open the app. For Preview, use its own matching origin, database and workspace key. Keep secrets in Vercel's environment settings and your local secret store.

Before the first deployment, install dependencies and run the database commands from the repository root with the **hosted** `DATABASE_URL` injected into your shell. Repeat the migration command when new migration files ship. The Vercel build does not apply database migrations.

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm db:migrate
corepack pnpm db:seed
```

After deployment, open the configured domain, unlock the workspace and reload a direct link such as `/investing/research`. With Alpaca enabled, open a symbol to check the live trade stream. The client reconnects when a connection is interrupted or reaches the [Vercel Function duration limit](https://vercel.com/docs/functions/websockets#handle-disconnections-and-reconnects).

## Personal investing

Open [การลงทุน / Personal investing](http://127.0.0.1:4200/investing) to explore seven documented SCBAM share classes, compare funds, screen an initial and monthly THB 500 budget, and simulate DCA. Fund NAV carries its observation date and source. The dashboard, saved risk assessment, fund watchlist, manual transaction ledger and price import use a local workspace key.

For an existing checkout, run `node deploy/init-env.mjs --investment-access` and `corepack pnpm db:migrate`. Restart the API, open the ignored `.env` file locally and use its `INVESTMENT_ACCESS_KEY` to unlock personal screens. A fresh `db:init` creates the key automatically.

Open **Research** for sourced daily-close indicators and company filings, weekly fund risk, and a comparison of US market proxies. Use **Portfolio → Simulate rebalancing** to compare target allocations and estimated costs. Existing installs need the additive `005_research_filings.sql` migration. See [research sources, calculations and limitations](docs/personal-investing.md#investment-research).

Record transactions after completing them in SCB EASY or your broker. Use Settings to add NAV, stock prices or USD/THB rates with their original dates and sources. See [architecture, data sources, calculations and API reference](docs/personal-investing.md).

## Live stock prices

Fill `ALPACA_API_KEY_ID` and `ALPACA_API_SECRET_KEY` in `.env`, set `ALPACA_DATA_FEED=iex`, and restart both API and web (`corepack pnpm dev`). Choose **ดูราคาหุ้น** on Home or open a company from Watchlist. The live panel shows the most recent trade received since connecting, the provider and feed, and the trade's timestamp in Thailand time. The trade price can differ from the price available to buy or sell at that moment.

- **IEX** is available on Alpaca Basic and reports activity on one exchange. It can display fewer trades and a different last price than a consolidated feed.
- **SIP** aggregates US exchange data. Set `ALPACA_DATA_FEED=sip` if your Alpaca account has the required entitlement.

Coverage and access are described in [Alpaca's Market Data FAQ](https://docs.alpaca.markets/us/docs/market-data-faq). Prices arrive as new trades occur. A quiet session may leave the panel waiting, and older prices are labelled by their last trade time. A lost connection is labelled immediately. The stream retries transient failures and stops retrying provider authentication or entitlement errors until the panel is reopened.

The browser opens the same-origin `/api/live-prices?symbol=AAPL` WebSocket through the dev proxy. One API-side connection to the selected [Alpaca stock stream](https://docs.alpaca.markets/us/docs/real-time-stock-pricing-data) serves active symbol-detail viewers. The API validates supported symbols, coalesces high-volume bursts, and closes upstream when the last viewer leaves. Credentials stay on the API server. Daily fixtures and virtual practice are separate from the live panel.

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

If the development web server is already using `127.0.0.1:4200`, keep it running and use `E2E_WEB_IPV6=1 corepack pnpm test:e2e` to bind only the test web server to `[::1]:4200`. Both servers still use loopback and tests retain their isolated database. Existing checkouts must run `corepack pnpm db:migrate` to add the investment tables. The idempotent seed now contains 15 companies; neither migration nor seed deletes saved research.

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
| `investment_fund_watchlist`, `investor_profile` | Personal watchlist and scored questionnaire inputs |
| `investment_prices` | Dated NAV, stock prices and exchange-rate observations with source URLs |
| `investment_transactions`, `investment_audit` | Decimal THB/USD transaction ledger, deduplication and write events |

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
apps/api/src/modules/      NestJS stock research, learning and personal investing modules
apps/api/migrations/       Versioned PostgreSQL SQL
apps/api/test/             Unit and isolated PostgreSQL tests
packages/shared-types/     Shared API contracts; no frontend strategy calculations
deploy/                    Local PostgreSQL Compose and test DB initialization
e2e/                       Playwright desktop/mobile flows
docs/                      Spec copy, calendar sources, validation record
```

The original `tradepilot-ai-implementation-spec.md` describes the stock workspace. The personal-investing MVP covers the new Phase 1 and Phase 2 requirements. Its [implementation notes](docs/personal-investing.md) describe the available fund data, calculations, migration, and remaining work on provider automation and AI.
