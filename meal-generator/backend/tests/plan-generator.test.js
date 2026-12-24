// FR-02 Plan Generator (Part 2)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../server');
const { skipDb, useTestDb, signIn, setSeedDate } = require('./helpers');

useTestDb();
setSeedDate(app);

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

test('FR-02 rejects removed allergen categories', { skip: skipDb }, async () => {
  for (const allergen of ['Sesame', 'Shellfish', 'Tree nuts']) {
    const response = await request(app).post('/api/generate-plan')
      .send({ budget: 500, allergens: [allergen] });
    assert.equal(response.status, 400);
    assert.match(response.body.message, /Eggs, Fish, Gluten, Milk, Peanuts, Soy/);
  }
});

test('FR-02 uses catalogue allergen tags when a legacy MongoDB meal is missing them', { skip: skipDb }, async () => {
  await seed();
  const { Meal } = require('../schemas');
  const { body: meta } = await request(app).get('/api/meta').expect(200);
  const onlyBreakfast = Object.values(meta.meals).find((meal) =>
    meal.slot === 'breakfast' && meal.allergens?.includes('Gluten'));
  assert.ok(onlyBreakfast, 'seed data should include a gluten-containing breakfast');

  // Simulate an older production record that predates allergen tags.
  await Meal.deleteMany({ type: 'breakfast', key: { $ne: onlyBreakfast.key } });
  await Meal.updateOne({ key: onlyBreakfast.key }, { $set: { allergens: [] } });

  const response = await request(app).post('/api/generate-plan')
    .send({ budget: 1000000, allergens: ['Gluten'] });
  assert.equal(response.status, 404, 'the only breakfast is unsafe according to the catalogue');
});

test('FR-02 catalog API ignores removed allergen tags in legacy MongoDB records', { skip: skipDb }, async () => {
  await seed();
  const { Meal } = require('../schemas');
  const { body: meta } = await request(app).get('/api/meta').expect(200);
  const target = Object.values(meta.meals)[0];
  assert.ok(target);

  // Simulate old MongoDB records that still contain removed allergen categories.
  await Meal.updateOne({ key: target.key }, {
    $set: { allergens: ['Sesame', 'Shellfish', 'Tree nuts'], ingredients: [] },
  });

  const { body: meals } = await request(app).get('/api/meals').expect(200);
  const listed = meals.find((meal) => meal.key === target.key);
  assert.deepEqual(listed.allergens, target.allergens);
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

test('FR-02 accepts multiple allergens in an array and excludes every selected allergen', { skip: skipDb }, async () => {
  for (let i = 0; i < 10; i++) {
    const res = await request(app).post('/api/generate-plan')
      .send({ budget: 500, allergens: ['Milk', 'Gluten'] });
    assert.equal(res.status, 200);
    for (const meal of Object.values(res.body.meals)) {
      const values = meal.allergens.map((value) => value.trim().toLowerCase());
      assert.ok(!values.includes('milk'));
      assert.ok(!values.includes('gluten'));
    }
  }
});

test('FR-02 accepts comma-separated legacy allergens', { skip: skipDb }, async () => {
  for (let i = 0; i < 10; i++) {
    const res = await request(app).post('/api/generate-plan')
      .send({ budget: 500, allergen: 'Milk, Gluten' });
    assert.equal(res.status, 200);
    for (const meal of Object.values(res.body.meals)) {
      const values = meal.allergens.map((value) => value.trim().toLowerCase());
      assert.ok(!values.includes('milk'));
      assert.ok(!values.includes('gluten'));
    }
  }
});

test('FR-02 normalizes whitespace, case and duplicates across both allergen fields', { skip: skipDb }, async () => {
  for (let i = 0; i < 10; i++) {
    const res = await request(app).post('/api/generate-plan').send({
      budget: 500,
      allergens: [' Milk ', 'GLUTEN', 'milk'],
      allergen: 'Milk, Eggs, gluten',
    });
    assert.equal(res.status, 200);
    for (const meal of Object.values(res.body.meals)) {
      const values = meal.allergens.map((value) => value.trim().toLowerCase());
      for (const selected of ['milk', 'gluten', 'eggs']) assert.ok(!values.includes(selected));
    }
  }
});

test('FR-02 rejects malformed and unknown allergen input', { skip: skipDb }, async () => {
  const malformed = await request(app).post('/api/generate-plan')
    .send({ budget: 500, allergens: 'Milk' });
  assert.equal(malformed.status, 400);
  const unknown = await request(app).post('/api/generate-plan')
    .send({ budget: 500, allergens: ['Coconut'] });
  assert.equal(unknown.status, 400);
  assert.match(unknown.body.message, /Eggs, Fish, Gluten, Milk, Peanuts, Soy/);
  const malformedLegacy = await request(app).post('/api/generate-plan')
    .send({ budget: 500, allergen: 'Milk,,Gluten' });
  assert.equal(malformedLegacy.status, 400);
});

test('FR-02 rejects invalid excludeMealIds', { skip: skipDb }, async () => {
  const notArray = await request(app).post('/api/generate-plan')
    .send({ budget: 500, excludeMealIds: 'not-an-array' });
  assert.equal(notArray.status, 400);
  const invalidId = await request(app).post('/api/generate-plan')
    .send({ budget: 500, excludeMealIds: ['not-an-object-id'] });
  assert.equal(invalidId.status, 400);
});

test('FR-02 excludes Milk and Gluten meals independently', { skip: skipDb }, async () => {
  for (const allergen of ['Milk', 'Gluten']) {
    for (let i = 0; i < 10; i++) {
      const res = await request(app).post('/api/generate-plan')
        .send({ budget: 500, allergens: [allergen] });
      assert.equal(res.status, 200);
      for (const meal of Object.values(res.body.meals)) {
        assert.ok(!meal.allergens.some((value) => value.trim().toLowerCase() === allergen.toLowerCase()));
      }
    }
  }
});

test('FR-02 accepts Balanced and Keto diets using the DIETS configuration', { skip: skipDb }, async () => {
  await seed();
  const balanced = await request(app).post('/api/generate-plan')
    .send({ budget: 100000, diet: 'balanced' });
  assert.equal(balanced.status, 200);

  const { body: meta } = await request(app).get('/api/meta');
  for (let i = 0; i < 10; i++) {
    const keto = await request(app).post('/api/generate-plan')
      .send({ budget: 100000, diet: 'keto' });
    assert.equal(keto.status, 200);
    for (const meal of Object.values(keto.body.meals)) {
      assert.ok(meta.meals[meal.key]?.diets.includes('keto'));
    }
  }
});

test('FR-02 rejects unknown and prototype-related diets', { skip: skipDb }, async () => {
  for (const diet of ['unknown-diet', '__proto__']) {
    const res = await request(app).post('/api/generate-plan').send({ budget: 500, diet });
    assert.equal(res.status, 400);
    assert.equal(res.body.message, 'Invalid diet');
  }
});

test('FR-02 returns 404 when no suitable meals remain for the selected diet', { skip: skipDb }, async () => {
  const res = await request(app).post('/api/generate-plan')
    .send({ budget: 1, diet: 'keto' });
  assert.equal(res.status, 404);
});

test('FR-02 own meals are accepted only for Balanced when diet compatibility is unknown', { skip: skipDb }, async () => {
  await seed();
  const agent = await signIn();
  const { Meal } = require('../schemas');
  const sharedIds = (await Meal.find({ key: { $type: 'string', $ne: '' } }).select('_id').lean())
    .map((meal) => String(meal._id));
  const ownMeals = await Meal.insertMany([
    { userId: agent.testUser._id, name: 'My breakfast', type: 'breakfast', price: 10, calories: 200, allergens: [] },
    { userId: agent.testUser._id, name: 'My lunch', type: 'lunch', price: 10, calories: 200, allergens: [] },
    { userId: agent.testUser._id, name: 'My dinner', type: 'dinner', price: 10, calories: 200, allergens: [] },
  ]);

  const keto = await agent.post('/api/generate-plan')
    .send({ budget: 500, diet: 'keto', excludeMealIds: sharedIds });
  assert.equal(keto.status, 404);

  const balanced = await agent.post('/api/generate-plan')
    .send({ budget: 500, diet: 'balanced', excludeMealIds: sharedIds });
  assert.equal(balanced.status, 200);
  assert.deepEqual(
    Object.values(balanced.body.meals).map((meal) => String(meal._id)).sort(),
    ownMeals.map((meal) => String(meal._id)).sort(),
  );
});

const { Price } = require('../schemas');
const seed = require('../seed');
setSeedDate(app);

// F-04 weekly planner coverage. Day 0 is Saturday; the plan uses 7 x 3 named slots.
test('F-04 rejects invalid weekly request data', async () => {
  assert.equal((await request(app).post('/api/week/analyze').send({ plan: [] })).status, 400);
  assert.equal((await request(app).post('/api/week/analyze').send({ plan: {}, people: 21 })).status, 400);
  assert.equal((await request(app).post('/api/week/cheapest').send({ people: 1, diet: '__proto__' })).status, 400);
  assert.equal((await request(app).post('/api/week/budget').send({ people: 1, budget: '500' })).body.notice, 'budget_invalid');
  for (const path of ['/api/week/cheapest', '/api/week/budget']) {
    for (const people of [undefined, '', 0, -1, 1.5, 21, 'abc']) {
      const { body } = await request(app).post(path).send({ people, budget: '500' }).expect(400);
      assert.equal(body.notice, 'people_invalid');
      assert.equal(body.message, 'Household size must be a whole number from 1 to 20');
    }
  }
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
