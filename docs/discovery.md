# Beginner company discovery

`/` opens `/home`. The Thai home page groups eight companies into Tech and Automotive, matching the user's interests. Each company has a plain-language business description, a question to guide further study, an official investor-relations link and the manual verification date. The list is editorial and static, not an AI score, suitability assessment, performance ranking or current buy recommendation. The date describes company-profile review, never quote freshness. All in-app price charts remain synthetic fixtures.

`GET /api/symbols/featured` joins the editorial profiles with the active symbol master. Unsupported or inactive symbols are omitted. The frontend obtains saved Watchlist state before enabling company actions. Following a company uses the existing idempotent Watchlist PUT with no notes field, then syncs its fixture history. Sync errors retain the saved company and offer retry; already-followed companies link directly to their charts. The fictional `/learn` exercise remains separate from these real-company profiles.

Migration `003_automotive_symbols.sql` adds F, GM and TM without deleting watchlists, notes or bars; the seed supports 15 companies. Existing migration checksums are unchanged.

Sources checked **2026-11-19**:

| Symbol | Company / instrument | Official sources |
| --- | --- | --- |
| AAPL | Apple | [Investor relations](https://investor.apple.com/), [listing FAQ](https://investor.apple.com/investor-relations/faq/default.aspx) |
| MSFT | Microsoft | [Investor relations](https://www.microsoft.com/en-us/investor/default) |
| NVDA | NVIDIA | [Investor relations](https://investor.nvidia.com/), [listing FAQ](https://investor.nvidia.com/investor-resources/faqs/) |
| AMD | Advanced Micro Devices | [Investor relations](https://ir.amd.com/) |
| TSLA | Tesla | [Investor relations and disclosures](https://ir.tesla.com/) |
| F | Ford Motor Company | [NYSE: F stock information](https://shareholder.ford.com/Information/stock/), [2025 annual report](https://www.sec.gov/Archives/edgar/data/37996/000003799626000015/f-20251231.htm) |
| GM | General Motors Company | [Investor relations](https://investor.gm.com/), [SEC registration for Nasdaq transfer](https://www.sec.gov/Archives/edgar/data/1467858/000119312526463457/d159065d8a12b.htm) |
| TM | Toyota Motor Corporation, US ADR | [Investor relations](https://global.toyota/en/ir/), [listing FAQ](https://global.toyota/en/faq/), [2026 Form 20-F](https://global.toyota/pages/global_toyota/ir/library/sec/20-F_202603_final.pdf) |

GM's November 16, 2026 SEC registration states that Nasdaq trading was expected to start November 17, 2026, retaining the GM ticker. The master uses NASDAQ as of this review rather than the older NYSE listing. Recheck exchange notices when maintaining the catalog. TM is a US depositary instrument, not a direct purchase of Japan-listed 7203; its card calls out ADR fees and currency risk without assuming a fixed ADR ratio.

When editing the catalog, verify primary company disclosures, the current exchange and the instrument, update the review date only after checking, and keep business descriptions separate from synthetic market data. Adding an editorial profile alone must not make an unsupported symbol actionable.
