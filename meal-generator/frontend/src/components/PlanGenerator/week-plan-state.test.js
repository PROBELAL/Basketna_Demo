import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentWeekEstimate, replaceWeekPlan } from './week-plan-state.js';

test('today’s estimate follows household analysis and ignores incomplete shop rows', () => {
  assert.equal(currentWeekEstimate(null, 920), 920);
  assert.equal(currentWeekEstimate(null, null), null);
  assert.equal(currentWeekEstimate({ totals: [
    { total: 100, missing: ['rice'] }, { total: 230, missing: [] },
  ] }, 920), 230);
  assert.equal(currentWeekEstimate({ totals: [{ total: 100, missing: ['rice'] }] }, 920), null);
});

test('replacing a meal or applying a suggestion clears saved estimates and keeps the budget', () => {
  const week = {
    plan: { d0_lunch: 'koshari' }, people: 4, budget: 1000,
    savedTotal: 920, savedShop: 'saved-shop', todayTotal: 950,
  };
  const edited = { ...week.plan, d0_lunch: 'lentil_soup' };
  const suggested = { d0_breakfast: 'shakshuka', d0_lunch: 'koshari' };
  for (const plan of [edited, suggested]) {
    assert.deepEqual(replaceWeekPlan(week, plan), {
      plan, people: 4, budget: 1000, savedTotal: null, savedShop: null, todayTotal: undefined,
    });
  }
  assert.equal(week.savedTotal, 920);
});
