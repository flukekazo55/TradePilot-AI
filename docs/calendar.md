# Exchange calendar

The fixture provider and freshness calculation use regular US equity sessions shared by the supported NASDAQ/NYSE symbols. The bundled schedule explicitly covers **2025-01-01 through 2028-12-31**. It does not project indefinite holidays from weekday rules. Queries and clocks outside coverage return `CALENDAR_OUT_OF_RANGE`.

Primary sources, checked 2026-11-19:

- [NYSE trading hours, 2026–2028 holidays and early closes](https://www.nyse.com/trade/hours-calendars).
- [NYSE announcement for 2025–2027](https://ir.theice.com/press/news-details/2024/NYSE-Group-Announces-2025-2026-and-2027-Holiday-and-Early-Closings-Calendar/default.aspx).
- [Exceptional NYSE closure on 2025-01-09](https://ir.theice.com/press/news-details/2024/The-New-York-Stock-Exchange-Will-Close-Markets-on-January-9-to-Honor-the-Passing-of-Former-President-Jimmy-Carter-on-National-Day-of-Mourning/default.aspx).
- [Nasdaq confirmation of the 2025-01-09 closure](https://www.nasdaqtrader.com/TraderNews.aspx?id=ETA2024-87).

Regular hours are 09:30–16:00 `America/New_York`. Designated early closes end at 13:00. `Intl.DateTimeFormat` supplies the date's actual DST offset; UTC is used for persistence. The closing instant is inclusive when selecting completed bars. Weekends, published holidays and the exceptional closure are excluded. In particular, 2027-12-31 remains open: NYSE does not observe Saturday 2028-01-01 on the preceding Friday.

The calendar does not track unannounced future emergency closures or trading halts. Update `apps/api/src/modules/market-data/exchange-calendar.ts` when exchange notices change, add regression cases, and extend `CALENDAR_TO` only after verifying both exchanges' published schedules. An exchange-specific live adapter must revalidate these assumptions. This bounded fixture calendar is unsuitable as an unattended live execution calendar.
