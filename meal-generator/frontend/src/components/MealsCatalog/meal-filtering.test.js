import test from 'node:test';
import assert from 'node:assert/strict';
import { filterMeals } from './meal-filtering.js';

const meals = [
  { key: 'egg-toast', type: 'breakfast', diets: ['balanced'], allergens: ['Eggs', 'Gluten'] },
  { key: 'fish-rice', type: 'lunch', diets: ['balanced', 'high_protein'], allergens: ['Fish'] },
  { key: 'bean-salad', type: 'dinner', diets: ['balanced', 'vegetarian'], allergens: [] },
  { key: 'cheese-pasta', type: 'dinner', diets: ['balanced', 'vegetarian'], allergens: ['Milk', 'Gluten'] },
];

test('catalog filters combine meal type, diet and multiple allergens', () => {
  const result = filterMeals(meals, {
    type: 'dinner',
    diet: 'vegetarian',
    allergens: ['milk', ' GLUTEN '],
  });
  assert.deepEqual(result.map((meal) => meal.key), ['bean-salad']);
});

test('catalog allergen filtering is case-insensitive and leaves all meals when none are selected', () => {
  assert.deepEqual(filterMeals(meals, { allergens: ['FISH'] }).map((meal) => meal.key),
    ['egg-toast', 'bean-salad', 'cheese-pasta']);
  assert.deepEqual(filterMeals(meals).map((meal) => meal.key), meals.map((meal) => meal.key));
});

test('catalog diet and type filters exclude meals with missing compatibility data', () => {
  assert.deepEqual(filterMeals([{ key: 'unknown', type: 'lunch' }], { diet: 'keto' }), []);
});
