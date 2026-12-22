const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../server');
const { Meal, Price, Staple, WeeklyPlan } = require('../schemas');
const seed = require('../seed');
const { skipDb, useTestDb, signIn } = require('./helpers');

useTestDb();
app.locals.today = '2026-11-01';

test('weekly analysis prices each outside staple independently and flags a missing price', { skip: skipDb }, async () => {
  const staples = ['outside_a', 'outside_b'];
  await Staple.insertMany(staples.map((key) => ({
    key, nameEn: key, nameAr: key, compare: false, unit: 'piece',
    foodGroup: 'grains', freshDays: 14, gramsPerUnit: 40, nutrition: { kcal: 100 },
  })));
  await Meal.create({
    key: 'outside_test', name: 'Outside items', type: 'breakfast', price: 0, calories: 100,
    ingredients: [{ staple: 'outside_a', qty: 2 }, { staple: 'outside_b', qty: 3 }],
  });
  await Price.insertMany([
    ['outside_a', 'shop_a', 4], ['outside_a', 'shop_b', 2],
    ['outside_b', 'shop_a', 5], ['outside_b', 'shop_b', 6],
  ].map(([staple, shop, price]) => ({
    staple, shop, packSize: 1, packPriceEgp: price, unitPriceEgp: price,
    observedOn: app.locals.today, source: 'shop_visit',
  })));

  const analyze = () => request(app).post('/api/week/analyze')
    .send({ plan: { d0_breakfast: 'outside_test' }, people: 2 }).expect(200);
  const known = (await analyze()).body;
  assert.deepEqual(known.qty, {});
  assert.deepEqual(known.outside.map(({ staple, cost, costShop }) => [staple, cost, costShop]), [
    ['outside_a', 8, 'shop_b'], ['outside_b', 30, 'shop_a'],
  ]);
  assert.equal(known.outsideTotal, 38);
  assert.equal(known.outsideComplete, true);

  await Price.deleteMany({ staple: 'outside_b' });
  const partial = (await analyze()).body;
  assert.equal(partial.outsideTotal, 8);
  assert.equal(partial.outsideComplete, false);
  const unpriced = partial.outside.find(({ staple }) => staple === 'outside_b');
  assert.equal(unpriced.cost, null);
  assert.equal(unpriced.costShop, null);
});

test('saved budget and server estimate survive reopening and repricing', { skip: skipDb }, async () => {
  await seed();
  const owner = await signIn();
  const plan = { d0_breakfast: 'shakshuka' };
  const { body: analysis } = await request(app).post('/api/week/analyze').send({ plan, people: 2 }).expect(200);
  const expected = analysis.totals.find(({ missing }) => missing.length === 0);
  assert.ok(expected);

  const { body: saved } = await owner.post('/api/weekly-plans').send({
    plan, people: 2, budget: 400, savedTotal: 0, savedShop: 'client-shop',
  }).expect(201);
  const open = async () => (await owner.get(`/api/weekly-plans/${saved._id}`).expect(200)).body;
  let reopened = await open();
  assert.equal(reopened.budget, 400);
  assert.equal(reopened.savedTotal, expected.total);
  assert.equal(reopened.savedShop, expected.shop);
  assert.equal(reopened.total, expected.total);

  await Price.updateMany({}, { $mul: { unitPriceEgp: 2, packPriceEgp: 2 } });
  reopened = await open();
  assert.equal(reopened.budget, 400);
  assert.equal(reopened.savedTotal, expected.total);
  assert.equal(reopened.savedShop, expected.shop);
  assert.equal(reopened.total, expected.total * 2);
});

test('legacy weeks reopen without a budget or stored estimate', { skip: skipDb }, async () => {
  await seed();
  const owner = await signIn();
  const plan = { d0_breakfast: 'shakshuka' };
  const legacy = await WeeklyPlan.create({ userId: owner.testUser._id, title: 'Legacy', people: 2, plan });
  const { body } = await owner.get(`/api/weekly-plans/${legacy._id}`).expect(200);
  assert.deepEqual(body.plan, plan);
  assert.equal(body.budget, null);
  assert.equal(body.savedTotal, null);
  assert.equal(body.savedShop, null);
  assert.ok(body.total > 0);
});

test('weekly budget search rejects values just outside both bounds', async () => {
  for (const budget of [0.99, 1000000.01]) {
    const { body } = await request(app).post('/api/week/budget').send({ people: 1, budget }).expect(400);
    assert.equal(body.notice, 'budget_invalid');
  }
});

test('saving a week accepts both budget bounds and rejects values outside them', { skip: skipDb }, async () => {
  await seed();
  const owner = await signIn();
  const plan = { d0_breakfast: 'shakshuka' };
  for (const budget of [1, 1000000]) {
    const { body } = await owner.post('/api/weekly-plans').send({ plan, people: 1, budget }).expect(201);
    assert.equal(body.budget, budget);
  }
  for (const budget of [0.99, 1000000.01]) {
    const { body } = await owner.post('/api/weekly-plans').send({ plan, people: 1, budget }).expect(400);
    assert.equal(body.notice, 'budget_invalid');
  }
});
