// Part 4 regression coverage: weekly allergens and private user-owned dishes.
// Give this file its own Mongo database so parallel test files cannot drop its fixtures.
if (process.env.MONGO_URI_TEST) {
  const isolatedTestUri = new URL(process.env.MONGO_URI_TEST);
  isolatedTestUri.pathname = '/meal-generator-part4-test';
  process.env.MONGO_URI_TEST = isolatedTestUri.toString();
}
const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../server');
const seed = require('../seed');
const { WeeklyPlan } = require('../schemas');
const { skipDb, useTestDb, signIn, setSeedDate } = require('./helpers');

useTestDb();
setSeedDate(app);

function sharedMeal(meta, slot, predicate = () => true) {
  return Object.values(meta.meals).find((meal) =>
    meal.key && !meal.key.startsWith('fixture_') && meal.slot === slot
      && Object.keys(meal.ingredients || {}).length > 0 && predicate(meal));
}

test('Part 4 weekly cheapest and budget suggestions exclude selected allergens', { skip: skipDb }, async () => {
  await seed();
  const { body: meta } = await request(app).get('/api/meta').expect(200);
  const unsafe = Object.values(meta.meals).find((meal) =>
    meal.key && !meal.key.startsWith('fixture_') && meal.allergens?.includes('Gluten'));
  assert.ok(unsafe, 'seed data should include a gluten-containing dish');

  const cheapest = await request(app).post('/api/week/cheapest')
    .send({ people: 1, allergens: ['Gluten'] }).expect(200);
  const budget = await request(app).post('/api/week/budget')
    .send({ people: 1, budget: 1000000, allergens: ['Gluten'] }).expect(200);

  for (const response of [cheapest, budget]) {
    for (const key of Object.values(response.body.plan)) {
      assert.ok(!meta.meals[key]?.allergens?.includes('Gluten'), `suggestion included unsafe meal ${key}`);
    }
  }

  const invalid = await request(app).post('/api/week/cheapest')
    .send({ people: 1, allergens: ['Coconut'] }).expect(400);
  assert.equal(invalid.body.message, 'Unknown allergen. Allowed allergens: Eggs, Fish, Gluten, Milk, Peanuts, Sesame, Shellfish, Soy, Tree nuts');
  assert.deepEqual(invalid.body.allowed, ['Eggs', 'Fish', 'Gluten', 'Milk', 'Peanuts', 'Sesame', 'Shellfish', 'Soy', 'Tree nuts']);
});

test('Part 4 manual weekly analysis drops selected-allergen meals and saving rejects them', { skip: skipDb }, async () => {
  await seed();
  const { body: meta } = await request(app).get('/api/meta').expect(200);
  const unsafe = Object.values(meta.meals).find((meal) =>
    meal.key && !meal.key.startsWith('fixture_') && meal.allergens?.includes('Gluten'));
  assert.ok(unsafe);
  const slotKey = `d0_${unsafe.slot}`;
  const plan = { [slotKey]: unsafe.key };

  const analyzed = await request(app).post('/api/week/analyze')
    .send({ plan, people: 1, allergens: ['Gluten'] }).expect(200);
  assert.equal(analyzed.body.plan[slotKey], undefined);

  const owner = await signIn({ email: 'part4-manual@test.local' });
  await owner.post('/api/weekly-plans')
    .send({ plan, people: 1, allergens: ['Gluten'] }).expect(400);
});

test('Part 4 private dishes are isolated between users and cannot be selected by another owner', { skip: skipDb }, async () => {
  await seed();
  const a = await signIn({ email: 'part4-a@test.local' });
  const b = await signIn({ email: 'part4-b@test.local' });
  const dish = (await b.post('/api/meals').send({
    name: 'B private breakfast', type: 'breakfast', price: 15, calories: 350,
  }).expect(201)).body;
  const key = `own:${dish._id}`;

  const hidden = await a.post('/api/week/analyze')
    .send({ plan: { d0_breakfast: key }, people: 1 }).expect(200);
  assert.equal(hidden.body.plan.d0_breakfast, undefined);
  await a.post('/api/weekly-plans')
    .send({ plan: { d0_breakfast: key }, people: 1 }).expect(400);
  const visible = await b.post('/api/week/analyze')
    .send({ plan: { d0_breakfast: key }, people: 1 }).expect(200);
  assert.equal(visible.body.plan.d0_breakfast, key);
});

test('Part 4 personal dish calories and cost are calculated separately by servings and people', { skip: skipDb }, async () => {
  await seed();
  const owner = await signIn({ email: 'part4-cost@test.local' });
  const dish = (await owner.post('/api/meals').send({
    name: 'Personal calorie test', type: 'breakfast', price: 12, calories: 420,
  }).expect(201)).body;
  const key = `own:${dish._id}`;

  const { body } = await owner.post('/api/week/analyze')
    .send({ plan: { d0_breakfast: key }, people: 3 }).expect(200);
  assert.equal(body.plan.d0_breakfast, key);
  assert.equal(body.daily.kcal, 60);
  assert.equal(body.ownTotal, 36);
  assert.deepEqual(body.ownItems.map((item) => [item.key, item.servings, item.cost]), [[key, 1, 36]]);
});

test('Part 4 personal dishes appear separately in weekly shopping lists', { skip: skipDb }, async () => {
  await seed();
  const owner = await signIn({ email: 'part4-list@test.local' });
  const { body: meta } = await request(app).get('/api/meta').expect(200);
  const breakfast = sharedMeal(meta, 'breakfast');
  const lunch = sharedMeal(meta, 'lunch');
  const dinner = sharedMeal(meta, 'dinner');
  assert.ok(breakfast && lunch && dinner);

  const dish = (await owner.post('/api/meals').send({
    name: 'Separate shopping dish', type: 'breakfast', price: 9, calories: 250,
  }).expect(201)).body;
  const plan = {};
  for (let day = 0; day < 7; day++) {
    plan[`d${day}_breakfast`] = breakfast.key;
    plan[`d${day}_lunch`] = lunch.key;
    plan[`d${day}_dinner`] = dinner.key;
  }
  plan.d0_breakfast = `own:${dish._id}`;

  const { body } = await owner.post('/api/shopping-lists/week')
    .send({ plan, people: 2 }).expect(200);
  assert.deepEqual(body.ownItems.map((item) => [item.nameEn, item.servings, item.cost]),
    [['Separate shopping dish', 1, 18]]);
  assert.equal(body.ownTotal, 18);
  assert.ok(Array.isArray(body.aisles));
  assert.ok(body.total >= 0);
});

test('Part 4 saved weekly plans preserve diet and allergen preferences when reopened', { skip: skipDb }, async () => {
  await seed();
  const owner = await signIn({ email: 'part4-preferences@test.local' });
  const { body: meta } = await request(app).get('/api/meta').expect(200);
  const ketoBreakfast = sharedMeal(meta, 'breakfast', (meal) =>
    meal.diets.includes('keto') && !meal.allergens.includes('Gluten'));
  assert.ok(ketoBreakfast, 'seed data should include a gluten-free keto breakfast');

  await owner.post('/api/weekly-plans').send({
    title: 'Part 4 preferences', plan: { d0_breakfast: ketoBreakfast.key },
    people: 1, diet: 'keto', allergens: ['Gluten'],
  }).expect(201);
  const stored = await WeeklyPlan.findOne({ title: 'Part 4 preferences' });
  assert.ok(stored);
  const { body: reopened } = await owner.get(`/api/weekly-plans/${stored._id}`).expect(200);
  assert.equal(reopened.diet, 'keto');
  assert.deepEqual(reopened.allergens, ['Gluten']);
  assert.equal(reopened.plan.d0_breakfast, ketoBreakfast.key);
});

test('Part 4 deleted personal dishes are omitted safely when a saved week is reopened', { skip: skipDb }, async () => {
  await seed();
  const owner = await signIn({ email: 'part4-deleted@test.local' });
  const dish = (await owner.post('/api/meals').send({
    name: 'Dish to delete', type: 'breakfast', price: 8, calories: 200,
  }).expect(201)).body;
  await owner.post('/api/weekly-plans').send({
    title: 'Part 4 deleted dish', plan: { d0_breakfast: `own:${dish._id}` }, people: 2,
  }).expect(201);

  await owner.delete(`/api/meals/${dish._id}`).expect(200);
  const stored = await WeeklyPlan.findOne({ title: 'Part 4 deleted dish' });
  assert.ok(stored);
  const { body: reopened } = await owner.get(`/api/weekly-plans/${stored._id}`).expect(200);
  assert.deepEqual(reopened.plan, {});
  assert.equal(reopened.mealCount, 0);
  assert.deepEqual(reopened.ownItems, []);
  assert.equal(reopened.ownTotal, 0);
  assert.equal(reopened.savedTotal, null);
  assert.equal(reopened.savedShop, null);
});

test('Part 4 daily plans apply selected allergens and expose only the signed-in owner dishes', { skip: skipDb }, async () => {
  await seed();
  const owner = await signIn({ email: 'part4-daily-owner@test.local' });
  const other = await signIn({ email: 'part4-daily-other@test.local' });

  const privateDish = (await owner.post('/api/meals').send({
    name: 'Owner daily private breakfast', type: 'breakfast', price: 10, calories: 300,
  }).expect(201)).body;
  const foreignDish = (await other.post('/api/meals').send({
    name: 'Foreign private breakfast secret', type: 'breakfast', price: 10, calories: 300,
  }).expect(201)).body;
  assert.ok(privateDish._id);
  assert.ok(foreignDish._id);

  const { body } = await owner.post('/api/generate-plan')
    .send({ budget: 100000, diet: 'balanced', allergens: ['Gluten'] })
    .expect(200);

  const chosen = Object.values(body.meals);
  assert.equal(chosen.length, 3);
  assert.ok(chosen.some((meal) => meal.mine === true && String(meal._id) === String(privateDish._id)),
    'a signed-in owner can use their own dish in a daily plan');
  for (const meal of chosen) {
    assert.ok(Array.isArray(meal.diets) && meal.diets.includes('balanced'));
    assert.ok(!(meal.allergens || []).some((value) => String(value).trim().toLowerCase() === 'gluten'));
    assert.notEqual(meal.name, 'Foreign private breakfast secret');
  }
});

test('Part 4 manual weekly analysis removes meals that do not fit the selected diet', { skip: skipDb }, async () => {
  await seed();
  const { body: meta } = await request(app).get('/api/meta').expect(200);
  const incompatible = Object.values(meta.meals).find((meal) =>
    meal.key && meal.slot === 'breakfast' && !meal.diets.includes('keto'));
  assert.ok(incompatible, 'seed data should include a breakfast that does not fit keto');

  const { body } = await request(app).post('/api/week/analyze')
    .send({ plan: { d0_breakfast: incompatible.key }, people: 1, diet: 'keto' })
    .expect(200);
  assert.equal(body.plan.d0_breakfast, undefined);

  const owner = await signIn({ email: 'part4-diet-save@test.local' });
  await owner.post('/api/weekly-plans')
    .send({ plan: { d0_breakfast: incompatible.key }, people: 1, diet: 'keto' })
    .expect(400);
});
