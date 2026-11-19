import type { FeaturedSymbol } from '@tradepilot/shared-types';

// Editorial starting points, grouped by interest; order is not an investment ranking.
// Recheck company disclosures before updating the verification date or exchange master.
export const FEATURED_SYMBOLS: ReadonlyArray<Pick<FeaturedSymbol,
  'symbol' | 'category' | 'familiarFor' | 'studyFocus' | 'sourceUrl' | 'verifiedOn'>> = [
  {
    symbol: 'AAPL', category: 'TECH',
    familiarFor: 'เจ้าของ iPhone, Mac และบริการอย่าง App Store กับ iCloud',
    studyFocus: 'รายได้จากการขายอุปกรณ์กับบริการต่างกันอย่างไร? ลองดูรายได้ (Revenue) แยกตามธุรกิจ',
    sourceUrl: 'https://investor.apple.com/', verifiedOn: '2026-11-19',
  },
  {
    symbol: 'MSFT', category: 'TECH',
    familiarFor: 'เจ้าของ Windows, Microsoft 365 และบริการคลาวด์ Azure',
    studyFocus: 'รายได้จากสมาชิกและคลาวด์เติบโตอย่างไร? เทียบรายได้ (Revenue) กับกำไร (Profit)',
    sourceUrl: 'https://www.microsoft.com/en-us/investor/default', verifiedOn: '2026-11-19',
  },
  {
    symbol: 'NVDA', category: 'TECH',
    familiarFor: 'ออกแบบชิปประมวลผลกราฟิก (GPU) สำหรับเกม ศูนย์ข้อมูล และงาน AI',
    studyFocus: 'รายได้มาจากลูกค้ากลุ่มไหน? ลองอ่านธุรกิจศูนย์ข้อมูล (Data Center) และความเสี่ยงจากการแข่งขัน',
    sourceUrl: 'https://investor.nvidia.com/', verifiedOn: '2026-11-19',
  },
  {
    symbol: 'AMD', category: 'TECH',
    familiarFor: 'ออกแบบชิป Ryzen, การ์ดจอ Radeon และชิปสำหรับเซิร์ฟเวอร์',
    studyFocus: 'ยอดขายคอมพิวเตอร์กับเซิร์ฟเวอร์ต่างกันอย่างไร? เริ่มจากรายได้แยกส่วนธุรกิจ (Segment)',
    sourceUrl: 'https://ir.amd.com/', verifiedOn: '2026-11-19',
  },
  {
    symbol: 'TSLA', category: 'AUTOMOTIVE',
    familiarFor: 'ผลิตรถยนต์ไฟฟ้า Tesla และระบบกักเก็บพลังงานด้วยแบตเตอรี่',
    studyFocus: 'ส่งมอบรถมากขึ้นแล้วกำไรเพิ่มด้วยไหม? ดูยอดส่งมอบ (Deliveries) คู่กับอัตรากำไร (Margin)',
    sourceUrl: 'https://ir.tesla.com/', verifiedOn: '2026-11-19',
  },
  {
    symbol: 'F', category: 'AUTOMOTIVE',
    familiarFor: 'ผู้ผลิตรถ Ford และ Lincoln ทั้งรถใช้น้ำมัน รถไฮบริด และรถไฟฟ้า',
    studyFocus: 'ต้นทุนผลิตและการแข่งขันกระทบกำไรอย่างไร? ลองอ่านอัตรากำไร (Margin) และหนี้สิน (Debt)',
    sourceUrl: 'https://shareholder.ford.com/Information/stock/', verifiedOn: '2026-11-19',
  },
  {
    symbol: 'GM', category: 'AUTOMOTIVE',
    familiarFor: 'General Motors ผู้ผลิตรถแบรนด์ Chevrolet, GMC และ Cadillac',
    studyFocus: 'ธุรกิจรถใช้น้ำมันกับรถไฟฟ้ามีต้นทุนต่างกันอย่างไร? เริ่มจากรายงานผลประกอบการ (Earnings)',
    sourceUrl: 'https://investor.gm.com/', verifiedOn: '2026-11-19',
  },
  {
    symbol: 'TM', category: 'AUTOMOTIVE',
    familiarFor: 'Toyota และ Lexus — TM เป็นหลักทรัพย์ฝากที่อ้างอิงหุ้น Toyota ในสหรัฐฯ (ADR) ไม่ใช่หุ้น 7203 ที่ญี่ปุ่นโดยตรง',
    studyFocus: 'ธุรกิจขายรถทั่วโลกได้รับผลจากค่าเงินอย่างไร? ศึกษาความเสี่ยงค่าเงิน (FX) และค่าธรรมเนียม ADR',
    sourceUrl: 'https://global.toyota/en/ir/', verifiedOn: '2026-11-19',
  },
];
