import { Injectable } from '@nestjs/common';
import type { FilingInput, MarketProxy, ResearchReport } from '@tradepilot/shared-types';
import { ApiException } from '../../common/api-error';
import { Database } from '../../persistence/database';
import { bangkokDate } from './inputs';
import { InvestmentsService } from './investments.service';
import { appleFiling } from './research-filings';
import { companyConclusion, companyRatios, researchRisk, technicalResearch } from './research-metrics';
import type { ResearchFiling } from './research-metrics';
import { ResearchStockPrices, weeklyCloses } from './research-prices';

export const marketProxies = ['IVV', 'XLK', 'XLY'] as const;

@Injectable()
export class InvestmentResearchService {
  constructor(private readonly db: Database, private readonly investments: InvestmentsService, private readonly stocks: ResearchStockPrices) {}

  async market(): Promise<MarketProxy[]> {
    const now = new Date();
    return Promise.all(marketProxies.map(async code => {
      const { closes, status } = await this.stocks.get(code, now);
      return { code, source: status, return20: technicalResearch(closes).return20, annualVolatility: researchRisk(closes, 'DAILY').annualVolatility };
    }));
  }

  async report(code: string): Promise<ResearchReport> {
    const asset = (await this.investments.assets()).find(item => item.code === code);
    if (!asset) throw new ApiException(404, 'SYMBOL_NOT_FOUND', 'Choose a supported asset for research.');
    const now = new Date();
    const today = bangkokDate(now);
    if (asset.type === 'THAI_FUND') {
      const { history, ...fund } = await this.investments.fund(code);
      const closes = weeklyCloses([...history].reverse(), today);
      return {
        asset, fund, technical: null, fundamentals: null, conclusion: null,
        prices: {
          source: 'FUND_NAV', feed: null, alpaca: null,
          status: fund.navStatus === 'RECENT' ? 'CURRENT' : fund.navStatus,
          latest: fund.nav?.price ?? null, expectedThrough: today, asOf: fund.nav?.date ?? null,
          observations: closes.length, sources: [...new Set([fund.factsheetUrl, ...history.slice(0, 8).map(row => row.sourceUrl)])],
        },
        risk: researchRisk(closes.map(point => Number(point.price)), 'WEEKLY'),
      };
    }
    const [{ closes, status }, filing] = await Promise.all([this.stocks.get(code, now), asset.type === 'US_STOCK' ? this.filing(code) : null]);
    const technical = technicalResearch(closes);
    const fundamentals = filing ? companyRatios(filing, status.status === 'CURRENT' ? status.latest : null, status.asOf, today) : null;
    return {
      asset, prices: status, technical, fundamentals, fund: null, risk: researchRisk(closes, 'DAILY'),
      conclusion: asset.type === 'US_STOCK' ? companyConclusion(status, technical, fundamentals) : null,
    };
  }

  private async filing(code: string): Promise<ResearchFiling | null> {
    const { rows } = await this.db.pool.query<FilingInput>(`SELECT code, period_end::text AS "periodEnd", filed_on::text AS "filedOn",
      source_url AS "sourceUrl", statement_values AS "values" FROM investment_stock_filings WHERE code = $1
      ORDER BY period_end DESC, filed_on DESC LIMIT 1`, [code]);
    const manual = rows[0];
    const seed = code === appleFiling.code ? appleFiling : null;
    if (!manual || (seed && (manual.periodEnd < seed.periodEnd || (manual.periodEnd === seed.periodEnd && manual.filedOn < seed.filedOn)))) return seed;
    return { ...manual, origin: 'MANUAL_IMPORT', sources: [manual.sourceUrl] };
  }
}
