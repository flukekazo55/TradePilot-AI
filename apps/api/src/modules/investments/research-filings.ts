import type { FilingInput, FundamentalField } from '@tradepilot/shared-types';
import { Money, calendarDate, invalid, sourceUrl } from './inputs';
import type { ResearchFiling } from './research-metrics';

export const appleFiling: ResearchFiling = {
  code: 'AAPL', periodEnd: '2026-09-26', filedOn: '2026-11-03', origin: 'SEC_SNAPSHOT',
  sourceUrl: 'https://www.sec.gov/Archives/edgar/data/320193/000032019326000026/aapl-20260926.htm',
  sources: [
    'https://www.sec.gov/Archives/edgar/data/320193/000032019326000026/aapl-20260926.htm',
    'https://www.apple.com/newsroom/pdfs/fy2026q4/FY26_Q4_Consolidated_Financial_Statements.pdf',
  ],
  values: {
    revenue: '478834', grossProfit: '233602', operatingIncome: '158063', netIncome: '132175',
    assets: '404548', previousAssets: '359241', equity: '112093', previousEquity: '73733',
    currentAssets: '173857', currentLiabilities: '169915', inventory: '14541', debt: '80111',
    operatingCashFlow: '145097', capex: '9041', dilutedEps: '8.98', previousEps: '7.46',
    shares: '14532.259', dividendPerShare: '1.06',
  },
};

const fields = new Set<FundamentalField>(Object.keys(appleFiling.values) as FundamentalField[]);
const signedFields = new Set<FundamentalField>([
  'grossProfit', 'operatingIncome', 'netIncome', 'equity', 'previousEquity', 'operatingCashFlow', 'dilutedEps', 'previousEps',
]);

export function validateFiling(input: FilingInput): FilingInput {
  const periodEnd = calendarDate(input.periodEnd);
  const filedOn = calendarDate(input.filedOn);
  if (periodEnd > filedOn) return invalid('The filing cannot precede the fiscal year end.');
  const link = sourceUrl(input.sourceUrl);
  const url = new URL(link);
  if (url.hostname !== 'www.sec.gov' || !/^\/Archives\/edgar\/data\/\d+\//i.test(url.pathname) || url.search || url.hash) {
    return invalid('Use the direct U.S. SEC EDGAR filing URL.');
  }
  const entries = Object.entries(input.values);
  if (entries.length === 0 || entries.length > fields.size) return invalid('Provide supported annual statement fields.');
  const values: FilingInput['values'] = {};
  for (const [key, raw] of entries) {
    const field = key as FundamentalField;
    if (!fields.has(field) || typeof raw !== 'string' || !/^-?\d{1,12}(\.\d{1,8})?$/.test(raw)) {
      return invalid('Annual statement values must be supported field names with decimal strings.');
    }
    const value = new Money(raw);
    if (!signedFields.has(field) && value.lt(0)) return invalid('Enter unsigned balance and expense amounts.');
    if (field === 'shares' && value.isZero()) return invalid('Outstanding shares must be positive.');
    values[field] = value.toFixed();
  }
  return { code: input.code, periodEnd, filedOn, sourceUrl: link, values };
}
