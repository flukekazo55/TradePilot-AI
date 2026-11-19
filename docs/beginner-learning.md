# Beginner learning mode

The user requested basic stock education followed by virtual-money practice, with Thai explanations and English financial terms. `/learn` is available from the main navigation and the beginner link on `/home`, which now introduces Tech and Automotive companies. The existing watchlist/chart features remain available as the next practice step.

## What the learner does

1. Read a short lesson explaining shares, purchase cost, cash, position value and possible losses.
2. Start with **$1,000 virtual USD** and a fictional **DEMO** company. Buy at most one share, advance one scripted day, and sell it. Cash, equity and realized/unrealized P&L update from the API. Refreshing resumes the saved practice state.
3. Review why a scripted outcome cannot establish how the real market is doing, whether a real stock should be bought, or whether future trading will be profitable. The review includes a knowledge check and links to primary investor-education sources.

The first price is $100 and the second is $95, deliberately showing a loss rather than rewarding every action. Future scripted prices are omitted from the response until that day is reached. This is an arithmetic/terminology lesson with six scripted days, not a simulation of market probabilities or execution quality. It has no confidence score, trading recommendation, skill ranking or real-money action.

## Price and market truth

- The home page explicitly says the real market cannot currently be assessed: all app prices are invented. `Up to date` describes fixture ingestion, not a buy signal.
- The learning API always returns `scenario.fictional: true`, `scenario.currency: "USD"`, and `liveMarketAssessment: "UNAVAILABLE"`.
- Watchlist and chart pages also identify their prices as fixture data in plain Thai.
- Scenario fills are immediate at the current scripted price. Fees and slippage are zero; taxes, dividends and FX are excluded. These assumptions are shown in the exercise. Real execution may differ substantially.
- The exercise does not validate a strategy or assess readiness for real trading. The review describes the need for verified real data, an appropriate horizon and risk tolerance, a plan, and actual trading costs.

## API and persistence

| Method | Endpoint | Behavior |
| --- | --- | --- |
| GET | `/api/learning/practice` | Consistent account/history snapshot, available actions and observed prices |
| POST | `/api/learning/practice/actions` | Body: `{ "action": "BUY", "expectedRevision": 0 }`; actions are `BUY`, `SELL`, `NEXT_DAY`, `RESET` |

`002_learning_practice.sql` adds a dedicated single-user account and lesson trade table; it does not modify watchlist or market-data rows. Cash, entry prices and realized P&L use PostgreSQL `NUMERIC`; API decimals are strings. Calculations use `decimal.js` on the server. The frontend formats values without duplicating financial calculations.

An action locks the account row, checks the expected revision, updates the balance and records the fill in one transaction. A stale request receives `409 PRACTICE_STATE_CHANGED`; the UI requires a reload before another action. A failed fill insert rolls back the balance update. GET uses a read-only repeatable-read transaction so account and recent trades share one snapshot.

Reset requires an explicit UI confirmation, increments the revision, restores the original scenario/cash, and deletes only this lesson's history. Old revisions cannot be replayed after reset. The response includes the latest 20 fills. This deliberately supports one position of exactly one share; it does not implement partial fills or production lot accounting.

## Verification

- Unit tests cover initial state/provenance, cash-to-holding exchange, unrealized versus realized loss, accumulated exact results, unavailable actions, and reset revision behavior.
- Real PostgreSQL/HTTP tests cover migrations, DTO boundaries, saved state across GETs, competing requests with the same revision, reset isolation, and rollback when fill insertion fails.
- Browser tests cover the full Thai learning flow on desktop/mobile, retained state after refresh, real-market limitation copy, the reflection question, stale revision recovery, reset confirmation, API failure without fabricated balances, manual lesson selection during a delayed load, and a 320px viewport.
- Browser tests use their own test database schemas. The local development server can remain open while tests use IPv6 loopback.

## Educational sources

Content is paraphrased for beginners; the app is not endorsed by these organizations.

- [Investor.gov: stocks and their risks](https://www.investor.gov/introduction-investing/investing-basics/investment-products/stocks).
- [Investor.gov: asset allocation and diversification](https://www.investor.gov/introduction-investing/getting-started/asset-allocation).
- [Investor.gov: understanding order types](https://www.investor.gov/introduction-investing/general-resources/news-alerts/alerts-bulletins/investor-bulletins-14).

Live market data/assessment, real-symbol paper trading, broker integration, strategy validation and personalized financial recommendations are not implemented.
