import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWeekListMessage } from './week-list-utils.js';

test('shared shopping message lists personal dishes separately from catalog subtotal', () => {
  const message = buildWeekListMessage({
    lang: 'en',
    list: {
      shop: 'shop-a',
      aisles: [{ aisle: 'produce', lines: [] }],
      outside: [],
      missing: [],
      total: 200,
      ownItems: [{ nameEn: 'My private dish', nameAr: 'طبقي', servings: 2, cost: 35 }],
    },
    shopName: (key) => key,
    stapleName: (key) => key,
    formatPacks: () => '',
    tr: (key, vars) => key === 'servings' ? `${vars.n} servings`
      : key === 'egp' ? 'EGP'
      : key,
  });

  assert.match(message, /My private dish: 2 servings · ≈ 35\.00 EGP/);
  assert.match(message, /checkout_total: 200 EGP/);
  assert.doesNotMatch(message, /checkout_total: 235 EGP/);
});
