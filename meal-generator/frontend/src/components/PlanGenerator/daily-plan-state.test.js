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
