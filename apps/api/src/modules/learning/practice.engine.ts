import Decimal from 'decimal.js';
import type { PracticeAction, PracticeResponse, PracticeTrade } from '@tradepilot/shared-types';
import { ApiException } from '../../common/api-error';

// A scripted arithmetic lesson, not historical prices, a strategy, or a market forecast.
export const PRACTICE_PRICES = ['100.00', '95.00', '103.00', '90.00', '101.00', '98.00'] as const;
export const STARTING_CASH = '1000.00';

export interface PracticeAccount {
  revision: number;
  dayIndex: number;
  cash: string;
  entryPrice: string | null;
  realizedPnl: string;
}

export interface PracticeFill {
  action: 'BUY' | 'SELL'; dayIndex: number; price: string; realizedPnl: string | null;
}

export function practiceView(account: PracticeAccount, trades: PracticeTrade[]): PracticeResponse {
  const price = PRACTICE_PRICES[account.dayIndex];
  const held = account.entryPrice !== null;
  const positionValue = held ? new Decimal(price) : new Decimal(0);
  const unrealizedPnl = held ? positionValue.minus(account.entryPrice!) : new Decimal(0);
  const equity = new Decimal(account.cash).plus(positionValue);
  const allowedActions: PracticeAction[] = ['RESET'];
  if (!held && new Decimal(account.cash).gte(price)) allowedActions.push('BUY');
  if (held) allowedActions.push('SELL');
  if (account.dayIndex < PRACTICE_PRICES.length - 1) allowedActions.push('NEXT_DAY');
  return {
    revision: account.revision,
    scenario: {
      id: 'first-share-v1', symbol: 'DEMO', currency: 'USD', fictional: true, day: account.dayIndex + 1,
      totalDays: PRACTICE_PRICES.length, price,
      observedPrices: PRACTICE_PRICES.slice(0, account.dayIndex + 1).map((value, index) => ({ day: index + 1, price: value })),
      assumptions: { fees: '0.00', slippage: '0.00', taxesIncluded: false, fxIncluded: false },
    },
    account: {
      startingCash: STARTING_CASH, cash: new Decimal(account.cash).toFixed(2), shares: held ? 1 : 0,
      entryPrice: held ? new Decimal(account.entryPrice!).toFixed(2) : null,
      positionValue: positionValue.toFixed(2), unrealizedPnl: unrealizedPnl.toFixed(2),
      realizedPnl: new Decimal(account.realizedPnl).toFixed(2), equity: equity.toFixed(2), totalPnl: equity.minus(STARTING_CASH).toFixed(2),
    },
    trades, allowedActions, liveMarketAssessment: 'UNAVAILABLE',
  };
}

export function advancePractice(account: PracticeAccount, action: PracticeAction): { account: PracticeAccount; fill: PracticeFill | null } {
  if (!practiceView(account, []).allowedActions.includes(action)) {
    throw new ApiException(400, 'PRACTICE_ACTION_UNAVAILABLE', 'That action is not available. Buy only one practice share at a time, sell only a share you hold, and stay within this lesson.');
  }
  const next = { ...account, revision: account.revision + 1 };
  const price = PRACTICE_PRICES[account.dayIndex];
  let fill: PracticeFill | null = null;
  if (action === 'RESET') {
    next.dayIndex = 0;
    next.cash = STARTING_CASH;
    next.entryPrice = null;
    next.realizedPnl = '0.00';
  } else if (action === 'NEXT_DAY') {
    next.dayIndex++;
  } else if (action === 'BUY') {
    next.cash = new Decimal(account.cash).minus(price).toFixed(2);
    next.entryPrice = price;
    fill = { action, dayIndex: account.dayIndex, price, realizedPnl: null };
  } else {
    const pnl = new Decimal(price).minus(account.entryPrice!);
    next.cash = new Decimal(account.cash).plus(price).toFixed(2);
    next.entryPrice = null;
    next.realizedPnl = new Decimal(account.realizedPnl).plus(pnl).toFixed(2);
    fill = { action, dayIndex: account.dayIndex, price, realizedPnl: pnl.toFixed(2) };
  }
  return { account: next, fill };
}
