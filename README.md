# TradePilot AI — Personal Edition

Personal research workspace for US stocks and Thai mutual funds, with a Thai beginner lesson, an investment screener, a DCA planner and a manual THB/USD portfolio ledger. Daily candlestick charts and practice use **synthetic fixture data**. Stock detail can show live Alpaca trades in a separate price panel when enabled.

## Requirements

- Node.js 20.11+ (20.x recommended) or 22.x; Corepack; pnpm **9.12.3**.
- Docker with Compose v2 and a running Docker daemon.
- Ports `127.0.0.1:4200` (web), `127.0.0.1:3000` (API), and `127.0.0.1:27018` (MongoDB) available.

The app uses Angular **18.2**, NestJS **10**, TypeScript **5.5**, and MongoDB. Docker runs a local MongoDB **8.0** replica set for transaction support.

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

`db:init` creates two Git-ignored files with owner-only permissions. When converting an existing checkout, it copies the root `.env` to `apps/api/.env` if that file is missing and uses its `API_PORT` to initialize the frontend proxy. The root file remains as a backup. Use the optional [PostgreSQL import](#move-an-existing-postgresql-workspace) to keep existing data.

| Local file | Settings |
| --- | --- |
| [`apps/web/.env`](apps/web/.env.example) | `WEB_API_PORT` is the API port used by the Angular development proxy. Match it to the backend's `API_PORT`. |
| [`apps/api/.env`](apps/api/.env.example) | MongoDB, Docker, API port, Workspace Key, optional Alpaca credentials, and test database settings. |

Open [หน้าแรก / Home](http://127.0.0.1:4200/home), the default route. It introduces **Tech** (AAPL, MSFT, NVDA, AMD) and **Automotive** (TSLA, F, GM, TM) companies with Thai business descriptions, study prompts and official company links. **ติดตามหุ้นนี้** adds the company to Watchlist and loads its fixture chart automatically; a failed sync can be retried without removing the company or overwriting notes. These are editorial starting points based on interests, not buy signals, rankings or live market analysis. TM is identified as Toyota's US ADR. Company details and listing sources were checked on 2026-11-19; see [discovery catalog](docs/discovery.md).

Open [เรียนรู้ / Learn](http://127.0.0.1:4200/learn) from the home-page beginner link or main navigation. It explains shares, cash, holdings and realized/unrealized P&L in Thai with English terms, then lets you buy one fictional share, advance scripted days and sell using virtual money. The review explains what the exercise cannot establish about real trading. Details and limitations: [beginner learning mode](docs/beginner-learning.md).

To explore daily charts, open [Watchlist](http://127.0.0.1:4200/watchlist). Click **Add symbol**, search for `AAPL`, then **Add & sync**. Its daily prices load automatically; choose **Open chart** when ready. Expand **Notes & options** to save research notes or remove a company. Unsaved notes survive status refreshes, and removing an item retains its price history. Sync defaults to the last 90 calendar days through today in New York, including only completed sessions.

The chart offers **1M / 3M / 6M / 1Y** presets and a **Custom** date range. **Sync latest** updates recent history while keeping the displayed range; **Load this range** fills the selected range when data is missing. **Data details** contains provenance, freshness and sync history. Hover, tap, or focus the chart and use arrow keys to inspect candles. See the [UX review](docs/ux-review.md) for the redesign decisions and checks.

Open [OpenAPI / Swagger](http://127.0.0.1:3000/api/docs). Readiness is at `/api/health` and returns `503` when the database or schema is unavailable. The frontend sends relative `/api` requests and WebSocket connections through the Angular dev proxy. Use `corepack pnpm dev:api` and `corepack pnpm dev:web` to run the apps separately.

The database persists in the `tradepilot-ai_mongo_data` Docker volume. Stop the container and keep the data with this command.

```sh
docker compose --env-file apps/api/.env -f deploy/docker-compose.yml stop
```

The development servers bind to loopback for single-user access. HTTP requests and WebSocket upgrades enforce local host and browser origin checks. Keep provider credentials in `apps/api/.env` or the API process environment.

## Deploy to Vercel

Deploy the repository as two Vercel projects. The web project serves Angular and proxies `/api` to the API project, so the browser stays on one origin and the workspace cookie and origin checks keep working. The hosted app asks for the workspace key before opening any page or reading private data.

In each project's **Settings → Build and Deployment**, set the following values. Turn off the dashboard overrides for Build Command, Install Command and Output Directory so each project uses its own `vercel.json`.

| Setting | Web project | API project |
| --- | --- | --- |
| Root Directory | `apps/web` | `apps/api` |
| Framework Preset | **Other** | **Other** |
| Node.js Version | **22.x** | **22.x** |
| Config | [`apps/web/vercel.json`](apps/web/vercel.json) | [`apps/api/vercel.json`](apps/api/vercel.json) |

Set `BACKEND_DOMAIN` in the web project's Environment Variables to the API project's production URL, such as `https://tradepilot-api.vercel.app`. [`apps/web/middleware.js`](apps/web/middleware.js) proxies `/api` there, so the backend URL stays out of the repository. Do not use a preview URL, because Deployment Protection rejects the proxied requests. Keep **Include files outside the root directory** enabled in both projects so the build can reach the workspace packages.

The live-prices WebSocket may not pass through the web project's proxy. Daily data, research and the workspace still work without it.

Set the variables below in the **API project's** Environment Variables for the target environment. The web project needs only `ENABLE_EXPERIMENTAL_COREPACK` and `BACKEND_DOMAIN`.

| Variable | Value |
| --- | --- |
| `ENABLE_EXPERIMENTAL_COREPACK` | `1` to use the pnpm version pinned in `package.json` |
| `TRADEPILOT_ORIGIN` | The web project's HTTPS origin that you open in the browser, e.g. `https://tradepilot.example.com`, without a trailing slash |
| `MONGODB_URI` | The MongoDB Atlas connection string. The [Vercel Marketplace integration](https://vercel.com/marketplace/mongodbatlas/atlas) can populate this automatically. |
| `MONGODB_DATABASE` | Optional database name. Defaults to `tradepilot`. |
| `INVESTMENT_ACCESS_KEY` | A dedicated hosted workspace key generated with `openssl rand -hex 32` |
| `ALPACA_API_KEY_ID`, `ALPACA_API_SECRET_KEY`, `ALPACA_DATA_FEED` | Optional for live trades. Use `iex` or `sip` as permitted by your Alpaca account |

Use the configured domain to open the app. For Preview, use its own matching origin, database and workspace key. Use an Atlas database user with read and write access to the chosen database and ensure Atlas accepts connections from Vercel. Keep secrets in Vercel's environment settings and your local secret store.

Before the first deployment, run the following commands from the repository root with the **hosted** `MONGODB_URI` and matching `MONGODB_DATABASE` injected into your shell. The migration creates indexes and initializes workspace state. Run database setup separately from the Vercel build.

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm db:migrate
corepack pnpm db:seed
```

After deployment, open the configured domain, unlock the workspace and reload a direct link such as `/investing/research`. With Alpaca enabled, open a symbol to check the live trade stream. The client reconnects when a connection is interrupted or reaches the [Vercel Function duration limit](https://vercel.com/docs/functions/websockets#handle-disconnections-and-reconnects).

### Move an existing PostgreSQL workspace

Stop writes to the source and target during the move. Set `LEGACY_POSTGRES_URL` to the previous PostgreSQL connection string, using your existing `DATABASE_URL` value. Set `MONGODB_URI` and `MONGODB_DATABASE` to the fresh target workspace, then run these commands.

```sh
corepack pnpm db:migrate
corepack pnpm db:seed
corepack pnpm db:import:postgres
```

The import reads the PostgreSQL workspace in a read-only transaction and copies Watchlist notes, chart history, the lesson and its 20 most recent trades, fund research, the risk profile, portfolio transactions and audit events. The MongoDB import commits as one transaction and requires a fresh workspace. After switching, unlock again with the target workspace key. Keep the PostgreSQL database as a backup until you verify the copied data.

## Personal investing

Open [การลงทุน / Personal investing](http://127.0.0.1:4200/investing) to explore seven documented SCBAM share classes, compare funds, screen an initial and monthly THB 500 budget, and simulate DCA. Fund NAV carries its observation date and source. The dashboard, saved risk assessment, fund watchlist, manual transaction ledger and price import use a local workspace key.

`corepack pnpm db:init` generates the local workspace key. Open `apps/api/.env` locally and use its `INVESTMENT_ACCESS_KEY` to unlock personal screens.

Open **Research** for sourced daily-close indicators and company filings, weekly fund risk, and a comparison of US market proxies. Use **Portfolio → Simulate rebalancing** to compare target allocations and estimated costs. See [research sources, calculations and limitations](docs/personal-investing.md#investment-research).

Record transactions after completing them in SCB EASY or your broker. Use Settings to add NAV, stock prices or USD/THB rates with their original dates and sources. See [architecture, data sources, calculations and API reference](docs/personal-investing.md).

## Live stock prices

Fill `ALPACA_API_KEY_ID` and `ALPACA_API_SECRET_KEY` in `apps/api/.env`, set `ALPACA_DATA_FEED=iex`, and restart the API. Choose **ดูราคาหุ้น** on Home or open a company from Watchlist. The live panel shows the most recent trade received since connecting, the provider and feed, and the trade's timestamp in Thailand time. The trade price can differ from the price available to buy or sell at that moment.

- **IEX** is available on Alpaca Basic and reports activity on one exchange. It can display fewer trades and a different last price than a consolidated feed.
- **SIP** aggregates US exchange data. Set `ALPACA_DATA_FEED=sip` if your Alpaca account has the required entitlement.

Coverage and access are described in [Alpaca's Market Data FAQ](https://docs.alpaca.markets/us/docs/market-data-faq). Prices arrive as new trades occur. A quiet session may leave the panel waiting, and older prices are labelled by their last trade time. A lost connection is labelled immediately. The stream retries transient failures and stops retrying provider authentication or entitlement errors until the panel is reopened.

The browser opens the same-origin `/api/live-prices?symbol=AAPL` WebSocket through the dev proxy. One API-side connection to the selected [Alpaca stock stream](https://docs.alpaca.markets/us/docs/real-time-stock-pricing-data) serves active symbol-detail viewers. The API validates supported symbols, coalesces high-volume bursts, and closes upstream when the last viewer leaves. Credentials stay on the API server. Daily fixtures and virtual practice are separate from the live panel.

## Checks

Scan staged changes for secrets before committing with `gitleaks git --staged --redact=100 .`. The repository configuration extends the default rules to catch MongoDB and legacy PostgreSQL credentials. Use `gitleaks git --log-opts='--all' --redact=100 .` for a history scan. Historical findings require credential rotation, even after the values are removed from current files.

```sh
corepack pnpm lint
corepack pnpm build
corepack pnpm test
corepack pnpm test:integration
corepack pnpm exec playwright install chromium
corepack pnpm test:e2e
docker compose --env-file apps/api/.env -f deploy/docker-compose.yml config --quiet
```

- Unit tests check NY holidays, exceptional closures, early close, DST in both directions, incomplete sessions, deterministic fixtures, ingest validation, bounded retry, `Retry-After`, and the practice account's exact cash/P&L arithmetic and allowed actions.
- Integration tests run HTTP requests against NestJS and **real MongoDB**: readiness, migration/seed idempotency, DTO validation, watchlist, upsert, sync lease contention, failure persistence, transaction rollback, abandoned-run recovery, gap reporting, history retention, saved practice state, revision conflicts and atomic practice fills.
- Playwright tests run real Angular and API servers, covering desktop and mobile add-and-sync/notes/chart/date-range/removal, retained charts and drafts after errors, retry of the original action and date range, keyboard navigation, session-date formatting, narrow-screen layout, and stale/empty/error states. The failed HTTP responses in browser retry tests are intercepted; real provider failures are exercised separately in API integration tests.

`TEST_MONGODB_URI` points to a MongoDB replica set used for tests. The local setup uses the same replica set and a new randomly named database for each run. Tests drop only that generated database. Browser tests start the compiled API on port `3100`, the web server on port `4200`, and use fixture time `2026-11-19T22:00:00Z`. Run `corepack pnpm build` first.

If port `127.0.0.1:4200` is occupied, use `E2E_WEB_IPV6=1 corepack pnpm test:e2e` to bind the test web server to `[::1]:4200`.

On macOS sandbox environments where Angular's native persistent cache aborts with `SIGABRT`, use `CI=true corepack pnpm build` (and `CI=true corepack pnpm dev:web` if needed). This disables that cache for the command while preserving template checking, optimization and build budgets.

## Data model and behavior

| MongoDB collection | Purpose |
| --- | --- |
| `symbols` | Seeded active symbol master, exchange and USD currency |
| `watchlist_items` | One row per symbol, notes, timestamps |
| `ohlcv_bars` | Exact decimal and volume strings, UTC times, series provenance |
| `market_data_sync_runs` | Requested range, state, counts, data timestamp and error |
| `market_data_sync_leases` | Expiring per-symbol lock shared across API instances |
| `schema_version` | Workspace schema readiness marker |
| `learning_practice` | Lesson balance, position, revision and 20 latest practice fills in one document |
| `investment_fund_watchlist`, `investor_profile` | Personal watchlist and scored questionnaire inputs |
| `investment_prices` | Dated NAV, stock prices and exchange-rate observations with source URLs |
| `investment_transactions`, `investment_audit` | Decimal THB/USD transaction ledger, deduplication and write events |
| `hosted_workspace_sessions` | Hashed sessions that expire and can be revoked across API instances |

Series identity is `(symbol, timeframe, session, provider, feed, adjustment)`. Queries use a single configured series (`fixture / synthetic / unadjusted / 1d`). API prices and volume are strings; chart coordinates alone convert them to numbers. `barTime` is the exchange session close in UTC. `dataTimestamp` is the last bar's market timestamp; ingestion and sync-attempt timestamps are tracked separately.

Sync takes an expiring MongoDB lease per symbol. A competing request returns `409 SYNC_IN_PROGRESS` with `Retry-After`. A new worker can recover an interrupted run when its lease expires. The provider result is validated against the exchange sessions and its declared missing-session manifest before any writes. All upserts and successful-run completion commit together; failures are saved outside the rolled-back transaction. Provider transient errors have at most 3 attempts and 5 seconds of retry waits; long `Retry-After` values are returned to the caller rather than shortened. Providers must honor the 10-second abort signal.

Freshness is derived from the latest stored session against the latest completed exchange session. It is independent of the last sync outcome and of the selected chart date range. Gaps are listed for the selected range and are never filled with synthetic replacement candles. A successful historical sync can still leave a symbol stale. During a US session, today's incomplete candle is excluded and explained in the UI.

Date ranges are inclusive, both dates or neither, ordered, at most 366 calendar days, and cannot end after today in New York. The bundled calendar is intentionally bounded to **2025–2028**; dates and clocks outside its coverage fail explicitly. See [calendar sources and maintenance](docs/calendar.md).

## Failure demonstrations

After a successful sync, change `FIXTURE_MODE` in `apps/api/.env` and restart the API.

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
apps/api/migrations/       Historical PostgreSQL schema for existing installations
apps/api/src/persistence/  MongoDB setup, indexes and optional PostgreSQL import
apps/api/test/             Unit and isolated MongoDB tests
packages/shared-types/     Shared API contracts; no frontend strategy calculations
deploy/                    Local MongoDB replica set and environment setup
e2e/                       Playwright desktop/mobile flows
docs/                      Spec copy, calendar sources, validation record
```

The original `tradepilot-ai-implementation-spec.md` describes the stock workspace. The personal-investing MVP covers the new Phase 1 and Phase 2 requirements. Its [implementation notes](docs/personal-investing.md) describe the available fund data, calculations, migration, and remaining work on provider automation and AI.
