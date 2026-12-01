# Personal investment workspace

## Architecture before the enhancement

Angular 18 uses standalone components and the same-origin development proxy. NestJS 10 uses a loopback HTTP API, Swagger, PostgreSQL 16 and ordered SQL migrations. The symbol master, watchlist, synthetic daily bars, Alpaca trade stream and saved learning exercise already work independently. The starting code had no LLM provider, real historical stock-price series, holdings ledger, fund feed or bank integration. Compose runs PostgreSQL locally. The app servers remain separate development processes.

## Implementation plan

1. Add sourced SCBAM share classes, an importable daily NAV series, fund comparison and coverage labels. Keep a separate asset classification for US stocks, US ETFs and Thai funds.
2. Add a scored personal questionnaire, a transparent THB 500 screener, fee-adjusted DCA projections, and a private manual THB/USD ledger with CSV and valuation history.
3. Reuse the screening results, source dates and portfolio exposure as structured inputs for future AI analysis. Confirm provider terms before adding an external fund feed.
4. Validate inputs, migrations, data freshness, ledger calculations and desktop/mobile workflows using the existing test tools.

## Using the workspace

Open **การลงทุน** from the existing home page. Fund search, comparison and DCA projections are available immediately. Unlock the local workspace to save a risk assessment, watch funds, record completed transactions and maintain price observations. Use the Thai / English language control in the investment navigation.

Existing installations can add the access key and apply the additive migration without replacing their PostgreSQL volume.

```sh
node deploy/init-env.mjs --investment-access
corepack pnpm db:up
corepack pnpm db:migrate
CI=true corepack pnpm dev
```

Open the ignored `.env` file locally to copy `INVESTMENT_ACCESS_KEY` to the unlock field. The key is independent of PostgreSQL and Alpaca. Switching between localhost, IPv4 and IPv6 creates separate browser sessions. Authenticated writes require a local Origin. The session cookie is HttpOnly and SameSite Strict, expires after eight hours and is revoked on lock or API restart. The server throttles unlock attempts and investment API traffic. Keep the developer servers on loopback. Private financial responses use `Cache-Control: no-store`. The PostgreSQL audit table records write types, counts and times. API logs omit credentials and record contents.

## Sources and data maintenance

| Share class | Documented platform | Factsheet | NAV observation |
| --- | --- | --- | --- |
| SCBMONEY(A) | SCB EASY | [Factsheet](https://www.scbam.com/funddoc/summary-prospectus/SCBMONEY%28A%29_SUM.pdf) | [Fund summary](https://www.scbam.com/funddoc/fund-summary-aimc/SCBMONEY%28A%29_FUNDSUM.pdf) |
| SCBFP | SCB EASY | [Factsheet](https://www.scbam.com/funddoc/summary-prospectus/SCBFP_SUM.pdf) | [Fund summary](https://www.scbam.com/funddoc/fund-summary-aimc/SCBFP_FUNDSUM.pdf) |
| SCBGINA | SCB EASY | [Factsheet](https://www.scbam.com/funddoc/summary-prospectus/SCBGINA_SUM.pdf) | [Fund summary](https://www.scbam.com/funddoc/fund-summary-aimc/SCBGINA_FUNDSUM.pdf) |
| SCBS&P500A | SCB EASY | [Factsheet](https://www.scbam.com/funddoc/summary-prospectus/SCBSP500A_SUM.pdf) | [Fund summary](https://www.scbam.com/funddoc/fund-summary-aimc/SCBSP500A_FUNDSUM.pdf) |
| SCBS&P500E | SCBAM Fund Click | [Factsheet](https://www.scbam.com/funddoc/summary-prospectus/SCBSP500E_SUM.pdf) | [Fund summary](https://www.scbam.com/funddoc/fund-summary-aimc/SCBSP500E_FUNDSUM.pdf) |
| SCBWORLD(A) | SCB EASY | [Factsheet](https://www.scbam.com/funddoc/summary-prospectus/SCBWORLD%28A%29_SUM.pdf) | [Fund summary](https://www.scbam.com/funddoc/fund-summary-aimc/SCBWORLD%28A%29_FUNDSUM.pdf) |
| SCBGEQA | SCB EASY | [Factsheet](https://www.scbam.com/funddoc/summary-prospectus/SCBGEQA_SUM.pdf) | [Fund summary](https://www.scbam.com/funddoc/fund-summary-aimc/SCBGEQA_FUNDSUM.pdf) |

The catalog was checked on 2026-12-01 against October 2026 documents. The starting NAV observations are dated 2026-10-30. Source PDFs are maintained by SCBAM and can change at the same URL. The app stores dated factual fields for personal use and links to the files. Check the actual share-class code, current costs and order availability in the selected channel before placing an order. For purchases in the bank app, use the [official SCB EASY instructions](https://www.scb.co.th/th/personal-banking/investment/fund/how-to-buy-fund).

Management fees and total expenses are published annual percentages including VAT. Buy, redemption and transaction expenses are listed separately. Returns are the published share-class figures with lengths of one year and above annualized. Unknown values show as `N/A`. Source-linked overlap labels identify shared indices, master funds, holdings or categories where the documents support them. They do not measure the total percentage of shared holdings.

`ManualFundDataProvider` reads the bundled snapshots and PostgreSQL imports. **Settings** accepts a single observation or a JSON array of up to 200 observations per request. Use a positive decimal string and the observation date in Bangkok. For US equities and ETFs, enter an observed market price in USD. Enter USD/THB as baht per dollar. Provide an HTTPS URL on an approved financial domain. The server validates and stores the URL without fetching it. Content imported by the user is identified separately from the bundled SCBAM snapshot. Re-importing the same code, day, value and URL is a no-op. A changed value or URL for an existing code and date updates the observation and creates an audit event.

```json
[
  {
    "code": "SCBFP",
    "date": "2026-10-30",
    "price": "13.9051",
    "sourceUrl": "https://www.scbam.com/funddoc/fund-summary-aimc/SCBFP_FUNDSUM.pdf"
  }
]
```

A price older than seven calendar days is labelled stale. No fixture or Alpaca trade is used to fill missing fund NAV or portfolio valuations. The [SEC Developer Portal](https://api-portal.sec.or.th/) documents daily NAV APIs and a published limit of 3,000 calls per 300 seconds. API use requires subscribing to the relevant product for a key. The MVP uses manual data with provenance and requires no paid provider. Review [SEC subscription instructions](https://api-portal.sec.or.th/UserManual), [API changes](https://api-portal.sec.or.th/changes) and [SCBAM terms](https://www.scbam.com/terms) before adding automated feeds, redistributing datasets or caching full documents.

## Calculations

- **Risk** uses nine scored answers for up to 36 points. Monthly budget is independent of risk tolerance. TradePilot caps the score-derived tier for short horizons, limited financial capacity, lack of reserves, immediate liquidity needs or zero loss tolerance. The result is an internal screening profile. The 1–8 labels on funds are official SCBAM classifications.
- **Screening** checks both initial and applicable subsequent minimums, the documented platform, risk cap and redemption settlement. Additional conservative rules apply to short horizons and capital-preservation objectives. The screen explains why a row is excluded. Stale or missing NAV is shown separately because minimum investment and price freshness answer different questions.
- **DCA** converts the assumed annual gross return and fee into a monthly growth factor using `((1 + return) × (1 − fee))^(1/12)`. Month zero is the initial deposit. Recurring deposits enter at month end. The pessimistic and optimistic rates vary by five percentage points around the base, with a floor of −99%. Inflation-adjusted values use the annual inflation assumption compounded monthly.
- **Portfolio** uses weighted-average cost, Decimal.js, PostgreSQL `NUMERIC(24,8)` and decimal strings at the API boundary. Use confirmed net cash amounts. Employer/bank/other external transfers are not executed by TradePilot. External buys add contributions and external redemptions or dividends count as payouts. Cash-funded trades affect tracked cash. Deposits and withdrawals affect both cash and contributions. Enter USD trade FX at the transaction date. Valuation uses recent dated position marks and FX. In the absence of either, aggregate valuation and unrealized P&L show `N/A`. Currency allocation reflects trading currency. It does not infer underlying exposure from the trading currency of a fund.
- **Performance** uses dated end-of-day observations with an end-of-day cash-flow assumption. Flow-adjusted index and drawdown require a usable sequence of valuation dates. XIRR requires at least 30 days, an initial contribution, data for the final valuation, and an unambiguous sign pattern in the net flows. It returns `N/A` when these conditions are absent or the rate is outside the solver range.
- **CSV** import uses the app's exported ten-column header and up to 200 data rows per batch. Dates and fields are validated server-side. Imports are atomic, and the canonical row is used to skip duplicate entries. Use a distinct reference for distinct fills with otherwise identical fields. Reference permits ASCII letters, digits, periods, underscores and hyphens and must begin with a letter or digit. Same-day records follow save order. For a ledger with more than 200 rows, copy sequential batches with the same header. Reference stores a personal transaction reference only.

## API

See the generated [local OpenAPI documentation](http://127.0.0.1:3000/api/docs) and the shared response contracts in [investments.ts](../packages/shared-types/src/investments.ts). All routes below use the prefix `/api/investments`. Escape share-class codes in path components, for example `SCBS%26P500E`. Amounts, prices, rates and units are strings. Integer risk, horizon and liquidity inputs are JSON numbers.

| Method and path | Purpose |
| --- | --- |
| GET `/funds`, `/funds/:code` | Fund catalog, dated NAV and up to 400 historical points in detail |
| GET `/assets` | Fund classes, existing stock master, and [IVV ETF](https://www.ishares.com/us/products/239726/ishares-core-sp-500-etf) |
| POST `/screen`, `/dca` | Eligibility rules and hypothetical projection |
| GET, POST, DELETE `/session` | Check, unlock and lock |
| GET `/watchlist`, PUT or DELETE `/watchlist/:code` | Personal fund watchlist |
| GET, PUT `/profile` | Read or calculate and save risk assessment |
| POST `/prices` | Import a validated source-linked batch in `{ rows: [...] }` |
| GET `/portfolio` | Holdings, valuations, cash, transactions and performance |
| POST `/transactions` | Append one completed transaction |
| POST `/transactions/import`, GET `/transactions/export` | Import `{ csv: "..." }` and download CSV |

Personal routes require the investment session. API errors use the existing `{ code, message, retryAfterSeconds? }` response. The Express body cap also applies to imports.

## Migration and remaining work

Migration `004_personal_investing.sql` adds five tables with a price key per observation day and a duplicate fingerprint plus chronological index for transactions. It runs in the existing migration transaction with a checksum and touches neither the stock database tables nor the learning records. A failed migration rolls back automatically. For an application rollback, use the previous code and retain the additive tables so personal data can be recovered. To restore the database itself, use a pre-migration backup. Export ledger and observation data before any deliberate schema removal.

The fund screen and research reports use sourced, rule-based explanations. A future phase can use these structured reasons, typed facts, date fields and portfolio data for a schema-validated LLM, factsheet extraction, news and a journal. These features require additional provider and prompt-safety work. Automatic fund and FX synchronization, live historical stock prices and production deployment are also future work. Current NAV history depends on the snapshots and observations present locally. TradePilot remains a personal research and recording tool. All purchases, sales and money transfers take place outside it.

## Investment research

Open **วิเคราะห์ / Research** from the investment navigation, a stock detail page, or a fund card. The workflow follows the [Financial Analysis Agent skill](https://github.com/qodex-ai/ai-agent-skills/tree/main/skills/financial-analysis-agent) using local, deterministic calculations. Research separates market evidence, financial statements, risk, suitability and portfolio planning.

### Prices and market context

- The research API reads up to one year of completed U.S. sessions from the existing exchange calendar. When the Alpaca key is configured it requests [split-adjusted daily bars](https://docs.alpaca.markets/us/reference/stockbarsingle-1) using the same IEX or SIP feed setting as the trade panel. It caches successful requests for five minutes and backs off for 30 seconds after an unsuccessful request. A request times out after four seconds. Research never imports provider prices into the portfolio ledger.
- **Settings** can supply daily closing prices with source links, using the existing price import. Enter same-basis, split-adjusted closes for technical comparisons. If the two series differ, the most recent completed series wins, with Alpaca preferred on equal dates. Series are never spliced. The latest contiguous window stops at a missing trading session. Fixture candles and individual live trades do not participate in the calculations.
- Fund research uses official factsheet information and dated NAV observations. Statistical returns use the last observation in each completed calendar week and stop at a missing week. The latest NAV and the date of official factsheet figures remain visible independently.
- Market context displays 20-session price changes and sample volatility for [IVV](https://www.ishares.com/us/products/239726/ishares-core-sp-500-etf), [XLK and XLY](https://www.ssga.com/us/en/individual/capabilities/equities/sector-investing/sector-and-industry-etfs). XLY represents consumer discretionary, including sectors beyond automotive. Each row carries its own source and date.

### Fundamentals

The initial AAPL annual snapshot is from the [SEC 10-K](https://www.sec.gov/Archives/edgar/data/320193/000032019326000026/aapl-20260926.htm) and was cross-checked against [Apple's annual figures](https://www.apple.com/newsroom/pdfs/fy2026q4/FY26_Q4_Consolidated_Financial_Statements.pdf). Use the locked workspace's **Settings → Import a US stock filing** form to add other companies or newer annual periods. A source link identifies the reviewed document. Manual imports require the direct U.S. SEC EDGAR HTTPS URL. Financial data are entered by the user and do not trigger parsing or scraping of the filing. Newer filings take priority. An identical import is a no-op.

```json
{
  "code": "AAPL",
  "periodEnd": "2026-09-26",
  "filedOn": "2026-11-03",
  "sourceUrl": "https://www.sec.gov/Archives/edgar/data/320193/000032019326000026/aapl-20260926.htm",
  "values": {
    "revenue": "478834",
    "netIncome": "132175",
    "operatingCashFlow": "145097",
    "capex": "9041",
    "dilutedEps": "8.98"
  }
}
```

This small example contains only some of the accepted fields. All values must be decimal strings. Use millions of USD for amounts, millions of shares for `shares`, and USD per share for `dilutedEps`, `previousEps` and `dividendPerShare`. Supported names also include `grossProfit`, `operatingIncome`, `assets`, `previousAssets`, `equity`, `previousEquity`, `currentAssets`, `currentLiabilities`, `inventory` and `debt`. Use comparable annual periods and split bases. Book value and sales multiples use fiscal-period shares as a market-cap approximation. EPS growth, PEG and dividend yield are historical. Price-dependent ratios require a current close on or after filing and a fiscal year end at most 460 days old. Missing fields and invalid denominators produce `N/A`.

### Reading the analysis

- **Technical** displays SMA 20/50/200, 14-session Wilder RSI, the 20-session closing range and the 20-session return. The range uses closes and describes historical support and resistance. Prices exclude dividends. A flat RSI window reads 50.
- **Risk** shows sample annualized volatility, historical one-period 95% VaR, Sharpe and observed drawdown where supported. Stock estimates need at least 60 daily returns and use 252 periods per year. Fund and portfolio estimates need at least 40 weekly returns and use 52 periods. The risk-free rate is assumed to be zero. VaR reports an estimated positive loss based on the nearest-rank lower 5% historical return. Losses can exceed it. Portfolio risk uses the flow-adjusted index when its recent weekly history is sufficient.
- **Evidence score** combines the sign of SMA20 minus SMA50 (±2), net margin (±1) and free cash flow (±1). Positive begins at +3 and negative at −3. It requires 50 continuous closes through the latest completed session, a current annual filing available by the close date, and usable earnings and cash-flow inputs. It is a descriptive research signal with no probability or target price. Stock company ratios do not apply to fund NAV or ETFs. Use the fund budget screen for suitability separately.
- **Portfolio simulation** accepts target weights for every held asset and cash, totaling 100%. Estimated fees apply to absolute noncash changes. The user can reserve a separate amount for taxes. Target holdings are rounded down to satang and the residual goes to cash. The tool checks cash after estimated fees and tax reserve. The proposal uses the portfolio valuation under the existing freshness rules. Suitability, spreads, venue minimums, taxes due and execution are outside this arithmetic. Users place orders themselves in their investment platform.

| API | Purpose |
| --- | --- |
| GET `/api/investments/research/:code` | Research for a supported company, ETF, or Thai fund |
| GET `/api/investments/research/market` | ETF proxies with dates and sources |
| POST `/api/investments/research/filings` | Private sourced annual statement import |
| POST `/api/investments/portfolio/rebalance` | Private fee- and reserve-aware allocation simulation |

Migration `005_research_filings.sql` adds only the annual filing table. Real-time macro and sector-wide feeds, automated filing synchronization and LLM text generation remain outside this implementation. Alpaca history is optional and requires the configured account's feed entitlement.
