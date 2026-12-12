// FR-02 Plan Generator (Part 2)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../server');
const { skipDb, useTestDb } = require('./helpers');

useTestDb();

test('FR-02 rejects a zero, missing or text budget', async () => {
  assert.equal((await request(app).post('/api/generate-plan').send({ budget: 0 })).status, 400);
  assert.equal((await request(app).post('/api/generate-plan').send({})).status, 400);
  assert.equal((await request(app).post('/api/generate-plan').send({ budget: '50' })).status, 400);
});

test('FR-02 plan stays within budget', { skip: skipDb }, async () => {
  const res = await request(app).post('/api/generate-plan').send({ budget: 60 });
  assert.equal(res.status, 200);
  const { breakfast, lunch, dinner } = res.body.meals;
  assert.equal(breakfast.type, 'breakfast');
  assert.equal(lunch.type, 'lunch');
  assert.equal(dinner.type, 'dinner');
  assert.ok(res.body.totalPrice <= 60);
  assert.equal(res.body.totalPrice, breakfast.price + lunch.price + dinner.price);
});

test('FR-02 allergen filter is case-insensitive', { skip: skipDb }, async () => {
  for (let i = 0; i < 10; i++) {
    const res = await request(app).post('/api/generate-plan').send({ budget: 500, allergen: 'gluten' });
    assert.equal(res.status, 200);
    for (const meal of Object.values(res.body.meals)) {
      assert.ok(!meal.allergens.map((a) => a.toLowerCase()).includes('gluten'));
    }
  }
});

test('FR-02 budget too low returns 404', { skip: skipDb }, async () => {
  const res = await request(app).post('/api/generate-plan').send({ budget: 5 });
  assert.equal(res.status, 404);
});

test('FR-02 regenerate avoids the current meals', { skip: skipDb }, async () => {
  const first = await request(app).post('/api/generate-plan').send({ budget: 500 });
  const ids = Object.values(first.body.meals).map((m) => m._id);
  const res = await request(app).post('/api/generate-plan').send({ budget: 500, excludeMealIds: ids });
  assert.equal(res.status, 200);
  for (const meal of Object.values(res.body.meals)) assert.ok(!ids.includes(meal._id));
});

const { Price } = require('../schemas');
const seed = require('../seed');
app.locals.today = '2026-11-01';

// F-04 weekly planner coverage. Day 0 is Saturday; the plan uses 7 x 3 named slots.
test('F-04 rejects invalid weekly request data', async () => {
  assert.equal((await request(app).post('/api/week/analyze').send({ plan: [] })).status, 400);
  assert.equal((await request(app).post('/api/week/analyze').send({ plan: {}, people: 21 })).status, 400);
  assert.equal((await request(app).post('/api/week/cheapest').send({ diet: '__proto__' })).status, 400);
  assert.equal((await request(app).post('/api/week/budget').send({ budget: '500' })).status, 400);
});

test('F-04 manual meal selection is retained in the Saturday slot', { skip: skipDb }, async () => {
  await seed();
  const { body: meta } = await request(app).get('/api/meta');
  const breakfast = Object.values(meta.meals).find((meal) => meal.slot === 'breakfast');
  assert.ok(breakfast);
  const { status, body } = await request(app).post('/api/week/analyze')
    .send({ people: 1, plan: { d0_breakfast: breakfast.key } });
  assert.equal(status, 200);
  assert.equal(body.plan.d0_breakfast, breakfast.key);
});

test('F-04 cheapest balanced week returns seven days and all 21 meal slots', { skip: skipDb }, async () => {
  await seed();
  const { status, body } = await request(app).post('/api/week/cheapest').send({ people: 4 });
  assert.equal(status, 200);
  const slots = ['breakfast', 'lunch', 'dinner'];
  for (let day = 0; day < 7; day++) {
    for (const slot of slots) assert.ok(body.plan[`d${day}_${slot}`], `missing d${day}_${slot}`);
  }
  assert.equal(Object.keys(body.plan).length, 21);
  assert.ok(body.shop);
});

test('F-04 budget planner stays within budget and reports the minimum when impossible', { skip: skipDb }, async () => {
  await seed();
  const affordable = await request(app).post('/api/week/budget').send({ people: 4, budget: 1500 });
  assert.equal(affordable.status, 200);
  assert.ok(affordable.body.total <= 1500);
  const insufficient = await request(app).post('/api/week/budget').send({ people: 4, budget: 50 });
  assert.equal(insufficient.status, 404);
  assert.ok(insufficient.body.minimum > 50);
});

test('F-04 missing prices are reported instead of treating an incomplete shop as cheapest', { skip: skipDb }, async () => {
  await seed();
  const { body: meta } = await request(app).get('/api/meta');
  const meal = Object.values(meta.meals).find((item) =>
    Object.keys(item.ingredients).some((key) => meta.staples[key]?.compare));
  assert.ok(meal);
  const staple = Object.keys(meal.ingredients).find((key) => meta.staples[key]?.compare);
  await Price.deleteMany({ staple });
  const { status, body } = await request(app).post('/api/week/analyze')
    .send({ people: 1, plan: { [`d0_${meal.slot}`]: meal.key } });
  assert.equal(status, 200);
  assert.ok(body.totals.some((shop) => shop.missing.includes(staple)));
});

test('F-04 unavailable meals are ignored and cannot create invalid weekly slots', { skip: skipDb }, async () => {
  await seed();
  const { status, body } = await request(app).post('/api/week/analyze')
    .send({ people: 1, plan: { d0_breakfast: 'not-a-meal', d1_lunch: 'constructor' } });
  assert.equal(status, 200);
  assert.deepEqual(body.plan, {});
});
