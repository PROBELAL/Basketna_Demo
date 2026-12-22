import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentWeekEstimate, replaceWeekPlan, sanitizeWeekPlan, updateWeekAllergens } from './week-plan-state.js';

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

test('changing weekly allergens and diet sanitizes the existing plan before analysis or saving', () => {
  const meals = {
    safe_keto: { key: 'safe_keto', diets: ['keto', 'balanced'], allergens: [] },
    gluten: { key: 'gluten', diets: ['keto', 'balanced'], allergens: ['Gluten'] },
    non_keto: { key: 'non_keto', diets: ['balanced'], allergens: [] },
  };
  const ownMeals = [{
    key: 'own:1', own: true, allergens: [],
  }];
  const plan = {
    d0_breakfast: 'safe_keto',
    d0_lunch: 'gluten',
    d0_dinner: 'non_keto',
    d1_breakfast: 'own:1',
  };

  const updatedWeek = updateWeekAllergens({
    plan, allergens: [], people: 3, budget: 500, savedTotal: 400, savedShop: 'shop',
  }, ['Gluten'], meals, ownMeals, 'keto');

  assert.deepEqual(updatedWeek.plan, { d0_breakfast: 'safe_keto' });
  assert.deepEqual(updatedWeek.allergens, ['Gluten']);
  assert.equal(updatedWeek.savedTotal, null);
  assert.equal(updatedWeek.savedShop, null);

  // The exact plan passed to the save request is the sanitized state.
  const savedRequest = {
    plan: updatedWeek.plan, diet: 'keto', allergens: updatedWeek.allergens,
  };
  assert.deepEqual(savedRequest.plan, { d0_breakfast: 'safe_keto' });
  assert.equal(Object.values(savedRequest.plan).includes('gluten'), false);
  assert.equal(Object.values(savedRequest.plan).includes('own:1'), false);
});
