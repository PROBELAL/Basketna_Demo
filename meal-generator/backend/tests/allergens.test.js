const { test } = require('node:test');
const assert = require('node:assert/strict');
const { allergensForIngredients } = require('../seed');
const dataset = require('../mock-data.json');

test('ingredient mapping covers the supported allergen options', () => {
  const values = allergensForIngredients([
    { staple: 'eggs' },
    { staple: 'tilapia' },
    { staple: 'pasta' },
    { staple: 'mozzarella' },
    { staple: 'peanuts' },
    { staple: 'tahini' },
    { staple: 'shrimp' },
    { staple: 'soy_sauce' },
    { staple: 'almonds' },
  ]);
  assert.deepEqual(values, [
    'Eggs', 'Fish', 'Gluten', 'Milk', 'Peanuts', 'Sesame', 'Shellfish', 'Soy', 'Tree nuts',
  ]);
});

test('ingredient mapping includes milk-containing dairy staples beyond plain milk and cheese', () => {
  for (const staple of ['ghee', 'butter', 'cooking_cream', 'mozzarella', 'cheddar', 'parmesan', 'cream_cheese']) {
    assert.ok(allergensForIngredients([{ staple }]).includes('Milk'), `${staple} should be marked as Milk`);
  }
});

test('the uploaded meal dataset has reviewed allergen tags and an emoji on every meal', () => {
  assert.equal(dataset.meals.length, 250);
  for (const meal of dataset.meals) {
    assert.ok(meal.emoji, `${meal.key} should have an emoji`);
    assert.deepEqual(
      [...meal.allergens].sort(),
      [...allergensForIngredients(meal.ingredients)].sort(),
      `${meal.key} allergen tags should match its listed ingredients`,
    );
  }
});
