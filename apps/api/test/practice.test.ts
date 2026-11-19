import assert from 'node:assert/strict';
import { test } from 'node:test';
import { advancePractice, PracticeAccount, practiceView, PRACTICE_PRICES } from '../src/modules/learning/practice.engine';

const initial = (): PracticeAccount => ({ revision: 0, dayIndex: 0, cash: '1000.00', entryPrice: null, realizedPnl: '0.00' });

test('the lesson is explicitly fictional, has no live assessment, and hides future prices', () => {
  const view = practiceView(initial(), []);
  assert.equal(view.scenario.fictional, true);
  assert.equal(view.scenario.currency, 'USD');
  assert.equal(view.liveMarketAssessment, 'UNAVAILABLE');
  assert.equal(view.account.equity, '1000.00');
  assert.equal(view.account.totalPnl, '0.00');
  assert.deepEqual(view.scenario.observedPrices, [{ day: 1, price: '100.00' }]);
  assert.deepEqual(view.scenario.assumptions, { fees: '0.00', slippage: '0.00', taxesIncluded: false, fxIncluded: false });
});

test('buying one share exchanges cash for a holding without creating a profit', () => {
  const before = initial();
  const result = advancePractice(before, 'BUY');
  const view = practiceView(result.account, []);
  assert.equal(view.account.cash, '900.00');
  assert.equal(view.account.shares, 1);
  assert.equal(view.account.entryPrice, '100.00');
  assert.equal(view.account.positionValue, '100.00');
  assert.equal(view.account.equity, '1000.00');
  assert.equal(view.account.totalPnl, '0.00');
  assert.equal(before.entryPrice, null, 'input must not be mutated');
  assert.equal(view.allowedActions.includes('BUY'), false);
});

test('a price fall affects held value immediately and becomes realized only on sale', () => {
  const bought = advancePractice(initial(), 'BUY').account;
  const nextDay = advancePractice(bought, 'NEXT_DAY').account;
  const held = practiceView(nextDay, []);
  assert.equal(held.account.unrealizedPnl, '-5.00');
  assert.equal(held.account.realizedPnl, '0.00');
  assert.equal(held.account.equity, '995.00');
  const sold = advancePractice(nextDay, 'SELL');
  const view = practiceView(sold.account, []);
  assert.equal(view.account.shares, 0);
  assert.equal(view.account.cash, '995.00');
  assert.equal(view.account.realizedPnl, '-5.00');
  assert.equal(view.account.unrealizedPnl, '0.00');
  assert.equal(view.account.totalPnl, '-5.00');
  assert.equal(sold.fill?.realizedPnl, '-5.00');
});

test('a later trade accumulates exact realized results without resetting the first loss', () => {
  let state = advancePractice(initial(), 'BUY').account;
  state = advancePractice(state, 'NEXT_DAY').account;
  state = advancePractice(state, 'SELL').account;
  state = advancePractice(state, 'BUY').account;
  state = advancePractice(state, 'NEXT_DAY').account;
  state = advancePractice(state, 'SELL').account;
  const view = practiceView(state, []);
  assert.equal(view.account.cash, '1003.00');
  assert.equal(view.account.realizedPnl, '3.00');
  assert.equal(view.account.totalPnl, '3.00');
});

test('sell without a holding, repeated buys, insufficient cash and extra days are unavailable', () => {
  assert.throws(() => advancePractice(initial(), 'SELL'));
  const held = advancePractice(initial(), 'BUY').account;
  assert.throws(() => advancePractice(held, 'BUY'));
  assert.throws(() => advancePractice({ ...initial(), cash: '1.00' }, 'BUY'));
  const last = { ...initial(), dayIndex: PRACTICE_PRICES.length - 1 };
  assert.throws(() => advancePractice(last, 'NEXT_DAY'));
});

test('reset restores the scenario but increases revision so old actions cannot be replayed', () => {
  const held = advancePractice(initial(), 'BUY').account;
  const reset = advancePractice(held, 'RESET');
  assert.deepEqual(reset.account, { ...initial(), revision: 2 });
  assert.equal(reset.fill, null);
});
