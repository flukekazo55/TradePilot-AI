import type { FundFacts, InvestmentAsset } from '@tradepilot/shared-types';
import { calendarDate, sourceUrl, unsigned } from './inputs';

const common = {
  type: 'THAI_FUND', market: 'TH', currency: 'THB',
  manager: 'SCB Asset Management (SCBAM)',
  factsAsOf: '2026-10-31', checkedOn: '2026-12-01',
} as const;

type ShareClass = Omit<FundFacts, keyof typeof common | 'factsheetUrl' | 'sourceUrl'>;
function shareClass(pdf: string, info: ShareClass): FundFacts {
  for (const value of [info.initialMinimum, info.subsequentMinimum]) {
    if (value !== null) unsigned(value, 'Fund minimum');
  }
  return {
    ...common, ...info,
    factsheetUrl: sourceUrl(`https://www.scbam.com/funddoc/summary-prospectus/${pdf}_SUM.pdf`),
    sourceUrl: sourceUrl(`https://www.scbam.com/fund?code=${encodeURIComponent(info.code)}`),
  };
}

const sp500 = {
  category: 'INDEX', risk: 6, initialMinimum: '1', subsequentMinimum: '1', settlementDays: 2,
  exposure: ['S&P 500', 'IVV', 'NVDA', 'AAPL', 'MSFT', 'AMZN', 'GOOGL'],
  policy: 'ลงทุนผ่าน iShares Core S&P 500 ETF เพื่อให้ผลตอบแทนเคลื่อนไหวตามหุ้นขนาดใหญ่ในสหรัฐฯ',
  policyEn: 'Tracks large-cap US equities through the iShares Core S&P 500 ETF.',
  benchmark: 'Master fund returns in THB with 95% hedged / 5% unhedged benchmark weights',
  currencyExposure: 'USD (underlying assets)',
  hedge: '95–105% of foreign-currency exposure',
  transactionFee: '0.03',
} as const;
const sp500Fields = { ...sp500, exposure: [...sp500.exposure] };

export const scbamFunds: readonly FundFacts[] = [
  shareClass('SCBMONEY%28A%29', {
    code: 'SCBMONEY(A)', name: 'ไทยพาณิชย์ ตราสารตลาดเงิน (สะสมมูลค่า)', nameEn: 'SCB Money Market Fund (Accumulation)',
    category: 'MONEY_MARKET', risk: 1, platforms: ['SCB_EASY'], exposure: ['Thai bonds'],
    policy: 'ลงทุนในเงินฝากและตราสารหนี้ระยะสั้นในไทย อายุเฉลี่ยของพอร์ตไม่เกิน 92 วัน',
    policyEn: 'Invests in Thai deposits and short-term debt with portfolio duration capped at 92 days.',
    initialMinimum: '1000', subsequentMinimum: '1000', settlementDays: 1,
    benchmark: 'Thai short-term bonds, commercial paper and after-tax deposit rates',
    managementFee: '0.214', expenseRatio: '0.30305107', subscriptionFee: '0', redemptionFee: '0', transactionFee: null,
    currencyExposure: 'THB', hedge: 'Domestic exposure', drawdown: null,
    returns: { '3M': '0.19', '6M': '0.38', '1Y': '0.87' },
  }),
  shareClass('SCBFP', {
    code: 'SCBFP', name: 'ไทยพาณิชย์ ตราสารหนี้ พลัส (สะสมมูลค่า)', nameEn: 'SCB Fixed Income Plus Fund (Accumulation)',
    category: 'FIXED_INCOME', risk: 4, platforms: ['SCB_EASY'], exposure: ['Thai bonds'],
    policy: 'ลงทุนในเงินฝากและตราสารหนี้ในไทยและต่างประเทศ โดยลงทุนต่างประเทศเฉลี่ยไม่เกิน 20%',
    policyEn: 'Invests in deposits and debt securities, with foreign investments averaging up to 20%.',
    initialMinimum: '1', subsequentMinimum: '1', settlementDays: 2,
    benchmark: 'Thai short-term government bonds 30%, ThaiBMA 1–3Y government bonds 50%, ThaiBMA A- and above 1–3Y corporate bonds 20%',
    managementFee: '0.371825', expenseRatio: '0.47037955', subscriptionFee: '0', redemptionFee: '0', transactionFee: '0',
    currencyExposure: 'THB and foreign bonds', hedge: 'Fully hedged policy', drawdown: '-2.15',
    returns: { '3M': '0.32', '6M': '0.80', '1Y': '0.84', '3Y': '2.35', '5Y': '1.53' },
  }),
  shareClass('SCBGINA', {
    code: 'SCBGINA', name: 'ไทยพาณิชย์ โกลบอลอินคัม (สะสมมูลค่า)', nameEn: 'SCB Global Income Fund (Accumulation)',
    category: 'MIXED', risk: 5, platforms: ['SCB_EASY'], exposure: ['DWS Multi Opportunities'],
    policy: 'ลงทุนผ่าน DWS Multi Opportunities ซึ่งกระจายไปยังหุ้น ตราสารหนี้ และสินทรัพย์อื่น',
    policyEn: 'Invests in equities, bonds and other assets through DWS Multi Opportunities.',
    initialMinimum: '1000', subsequentMinimum: '1000', settlementDays: 4,
    benchmark: null, managementFee: '1.28828', expenseRatio: '1.40511812', subscriptionFee: '1.605', redemptionFee: '0', transactionFee: '0',
    currencyExposure: 'Global (multi-currency)', hedge: 'Discretionary FX hedging', drawdown: '-11.94',
    returns: { '3M': '0.50', '6M': '2.56', '1Y': '4.72', '3Y': '6.97', '5Y': '2.56' },
  }),
  shareClass('SCBWORLD%28A%29', {
    code: 'SCBWORLD(A)', name: 'ไทยพาณิชย์ ดัชนีหุ้นโลก (สะสมมูลค่า)', nameEn: 'SCB World Equity Index Fund (Accumulation)',
    category: 'GLOBAL_EQUITY', risk: 6, platforms: ['SCB_EASY'], exposure: ['MSCI World', 'NVDA', 'AAPL', 'MSFT', 'AMZN', 'GOOGL'],
    policy: 'ลงทุนผ่าน iShares MSCI World ETF เพื่อรับผลตอบแทนจากหุ้นในประเทศพัฒนาแล้ว',
    policyEn: 'Tracks developed-market equities through the iShares MSCI World ETF.',
    initialMinimum: '1', subsequentMinimum: '1', settlementDays: 2,
    benchmark: 'MSCI World exposure, see factsheet for FX adjustment',
    managementFee: '1.00', expenseRatio: '1.10001795', subscriptionFee: '0.50', redemptionFee: '0', transactionFee: '0.03',
    currencyExposure: 'USD (master fund), multi-currency holdings', hedge: '95–105% of foreign-currency exposure', drawdown: '-26.51',
    returns: { '3M': '-0.42', '6M': '2.57', '1Y': '7.65', '3Y': '16.81' },
  }),
  shareClass('SCBGEQA', {
    code: 'SCBGEQA', name: 'ไทยพาณิชย์ โกลบอล อิควิตี้ (สะสมมูลค่า)', nameEn: 'SCB Global Equity Fund (Accumulation)',
    category: 'EQUITY', risk: 6, platforms: ['SCB_EASY'], exposure: ['Veritas Global Focus', 'MSFT'],
    policy: 'ลงทุนในหุ้นทั่วโลกผ่าน Veritas Global Focus ซึ่งบริหารเชิงรุก',
    policyEn: 'Invests in global equities through the actively managed Veritas Global Focus Fund.',
    initialMinimum: '1000', subsequentMinimum: '1000', settlementDays: 6,
    benchmark: 'Bloomberg Developed Markets Large & Mid Cap Net Return Index, 95% hedged / 5% unhedged THB weights',
    managementFee: '1.605', expenseRatio: '1.72300648', subscriptionFee: '0.535', redemptionFee: '0', transactionFee: '0',
    currencyExposure: 'USD (master fund), multi-currency holdings', hedge: '95–105% of foreign-currency exposure', drawdown: '-27.46',
    returns: { '3M': '2.30', '6M': '8.42', '1Y': '0.99', '3Y': '7.53', '5Y': '-0.19' },
  }),
  shareClass('SCBSP500A', {
    ...sp500Fields, code: 'SCBS&P500A', name: 'ไทยพาณิชย์หุ้นยูเอส (สะสมมูลค่า)', nameEn: 'SCB US Equity Fund (Accumulation)',
    platforms: ['SCB_EASY'], managementFee: '1.00', expenseRatio: '1.10539122', subscriptionFee: '0.50', redemptionFee: '0',
    drawdown: '-25.20', returns: { '3M': '0.36', '6M': '3.54', '1Y': '7.66', '3Y': '17.69', '5Y': '7.51' },
  }),
  shareClass('SCBSP500E', {
    ...sp500Fields, code: 'SCBS&P500E', name: 'ไทยพาณิชย์หุ้นยูเอส (ช่องทางอิเล็กทรอนิกส์)', nameEn: 'SCB US Equity Fund (E-channel)',
    platforms: ['FUND_CLICK'], managementFee: '0', expenseRatio: '0.10539122', subscriptionFee: '0', redemptionFee: '0.107',
    drawdown: '-24.61', returns: { '3M': '0.61', '6M': '4.07', '1Y': '8.74', '3Y': '18.87', '5Y': '8.59' },
  }),
];

export const usEtfs: InvestmentAsset[] = [
  { code: 'IVV', name: 'iShares Core S&P 500 ETF', nameEn: 'iShares Core S&P 500 ETF',
    market: 'NYSE_ARCA', currency: 'USD', type: 'US_ETF', category: 'ETF', exposure: [...sp500.exposure] },
  { code: 'XLK', name: 'Technology Select Sector SPDR ETF', nameEn: 'Technology Select Sector SPDR ETF',
    market: 'NYSE_ARCA', currency: 'USD', type: 'US_ETF', category: 'ETF', exposure: ['US technology'] },
  { code: 'XLY', name: 'Consumer Discretionary Select Sector SPDR ETF', nameEn: 'Consumer Discretionary Select Sector SPDR ETF',
    market: 'NYSE_ARCA', currency: 'USD', type: 'US_ETF', category: 'ETF', exposure: ['US consumer discretionary'] },
];

export interface ManualObservation {
  code: string;
  date: string;
  price: string;
  sourceUrl: string;
}

export const USD_THB = 'USD/THB';
export const catalogSnapshots: ManualObservation[] = [
  ['SCBMONEY(A)', 'SCBMONEY%28A%29', '10.4075'],
  ['SCBFP', 'SCBFP', '13.9051'],
  ['SCBGINA', 'SCBGINA', '12.3596'],
  ['SCBWORLD(A)', 'SCBWORLD%28A%29', '13.7816'],
  ['SCBGEQA', 'SCBGEQA', '19.9545'],
  ['SCBS&P500A', 'SCBSP500A', '38.0512'],
  ['SCBS&P500E', 'SCBSP500E', '43.7467'],
].map(([code, pdf, price]) => ({
  code, date: '2026-10-30', price,
  sourceUrl: `https://www.scbam.com/funddoc/fund-summary-aimc/${pdf}_FUNDSUM.pdf`,
}));

export function validateObservation(row: ManualObservation): ManualObservation {
  return { code: row.code, date: calendarDate(row.date), price: unsigned(row.price, 'Price or exchange rate').toString(),
    sourceUrl: sourceUrl(row.sourceUrl) };
}
