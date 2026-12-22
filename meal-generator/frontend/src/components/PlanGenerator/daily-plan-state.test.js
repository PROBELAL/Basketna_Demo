import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dailyPlanHasAllergen, sanitizeDailyPlan } from './daily-plan-state.js';

test('changing daily allergens detects an unsafe generated plan', () => {
  const plan = {
    meals: {
      breakfast: { name: 'Omelette', allergens: ['Eggs'] },
      lunch: { name: 'Rice', allergens: [] },
      dinner: { name: 'Fish', allergens: ['Fish'] },
    },
  };

  assert.equal(dailyPlanHasAllergen(plan, ['Gluten']), false);
  assert.equal(dailyPlanHasAllergen(plan, ['fish']), true);
  assert.equal(sanitizeDailyPlan(plan, ['Fish']), null);
});

test('a daily plan without conflicting allergens remains available', () => {
  const plan = {
    meals: {
      breakfast: { name: 'Rice', allergens: [] },
      lunch: { name: 'Beans', allergens: ['Sesame'] },
      dinner: { name: 'Vegetables', allergens: [] },
    },
  };

  assert.equal(dailyPlanHasAllergen(plan, ['Eggs', 'Milk']), false);
  assert.equal(dailyPlanHasAllergen(null, ['Eggs']), false);
  assert.equal(sanitizeDailyPlan(plan, ['Eggs', 'Milk']), plan);
});

test('a daily plan is removed when its meals do not fit the newly selected diet', () => {
  const plan = {
    meals: {
      breakfast: { diets: ['balanced', 'keto'], allergens: [], mine: false },
      lunch: { diets: ['balanced'], allergens: [], mine: false },
      dinner: { diets: ['balanced', 'keto'], allergens: [], mine: false },
    },
  };
  assert.equal(sanitizeDailyPlan(plan, [], 'keto'), null);
  assert.equal(sanitizeDailyPlan(plan, [], 'balanced'), plan);
});

test('personal daily dishes remain Balanced-only and allergen matching trims values', () => {
  const plan = {
    meals: {
      breakfast: { mine: true, diets: ['balanced'], allergens: [' Milk '] },
      lunch: { diets: ['balanced'], allergens: [] },
      dinner: { diets: ['balanced'], allergens: [] },
    },
  };
  assert.equal(sanitizeDailyPlan(plan, [], 'keto'), null);
  assert.equal(sanitizeDailyPlan(plan, ['milk'], 'balanced'), null);
  assert.equal(sanitizeDailyPlan(plan, [], 'balanced'), plan);
});
