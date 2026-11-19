# UX review and redesign

Reviewed and implemented on **2026-11-19**. Goal: make the daily watchlist → prices → chart workflow clear, compact and usable on a phone.

The subsequently requested Thai beginner lesson and saved virtual-money exercise are documented separately in [beginner learning mode](beginner-learning.md). This review describes the preceding watchlist/chart redesign; current combined check totals are in [validation.md](validation.md).

The smaller approach was to retain Angular standalone components, the existing API and the current chart renderer, and improve task order and disclosure. No UI library, chart dependency, backend contract or additional product phase was added.

## Findings resolved

| Priority | Finding and consequence | Implemented change |
| --- | --- | --- |
| Major | The always-visible symbol catalog, three large counters and single-item sidebar competed with the watchlist. Finding the next action required scanning several sections. | Compact top navigation, inline counts, and an on-demand **Add symbol** dialog. The main list shows company, freshness, session and **Open chart**. Notes and removal live under **Notes & options**. |
| Major | Adding and syncing were separate actions, with no direct indication that newly added companies still needed data. | **Add & sync** saves the watchlist item then requests daily history. A failed sync preserves the added item, displays the error next to it and offers retry. |
| Major | Provenance occupied the space before the chart, and the old 600px minimum chart width clipped recent candles on phones. | Price and chart appear first; **Data details** remains available below. `ResizeObserver` lays out all candles and axis labels for the actual container width, including 320px viewports. |
| Major | Notes were bound directly to server-loaded rows; refresh could replace an unsaved edit. The same retry action was offered for different failures. | Separate in-memory note drafts survive status refresh, show **Unsaved changes**, and remain after save failure. Retry repeats save, removal or sync as appropriate. |
| Major | Formatting a date-only session string through Angular's UTC date pipe changed `2026-11-02` to November 1 in the Bangkok browser timezone. | A shared `sessionDate` pipe makes parsing UTC explicit. Watchlist dates, the closing-price date, selected-candle dates and axis labels retain the API session date. |
| Major | During initial dialog loading, tabbing past the last control moved focus into browser chrome. Chart inspection exposed every candle as a separate tab stop. | Dialog boundary handling wraps Tab/Shift+Tab, Escape closes it, and focus returns to the trigger. The chart is one tab stop with Left/Right/Home/End navigation and tap/hover support. |
| Minor | Selecting a common period required typing two dates; retrying a failed historical sync could be confused with updating the latest data. | **1M / 3M / 6M / 1Y** presets, an optional validated **Custom** form, and separate **Sync latest** / **Load this range** actions. Failed range syncs retry their original dates while retaining the existing chart. |

## Code paths checked

- [Watchlist actions](../apps/web/src/app/pages/watchlist/watchlist.component.ts#L99): `add()` → `ApiService.put()` → item appears → `ApiService.sync()` → refresh or contextual error. A sync error does not undo the saved watchlist item.
- [Draft handling](../apps/web/src/app/pages/watchlist/watchlist.component.ts#L127): loaded rows initialize only missing drafts; `save()` submits the draft and updates the saved note only on success. `retry()` repeats the failed action.
- [Period selection and sync](../apps/web/src/app/pages/symbol-detail/symbol-detail.component.ts#L73): period dates use the API's New York market date, enforce calendar bounds, preserve the displayed range during latest sync, and retain the failed request range for retry.
- [Chart layout and keyboard input](../apps/web/src/app/shared/candle-chart.component.ts#L129): container resize recalculates coordinates; Home/End and arrow keys select stored bars; destruction disconnects the observer.
- [Session dates](../apps/web/src/app/shared/session-date.pipe.ts#L5): date-only values receive an explicit UTC time before formatting. Full UTC ingestion/sync timestamps retain their existing timestamp formatting.
- [Navigation](../apps/web/src/app/app.component.ts#L48): route completion focuses the main region; router scroll restoration returns pages to a sensible position.

## Verification

- `CI=true corepack pnpm --filter @tradepilot/web build`: passed strict template checking and the production bundle budget.
- `corepack pnpm lint`: passed.
- `corepack pnpm test:e2e`: **18 passed**, nine desktop and nine mobile Chromium scenarios, explicitly using the `Asia/Bangkok` browser timezone.
- Coverage includes onboarding, add-and-sync, preserved history, saved/unsaved notes, load and provider failures, contextual retries, search cancellation, dialog focus and Escape, period selection, invalid date order, keyboard chart inspection, stale-data recovery and no document overflow at 320px.
- Desktop/mobile watchlist and chart screenshots were inspected. API and database tests from Phase 1 remain recorded in [validation.md](validation.md); this redesign changes only the frontend, browser tests and documentation.

These are heuristic review, visual inspection and functional checks. Real user sessions, screen-reader testing, Safari/Firefox and physical-device touch testing remain manual follow-up checks.

Verdict: ready for local use; the primary workflow and its recovery paths pass on desktop and mobile Chromium.

## Requested 3D visual refresh

The subsequent 3D request adds a shared tactile treatment across Home, Learn, Watchlist and Symbol detail: raised panels, beveled buttons with a pressed state, recessed inputs, dimensional badges, floating navigation, and matching lesson/account tiles. Surface, edge, light and shadow tokens have light/dark variants. Original brand artwork sits on a light backing in dark mode to preserve its navy details.

Home includes a CSS perspective illustration with an elevated platform, extruded bars and the supplied logo. It is labelled as an illustration rather than actual price data and is hidden from assistive technology. The chart adds decorative top/side faces within the available session spacing; original front-face OHLC coordinates, filled/outlined direction encoding, numeric readouts, keyboard inspection and the data table remain intact. Depth collapses when sessions are too dense to fit it.

Hover lift is limited to fine pointers. Reduced-motion preferences remove transitions and button movement; the 3D layout remains static. The work adds no graphics library, external images, backend contract or database change.

Validation: production build and lint passed, followed by all **36** desktop/mobile browser scenarios. Home, lesson, practice, Watchlist and chart screenshots were inspected. A read-only browser pass checked 320, 393, 641, 650, 680, 768 and 1440px layouts, full-width navigation targets, dark-mode rendering, reduced-motion behavior and absence of JavaScript errors. The stale local Angular server was restarted to serve the current source.
