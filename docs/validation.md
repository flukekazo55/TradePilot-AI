# Validation record

Validated locally on **2026-11-19** with Node.js **20.20.2**, pnpm **9.12.3**, PostgreSQL **16** in Docker, and Playwright Chromium **134**.

| Command | Result |
| --- | --- |
| `CI=true corepack pnpm install --frozen-lockfile` | Passed; lockfile current |
| `corepack pnpm db:up` (equivalent Compose command) | PostgreSQL became healthy; new persistent volume |
| `corepack pnpm db:migrate` | Passed |
| `corepack pnpm db:seed` | Passed |
| `corepack pnpm lint` | Passed, including browser tests and their config |
| `CI=true corepack pnpm build` | Passed; strict API TypeScript and Angular templates, lazy route bundles |
| `corepack pnpm test` | 17 unit tests passed, including exact practice-account arithmetic |
| `corepack pnpm test:integration` | 14 HTTP/PostgreSQL scenarios passed (15 tests including the parent suite) |
| `E2E_WEB_IPV6=1 corepack pnpm test:e2e` | 36 passed: 18 desktop + 18 mobile Chromium flows; existing IPv4 dev server retained |
| `docker compose --env-file .env -f deploy/docker-compose.yml config --quiet` | Passed |
| `CI=true corepack pnpm dev` | Both servers started; web HTTP 200 and API/database ready; stopped after smoke test |

Integration checks include running migrations/seed twice, strict request-body validation (including null notes and array bodies), OpenAPI decimal schemas, watchlist idempotency, unique bar counts after repeated sync, connection-level concurrency locks, invalid/missing provider bars, database rollback after partial writes, independently persisted sync errors, abandoned-run recovery, gap reporting and retained history after removal.

Browser checks include add-and-sync → notes → chart → selected range → removal flows, loading/empty/stale/error states, retained candles and note drafts on failure, retries of the correct action and original date range, overlapping search cancellation, keyboard dialog/chart navigation, session-date display in Bangkok, JavaScript error checks, and document overflow at 320px width. Screenshots were inspected on desktop and mobile. Test schemas are isolated from the application database and removed after completion; no shared user records are truncated. See [UX review](ux-review.md) for the redesign findings and verification.

The beginner-learning extension adds six domain unit tests, two PostgreSQL/HTTP scenarios and five browser scenarios per device. These cover the Thai lesson, fictional data disclosure, cash/holding/P&L transitions, resumed state, concurrent revision conflicts, transactional rollback, reset isolation, the reflection question, API failure without fabricated balances, and preserving a manually selected lesson during a delayed load. Its tables are separate from watchlists and market history. See [beginner learning mode](beginner-learning.md).

The home-page discovery extension adds two PostgreSQL/HTTP scenarios and four browser scenarios per device. These check active supported profiles, category membership, source metadata, automotive follow/sync support, retained notes, the default home route, official source links, Tech/Automotive switching, the beginner CTA, saved follow state, chart navigation, sync retry, loading/API errors and 320px overflow. Screenshot review exposed a date-only value shifting back a day when formatted in UTC from Bangkok local midnight; a failing browser assertion reproduced it, and reuse of the existing calendar-date pipe preserves 19/11/2026 in Bangkok. The local app database was migrated through `003_automotive_symbols.sql` and seeded without deleting saved research. See [discovery catalog and sources](discovery.md).

After migration and seed, read-only smoke checks through the existing IPv4 web server returned HTTP 200 for API readiness, all eight featured profiles, the brand mark and favicon. The local API was started on port 3000 for continued use; the existing development web server was retained.

The requested 3D refresh was checked with `corepack pnpm lint`, `CI=true corepack pnpm build` and all 36 desktop/mobile browser flows. Screenshots cover the raised navigation/cards, recessed controls, CSS perspective illustration, lessons/practice and decorative candle depth. Additional read-only browser checks found no document overflow at 320, 393, 641, 650, 680, 768 or 1440px; reduced motion produced no button transform or transition, and dark-mode tokens were inspected. No backend behavior or dependencies changed. The IPv4 web server was restarted after it was found serving the old route bundle. See [3D visual refresh](ux-review.md#requested-3d-visual-refresh).

The initial sandbox Angular build aborted with persistent caching enabled. Disabling that cache with `CI=true` passed while retaining the same source, type checks, optimization and budgets. PostgreSQL/Docker and browser checks required local process/network access outside the restricted shell sandbox.

Live market assessment, brokerage behavior, public hosting, Safari/Firefox, and full Phases 2–4 are outside this validation. Calendar coverage is explicitly 2025–2028 and requires maintenance for future notices. The base implementation follows the supplied spec with the separately requested extensions.

On **2026-11-21**, the live trade panel was verified with a local Alpaca protocol simulator and the real browser-to-API WebSocket proxy. `corepack pnpm test` passed 19 tests, including local-origin rejection, invalid and out-of-order trades, cancellation, shared feed subscriptions and reconnect. The 15 PostgreSQL/HTTP tests and 40 desktop/mobile browser tests passed, along with lint, build and a redacted Gitleaks scan of current source files. The real Alpaca IEX endpoint completed a TLS WebSocket handshake without credentials. Authenticated market events and account entitlements require the user's Alpaca keys to verify.

## Personal investing MVP

Validated locally on 2026-12-01 with the existing Angular, NestJS, PostgreSQL and Playwright setup.

| Command | Result |
| --- | --- |
| `corepack pnpm db:up`, `corepack pnpm db:migrate` | Local database healthy and additive migration 004 applied |
| `corepack pnpm lint`, `CI=true corepack pnpm build` | Passed, including strict TypeScript and Angular templates |
| `corepack pnpm test` | 24 passed, covering negative DCA returns, risk completeness, NAV freshness, minimums, FX valuation and precision |
| `corepack pnpm test:integration` | 16 passed, including authorization, decimal writes, audit, atomic CSV rollback and import deduplication |
| `E2E_WEB_IPV6=1 corepack pnpm test:e2e` | 46 passed across desktop and mobile Chromium, including the existing stock, learning and live-trade flows |
| `docker compose --env-file .env -f deploy/docker-compose.yml config --quiet` | Passed |
| `git diff --check`, redacted Gitleaks scan of current source | Passed |

Browser flows verify the THB 500 screen, share-class differences, checked links, comparison overflow, assessment, manual SCB EASY entry, session revocation and a negative DCA scenario. Real purchases and automatic provider synchronization are outside these tests. The new local API and PostgreSQL returned ready, with seven SCBAM share classes and dated NAV snapshots. IPv4 port 4200 was occupied, so the web UI was served on the IPv6 loopback at `http://[::1]:4200/investing`.

## Financial Analysis Agent workflow

Validated on 2026-12-01. Lint, build and the migration passed. There were 29 unit tests, 17 PostgreSQL/HTTP tests and 48 Chromium browser tests across desktop and mobile. These include source gaps, stale and look-ahead scoring, filing import guards, decimal allocation costs and confirming the ledger is unchanged by a rebalance simulation. A local Postman simulation exercised the Alpaca adapter against HTTP 200 and 429 responses. The actual local API and research page passed a smoke check at 320px and 1280px. The local Alpaca configuration is disabled, so authenticated market data was not verified. Gitleaks found no secrets in the current source snapshot. See [research methods and sources](personal-investing.md#investment-research).
