import { Injectable, signal } from '@angular/core';
import type { AssetCategory, FundOverview, InvestmentCurrency, InvestmentPlatform, RiskProfile, TransactionType } from '@tradepilot/shared-types';

const reasons: Record<string, [string, string]> = {
  MINIMUM_UNKNOWN: ['ยังยืนยันเงินขั้นต่ำไม่ได้', 'Minimum investment could not be verified'],
  INITIAL_BUDGET_TOO_LOW: ['งบเริ่มต้นต่ำกว่าขั้นต่ำ', 'Initial budget is below the minimum'],
  MONTHLY_BUDGET_TOO_LOW: ['งบรายเดือนต่ำกว่าขั้นต่ำครั้งถัดไป', 'Monthly budget is below the subsequent minimum'],
  RISK_ABOVE_LIMIT: ['ความเสี่ยงกองทุนเกินที่ตั้งไว้', 'Fund risk exceeds your limit'],
  PLATFORM_NOT_VERIFIED: ['เอกสารยังไม่ยืนยันช่องทางที่เลือก', 'Selected platform is absent from the verified factsheet'],
  LIQUIDITY_LIMIT: ['ระยะรับเงินขายคืนเกินที่รอได้ หรือยังไม่ทราบ', 'Settlement exceeds your limit or is unknown'],
  HIGH_RISK_SHORT_HORIZON: ['กฎคัดกรองสำหรับกองทุนหุ้นใช้ระยะอย่างน้อย 5 ปี', 'The equity fund screen uses a minimum five-year horizon'],
  PRESERVATION_MISMATCH: ['ความเสี่ยงสูงกว่าเงื่อนไขเป้าหมายรักษาเงินต้น', 'Risk exceeds the capital-preservation screen'],
  ACCUMULATING_CLASS: ['ชนิดนี้สะสมผลตอบแทนไว้ในกองทุน ไม่มีเงินปันผล', 'This class accumulates returns and pays no dividends'],
  LOWER_GROWTH_EXPOSURE: ['มีสัดส่วนสินทรัพย์เพื่อการเติบโตจำกัด', 'Limited exposure to growth assets'],
  EQUITY_DRAWDOWN: ['เมื่อหุ้นปรับลงแรง มูลค่าหน่วยอาจลดลงและใช้เวลาฟื้นตัว', 'An equity sell-off can reduce NAV and recovery can take time'],
  MULTI_ASSET_DOWNSIDE: ['หุ้น ตราสารหนี้ และค่าเงินอาจเคลื่อนไหวไปในทางเสียหายพร้อมกัน', 'Equities, bonds and FX can move against the fund simultaneously'],
  RATE_AND_CREDIT_RISK: ['ดอกเบี้ยขาขึ้นหรือเครดิตผู้ออกลดลงอาจกดมูลค่าตราสาร', 'Rising rates or worsening issuer credit can reduce bond values'],
  NAV_MISSING: ['ยังไม่มีข้อมูล NAV ที่ตรวจสอบได้', 'A sourced NAV observation is unavailable'],
  NAV_STALE: ['NAV ที่มีอยู่เก่ากว่า 7 วัน', 'Latest stored NAV is more than seven days old'],
  NO_EMERGENCY_SAVINGS: ['เงินสำรองฉุกเฉินมีจำกัด', 'Limited emergency savings'],
  NO_LOSS_TOLERANCE: ['คุณระบุว่ารับการขาดทุนไม่ได้', 'Your answers indicate no tolerance for a loss'],
  IMMEDIATE_LIQUIDITY: ['คุณต้องใช้เงินได้ทันที', 'You need immediate access to the money'],
  SHORT_HORIZON: ['ระยะลงทุนสั้น', 'Short investment horizon'],
  LIMITED_FINANCIAL_CAPACITY: ['รายได้หรือภาระการเงินจำกัดความสามารถรับความเสี่ยง', 'Income or obligations limit your ability to take risk'],
};

const categories: Record<AssetCategory, [string, string]> = {
  STOCK: ['หุ้นสหรัฐฯ', 'US stock'], ETF: ['ETF สหรัฐฯ', 'US ETF'],
  MONEY_MARKET: ['ตลาดเงิน', 'Money market'], FIXED_INCOME: ['ตราสารหนี้', 'Fixed income'],
  MIXED: ['กองทุนผสม', 'Mixed allocation'], EQUITY: ['หุ้น', 'Equity'],
  INDEX: ['กองทุนดัชนี', 'Index fund'], GLOBAL_EQUITY: ['หุ้นทั่วโลก', 'Global equity'],
};
const profiles: Record<RiskProfile, string> = {
  Conservative: 'ระมัดระวัง', 'Moderately Conservative': 'ค่อนข้างระมัดระวัง', Moderate: 'ปานกลาง',
  'Moderately Aggressive': 'รับความเสี่ยงค่อนข้างสูง', Aggressive: 'รับความเสี่ยงสูง',
};
const transactions: Record<TransactionType, [string, string]> = {
  BUY: ['ซื้อ', 'Buy'], SELL: ['ขาย', 'Sell'], DIVIDEND: ['เงินปันผล', 'Dividend'],
  DEPOSIT: ['ฝากเงิน', 'Deposit'], WITHDRAWAL: ['ถอนเงิน', 'Withdrawal'], FEE: ['ค่าธรรมเนียม', 'Fee'],
};

export const scbEasyGuide = 'https://www.scb.co.th/th/personal-banking/investment/fund/how-to-buy-fund';
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

@Injectable({ providedIn: 'root' })
export class InvestingUi {
  readonly language = signal(localStorage.getItem('tradepilot-investing-language') === 'en' ? 'en' : 'th');
  t(th: string, en: string): string { return this.language() === 'th' ? th : en; }
  setLanguage(value: string): void {
    const language = value === 'en' ? 'en' : 'th';
    this.language.set(language);
    localStorage.setItem('tradepilot-investing-language', language);
  }
  money(value: string | null | undefined, currency: InvestmentCurrency = 'THB', precision = 2): string {
    return value == null ? 'N/A' : new Intl.NumberFormat(this.language() === 'th' ? 'th-TH' : 'en-US', {
      style: 'currency', currency, maximumFractionDigits: precision,
    }).format(Number(value));
  }
  timestamp(value: string): string {
    return new Intl.DateTimeFormat(this.language() === 'th' ? 'th-TH' : 'en-GB', {
      timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'short',
    }).format(new Date(value));
  }
  percent(value: string | null | undefined): string { return value == null ? 'N/A' : `${value}%`; }
  pnl(value: string | null | undefined): string {
    if (value == null) return 'N/A';
    const label = Number(value) > 0 ? this.t('กำไร', 'Gain') : Number(value) < 0 ? this.t('ขาดทุน', 'Loss') : '';
    return label ? `${label} ${this.money(value)}` : this.money(value);
  }
  fundName(fund: FundOverview): string { return this.t(fund.name, fund.nameEn); }
  policy(fund: FundOverview): string { return this.t(fund.policy, fund.policyEn); }
  category(category: AssetCategory): string { return this.t(...categories[category]); }
  reason(code: string): string { return reasons[code] ? this.t(...reasons[code]) : code; }
  profile(profile: RiskProfile): string { return this.t(`${profiles[profile]} (${profile})`, profile); }
  platform(platform: InvestmentPlatform | 'ANY'): string {
    return { ANY: this.t('ทุกช่องทาง', 'Any platform'), SCB_EASY: 'SCB EASY', FUND_CLICK: 'SCBAM Fund Click', OTHER: this.t('อื่น ๆ', 'Other') }[platform];
  }
  freshness(status: FundOverview['navStatus']): string {
    return { RECENT: this.t('ข้อมูลล่าสุดที่บันทึก', 'Recent observation'), STALE: this.t('ข้อมูลเก่า', 'Stale'),
      MISSING: this.t('ยังไม่มีข้อมูล', 'Missing') }[status];
  }
  transaction(type: TransactionType): string { return this.t(...transactions[type]); }
}
