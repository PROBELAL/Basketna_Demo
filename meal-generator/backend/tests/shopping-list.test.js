// FR-05 Shopping List (Part 5)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../server');
const { skipDb, useTestDb, userRequest } = require('./helpers');

useTestDb({ authenticate: true });

test('FR-05 rejects an empty shopping list', { skip: skipDb }, async () => {
  const res = await userRequest(app).post('/api/shopping-lists').send({ items: [] });
  assert.equal(res.status, 400);
});

test('FR-05 rejects an item with a negative price', { skip: skipDb }, async () => {
  const res = await userRequest(app)
    .post('/api/shopping-lists')
    .send({ items: [{ name: 'Rice', estimatedPrice: -5 }] });
  assert.equal(res.status, 400);
});

test('FR-05 rejects a non-boolean purchased flag', { skip: skipDb }, async () => {
  const id = '64b000000000000000000001';
  const res = await userRequest(app).patch(`/api/shopping-lists/${id}/items/${id}`).send({ purchased: 'yes' });
  assert.equal(res.status, 400);
});

test('FR-05 shopping list add, tick and remove', { skip: skipDb }, async () => {
  let res = await userRequest(app).get('/api/shopping-lists');
  assert.deepEqual(res.body.items, []);

  res = await userRequest(app).post('/api/shopping-lists').send({ items: [{ name: 'Rice', estimatedPrice: 30 }] });
  assert.equal(res.status, 201);
  res = await userRequest(app).post('/api/shopping-lists').send({ items: [{ name: 'Beans', estimatedPrice: 20 }] });
  assert.equal(res.body.items.length, 2, 'second add goes into the same active list');

  const listId = res.body._id;
  const itemId = res.body.items[0]._id;
  res = await userRequest(app).patch(`/api/shopping-lists/${listId}/items/${itemId}`).send({ purchased: true });
  assert.equal(res.status, 200);
  assert.equal(res.body.items[0].purchased, true);

  res = await userRequest(app).delete(`/api/shopping-lists/${listId}/items/${itemId}`);
  assert.equal(res.body.items.length, 1);
});


// ----- F-10: weekly shopping list -----
const seed = require('../seed');
const catalog = require('../mock-data.json');

function fullWeekPlan() {
  const plan = {};
  for (let day = 0; day < 7; day++) {
    plan[`d${day}_breakfast`] = 'ful_medames';
    plan[`d${day}_lunch`] = 'koshari';
    plan[`d${day}_dinner`] = 'hawawshi';
  }
  return plan;
}

test('F-10 rejects a missing or incomplete 21-slot plan', async () => {
  const missing = await request(app).post('/api/shopping-lists/week').send({});
  assert.equal(missing.status, 400);
  const partial = await request(app).post('/api/shopping-lists/week')
    .send({ plan: { d0_breakfast: 'ful_medames' }, people: 2 });
  assert.equal(partial.status, 400);
});

test('F-10 rejects a complete plan containing an unknown or wrong-slot meal', { skip: skipDb }, async () => {
  await seed();
  const plan = fullWeekPlan();
  plan.d0_breakfast = 'koshari';
  const response = await request(app).post('/api/shopping-lists/week')
    .send({ plan, people: 2, shop: 'spinneys_eg' });
  assert.equal(response.status, 400);
});

test('F-10 aggregates the 21 meals, selects one shop, rounds whole packs and reports leftovers', { skip: skipDb }, async () => {
  await seed();
  app.locals.today = '2026-12-13';
  const plan = fullWeekPlan();
  const people = 2;
  const response = await request(app).post('/api/shopping-lists/week')
    .send({ plan, people, shop: 'spinneys_eg' });

  assert.equal(response.status, 200);
  assert.equal(response.body.empty, false);
  assert.equal(response.body.shop, 'spinneys_eg');
  assert.equal(response.body.people, people);

  const lines = response.body.aisles.flatMap((aisle) => aisle.lines);
  assert.ok(lines.length > 0);
  const expected = {};
  for (const mealKey of Object.values(plan)) {
    const meal = catalog.meals.find((item) => item.key === mealKey);
    for (const ingredient of meal.ingredients) {
      expected[ingredient.staple] = (expected[ingredient.staple] || 0) + ingredient.qty * people;
    }
  }
  const comparable = new Set(catalog.staples.filter((item) => item.compare !== false).map((item) => item.key));
  for (const [staple, quantity] of Object.entries(expected).filter(([key]) => comparable.has(key))) {
    const line = lines.find((item) => item.staple === staple);
    assert.ok(line, `expected a priced line for ${staple}`);
    assert.ok(Math.abs(line.qty - quantity) < 1e-8, `${staple} quantity should aggregate all meal slots and people`);
  }
  for (const line of lines) {
    assert.ok(Number.isInteger(line.packs));
    assert.ok(line.packs * line.packSize >= line.qty - 1e-8);
    assert.ok(Math.abs(line.leftover - (line.packs * line.packSize - line.qty)) < 1e-8);
  }
  assert.ok(response.body.total >= response.body.usedTotal);
  assert.equal(response.body.complete, response.body.missing.length === 0);
});

test('F-10 groups products by aisle and clearly identifies prices missing at the selected shop', { skip: skipDb }, async () => {
  await seed();
  app.locals.today = '2026-12-13';
  const response = await request(app).post('/api/shopping-lists/week')
    .send({ plan: fullWeekPlan(), people: 2, shop: 'carrefour_eg' });

  assert.equal(response.status, 200);
  assert.ok(response.body.aisles.length > 0);
  const aisleNames = new Set(['produce', 'meat', 'dairy', 'dry', 'pantry']);
  const seen = new Set();
  for (const aisle of response.body.aisles) {
    assert.ok(aisleNames.has(aisle.aisle));
    for (const line of aisle.lines) {
      assert.ok(!seen.has(line.staple), `duplicate aisle assignment for ${line.staple}`);
      seen.add(line.staple);
    }
  }
  assert.ok(response.body.missing.length > 0);
  assert.equal(response.body.complete, false);
  assert.ok(Number.isFinite(response.body.total), 'priced products remain visible as a subtotal');
});

test('F-10 rejects an invalid shop and invalid household size', { skip: skipDb }, async () => {
  await seed();
  const plan = fullWeekPlan();
  const invalidShop = await request(app).post('/api/shopping-lists/week')
    .send({ plan, people: 2, shop: 'not-a-shop' });
  assert.equal(invalidShop.status, 400);
  const invalidPeople = await request(app).post('/api/shopping-lists/week')
    .send({ plan, people: 21, shop: 'spinneys_eg' });
  assert.equal(invalidPeople.status, 400);
});

test('F-10 browser tick state uses an account key and survives reloads', async () => {
  const { readWeekTicks, writeWeekTicks } = await import('../../frontend/src/components/ShoppingList/week-list-utils.js');
  const storage = {
    value: null,
    getItem(key) { assert.equal(key, 'week-ticks:account-a'); return this.value; },
    setItem(key, value) { assert.equal(key, 'week-ticks:account-a'); this.value = value; },
  };
  const saved = { week: 'week-and-shop', items: ['rice', 'tomatoes'] };
  writeWeekTicks(storage, saved, 'account-a');
  assert.deepEqual(readWeekTicks(storage, 'account-a'), saved);
  storage.value = '{invalid json';
  assert.deepEqual(readWeekTicks(storage, 'account-a'), { week: '', items: [] });
});

test('F-10 builds the same checklist text used for copy and WhatsApp sharing', async () => {
  const { buildWeekListMessage } = await import('../../frontend/src/components/ShoppingList/week-list-utils.js');
  const message = buildWeekListMessage({
    list: {
      shop: 'spinneys_eg',
      aisles: [{ aisle: 'dry', lines: [{ staple: 'rice', packs: 2 }] }],
      outside: [{ staple: 'bread_baladi', qty: 5.2 }],
      missing: ['garlic'],
      total: 120,
    },
    shopName: () => 'Spinneys',
    stapleName: (key) => ({ rice: 'Rice', garlic: 'Garlic' }[key] || key),
    formatPacks: (line) => `${line.packs} packs`,
    tr: (key, vars) => key === 'loaves' ? `${vars.n} loaves`
      : key === 'missing_at_shop' ? `Missing: ${vars.items}`
      : key,
  });
  assert.match(message, /Spinneys/);
  assert.match(message, /Rice: 2 packs/);
  assert.match(message, /Missing: Garlic/);
  assert.match(message, /known_subtotal: 120 egp/);
  assert.match(message, /6 loaves/);
});
