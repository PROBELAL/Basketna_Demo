// FR-01 Meals Catalog (Part 1)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../server');
const { skipDb, sampleMeals, useTestDb, userRequest } = require('./helpers');

useTestDb({ authenticate: true });

test('GET /api/health answers ok', async () => {
  const res = await request(app).get('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'ok');
});

test('FR-01 rejects a meal without a name', { skip: skipDb }, async () => {
  const res = await userRequest(app).post('/api/meals').send({ type: 'lunch', price: 10, calories: 100 });
  assert.equal(res.status, 400);
});

test('FR-01 rejects an unknown meal type', { skip: skipDb }, async () => {
  const res = await userRequest(app).post('/api/meals').send({ name: 'X', type: 'snack', price: 10, calories: 100 });
  assert.equal(res.status, 400);
});

test('FR-01 rejects a negative price', { skip: skipDb }, async () => {
  const res = await userRequest(app).post('/api/meals').send({ name: 'X', type: 'lunch', price: -1, calories: 100 });
  assert.equal(res.status, 400);
});

test('FR-01 rejects allergens that are not strings', { skip: skipDb }, async () => {
  const res = await userRequest(app)
    .post('/api/meals')
    .send({ name: 'X', type: 'lunch', price: 1, calories: 1, allergens: [5] });
  assert.equal(res.status, 400);
});

test('FR-01 rejects deleting with an invalid id', { skip: skipDb }, async () => {
  const res = await userRequest(app).delete('/api/meals/not-an-id');
  assert.equal(res.status, 400);
});

test('FR-01 lists, adds and deletes meals', { skip: skipDb }, async () => {
  let res = await userRequest(app).get('/api/meals');
  assert.equal(res.status, 200);
  assert.equal(res.body.length, sampleMeals.length);

  res = await userRequest(app)
    .post('/api/meals')
    .send({ name: '  Tuna Salad ', type: 'dinner', price: 25, calories: 320, allergens: [' Fish '] });
  assert.equal(res.status, 201);
  assert.equal(res.body.name, 'Tuna Salad');
  assert.deepEqual(res.body.allergens, ['Fish']);

  res = await userRequest(app).delete(`/api/meals/${res.body._id}`);
  assert.equal(res.status, 200);
  res = await userRequest(app).delete('/api/meals/000000000000000000000001');
  assert.equal(res.status, 404);
});

// ----- Shop prices, diets and the seeded meals -----
const seed = require('../seed');
const seedData = require('../mock-data.json');
const { Meal, Price, Retraction } = require('../schemas');

// Keep seeded-price tests aligned with the dataset instead of an outdated fixed date.
// The test clock is set one day after the newest observation so every seeded price is visible.
const dayAfter = (date) => {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + 1);
  return value.toISOString().slice(0, 10);
};
const latestSeedObservation = seedData.observations.reduce(
  (latest, observation) => (observation.observed_on > latest ? observation.observed_on : latest),
  '0000-00-00',
);
app.locals.today = dayAfter(latestSeedObservation);

test('FR-01 seeding synchronizes shared meals and preserves user-created dishes', { skip: skipDb }, async () => {
  await seed();
  const userMeal = await Meal.findOne({ name: 'Oatmeal' });
  const [meals, prices] = [await Meal.countDocuments(), await Price.countDocuments()];
  await Meal.updateOne({ key: 'ful_medames' }, { $set: { name: 'Outdated title', emoji: '❓' } });
  const counts = await seed();
  assert.equal(counts.syncedMeals, 500);
  assert.equal(counts.newPrices, 0);
  assert.equal(await Meal.countDocuments(), meals);
  assert.equal(await Price.countDocuments(), prices);
  const retainedUserMeal = await Meal.findOne({ name: 'Oatmeal' });
  assert.equal(String(retainedUserMeal._id), String(userMeal._id));
  assert.equal(retainedUserMeal.price, 22);
  const refreshedMeal = await Meal.findOne({ key: 'ful_medames' });
  assert.equal(refreshedMeal.name, 'Ful medames with oil and cumin');
  assert.equal(refreshedMeal.nameAr, 'فول مدمس بالزيت والكمون');
  assert.equal(refreshedMeal.emoji, '🫘');
});

test('FR-01 metadata includes bilingual products and shops plus available diets', { skip: skipDb }, async () => {
  await seed();
  const { status, body } = await request(app).get('/api/meta');
  assert.equal(status, 200);
  assert.ok(body.staples.rice.nameEn);
  assert.ok(body.staples.rice.nameAr);
  assert.equal(body.staples.rice.emoji, '🍚');
  assert.ok(body.shops.some((shop) => shop.key === 'carrefour_eg' && shop.nameEn && shop.nameAr && shop.emoji));
  assert.ok(body.diets.some((diet) => diet.key === 'balanced' && diet.emoji === '🥗'));
  assert.equal(body.meals.ful_medames.emoji, '🫘');
  assert.equal(body.stats.meals, 500);
});

test('FR-01 a seeded meal has a cost at each shop, cheapest first, and diets', { skip: skipDb }, async () => {
  await seed();
  const { body } = await request(app).get('/api/meals');
  const koshari = body.find((m) => m.key === 'koshari');
  assert.ok(koshari.costs.length > 1);
  assert.ok(koshari.costs[0].cost <= koshari.costs[1].cost);
  assert.equal(koshari.price, Math.round(koshari.costs[0].cost * 100) / 100);
  assert.equal(koshari.emoji, '🍛');
  assert.ok(koshari.diets.includes('vegetarian'));
  assert.ok(!koshari.diets.includes('keto'));
  assert.ok(koshari.allergens.includes('Gluten'));
});

test('FR-01 no meal is free because its price is unknown', { skip: skipDb }, async () => {
  await seed();
  assert.equal(await Meal.countDocuments({ price: 0 }), 0);
});

test('FR-01 the newest price wins, and a retracted price is ignored', { skip: skipDb }, async () => {
  await seed();
  const price = { staple: 'rice', shop: 'spinneys_eg', packSize: 1, packPriceEgp: 99, unitPriceEgp: 99, observedOn: app.locals.today, source: 'shop_visit' };
  const added = await Price.create(price);
  let { body } = await request(app).get('/api/prices');
  assert.equal(body.prices['rice|spinneys_eg'].unitPrice, 99);
  await Retraction.create({ price: added._id, reason: 'typo' });
  ({ body } = await request(app).get('/api/prices'));
  assert.notEqual(body.prices['rice|spinneys_eg'].unitPrice, 99);
});

test('FR-01 latest prices include their date and outdated status; missing shop prices stay absent', { skip: skipDb }, async () => {
  await seed();
  const { status, body } = await request(app).get('/api/prices');
  assert.equal(status, 200);
  assert.equal(body.prices['onions|obour_market'].observedOn, '2026-10-23');
  assert.equal(body.prices['onions|obour_market'].stale, true);
  assert.equal(body.prices['rice|kazyon_eg'], undefined);
});

test('FR-01 price history has rows and a chart, excludes future prices, and returns 404 for an unknown staple', { skip: skipDb }, async () => {
  await seed();
  await Price.create({
    staple: 'rice', shop: 'spinneys_eg',
    packSize: 1, packPriceEgp: 100, unitPriceEgp: 100,
    observedOn: dayAfter(app.locals.today), source: 'shop_visit',
  });
  const { body } = await request(app).get('/api/prices/rice');
  assert.ok(body.rows.length > 1);
  assert.ok(body.rows.every((row) => row.observedOn <= app.locals.today));
  assert.equal(body.chart.yTicks.length, 4);
  assert.equal((await request(app).get('/api/prices/nothing')).status, 404);
});
