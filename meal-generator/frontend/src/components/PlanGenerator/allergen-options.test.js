import test from 'node:test';
import assert from 'node:assert/strict';
import { ALLERGENS, replaceAllergenSelection, supportedAllergens } from './allergen-options.js';

test('only the six supported allergen options remain available', () => {
  assert.deepEqual(ALLERGENS, ['Eggs', 'Fish', 'Gluten', 'Milk', 'Peanuts', 'Soy']);
});

test('restored preferences discard removed allergens and normalize supported values', () => {
  assert.deepEqual(
    supportedAllergens([' Tree nuts ', 'GLUTEN', 'Sesame', 'soy', 'Shellfish', 'Eggs', 'gluten']),
    ['Eggs', 'Gluten', 'Soy'],
  );
});

test('unsupported or malformed stored allergen preferences safely become an empty list', () => {
  assert.deepEqual(supportedAllergens(['Sesame', 'Tree nuts', 'Shellfish']), []);
  assert.deepEqual(supportedAllergens(null), []);
});

test('daily picker changes replace the selection with all checked options', () => {
  let selected = ['Eggs'];
  selected = replaceAllergenSelection(selected, ['Eggs', 'Milk']);
  assert.deepEqual(selected, ['Eggs', 'Milk']);

  selected = replaceAllergenSelection(selected, ['Eggs', 'Milk', 'Soy']);
  assert.deepEqual(selected, ['Eggs', 'Milk', 'Soy']);

  selected = replaceAllergenSelection(selected, ['Eggs', 'Soy']);
  assert.deepEqual(selected, ['Eggs', 'Soy']);
});

