// FR-04 BMI & Calories (Part 4)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');
const { HealthCalculation } = require('../schemas');
const app = require('../server');
const seed = require('../seed');
const { skipDb, useTestDb, userRequest } = require('./helpers');

useTestDb({ authenticate: true });

test('FR-04 rejects non-positive body measurements', { skip: skipDb }, async () => {
  const res = await userRequest(app).post('/api/calculations').send({ weightKg: 70, heightCm: 0, age: 20 });
  assert.equal(res.status, 400);
});

test('FR-04 guest BMI calculations return results without saving or exposing history', { skip: skipDb }, async () => {
  const response = await request(app).post('/api/calculations')
    .send({ weightKg: 70, heightCm: 175, age: 22 })
    .expect(200);

  assert.equal(response.body.bmi, 22.9);
  assert.equal(response.body.saved, false);
  assert.equal(await HealthCalculation.countDocuments({}), 0);

  await request(app).get('/api/calculations').expect(401);
  const signedInHistory = await userRequest(app).get('/api/calculations').expect(200);
  assert.deepEqual(signedInHistory.body, []);
});

test('FR-04 BMI, category and daily calories', { skip: skipDb }, async () => {
  const res = await userRequest(app).post('/api/calculations').send({ weightKg: 70, heightCm: 175, age: 22 });
  assert.equal(res.status, 201);
  assert.equal(res.body.bmi, 22.9);
  assert.equal(res.body.bmiCategory, 'Normal');
  // (10*70 + 6.25*175 - 5*22 - 78) * 1.2 = 1926.9 -> 1927
  assert.equal(res.body.dailyCalories, 1927);
  assert.equal(res.body.calorieMethod, 'legacy_average_sedentary');

  const history = await userRequest(app).get('/api/calculations');
  assert.equal(history.body.length, 1);
});

test('FR-04 BMI categories', { skip: skipDb }, async () => {
  const cases = [
    [50, 180, 'Underweight'],
    [85, 175, 'Overweight'],
    [110, 170, 'Obese'],
  ];
  for (const [weightKg, heightCm, category] of cases) {
    const res = await userRequest(app).post('/api/calculations').send({ weightKg, heightCm, age: 30 });
    assert.equal(res.body.bmiCategory, category);
  }
});

const profile = { sex: 'f', age: 30, weightKg: 70, heightCm: 175, activity: 'sedentary', goal: 'maintain' };
const targetRequest = (body) => request(app).post('/api/nutrition/targets').send(body);

test('FR-04 shared profile calculation matches the weekly planner target', { skip: skipDb }, async () => {
  const sharedProfile = {
    sex: 'f', age: 21, weightKg: 60, heightCm: 165, activity: 'sedentary', goal: 'maintain',
  };
  const response = await userRequest(app).post('/api/calculations').send({
    weightKg: 60, heightCm: 165, age: 21, profile: sharedProfile,
  }).expect(201);
  const targets = await targetRequest({ diet: 'balanced', profile: sharedProfile }).expect(200);

  assert.equal(response.body.bmi, 22);
  assert.equal(response.body.dailyCalories, Math.round(targets.body.energy));
  assert.equal(response.body.dailyCalories, 1638);
  assert.equal(response.body.calorieMethod, 'personalized_profile');

  const history = await userRequest(app).get('/api/calculations').expect(200);
  assert.equal(history.body[0].dailyCalories, 1638);
  assert.equal(history.body[0].calorieMethod, 'personalized_profile');
});

test('FR-04 rejects a profile that does not match submitted BMI measurements', async () => {
  await userRequest(app).post('/api/calculations').send({
    weightKg: 61, heightCm: 165, age: 21,
    profile: { sex: 'f', age: 21, weightKg: 60, heightCm: 165, activity: 'sedentary', goal: 'maintain' },
  }).expect(400);
});



test('F-08 rejects invalid diets and incomplete or invalid profiles before reading the database', async () => {
  for (const diet of ['unsupported', '', null, ['balanced']]) await targetRequest({ diet }).expect(400);
  for (const field of Object.keys(profile)) await targetRequest({ profile: { ...profile, [field]: undefined } }).expect(400);
  for (const invalid of [{ age: 17 }, { age: 30.5 }, { heightCm: 0 }, { weightKg: [70] },
    { sex: ['f'] }, { activity: 'unknown' }, { goal: 'unknown' }]) {
    await targetRequest({ profile: { ...profile, ...invalid } }).expect(400);
  }
  await targetRequest({ profile: [] }).expect(400);
  await targetRequest([]).expect(400);
});

test('F-08 calculates personal targets without persisting submitted details', { skip: skipDb }, async () => {
  await seed();
  const snapshot = async () => {
    const db = mongoose.connection.db;
    const names = (await db.listCollections({}, { nameOnly: true }).toArray()).map(({ name }) => name).sort();
    return Promise.all(names.map(async (name) => [name, await db.collection(name).countDocuments()]));
  };
  const before = await snapshot();
  const response = await targetRequest({ diet: 'balanced', profile: { ...profile, weightKg: '70', privateNote: 'discard' } })
    .expect(200).expect('Cache-Control', 'no-store');
  assert.deepEqual(response.body.profile, profile);
  assert.equal(response.body.energy, 1779.3);
  assert.equal(response.body.targets.find(({ key }) => key === 'protein_g').min, 58);
  assert.deepEqual((await userRequest(app).get('/api/calculations').expect(200)).body, []);
  assert.deepEqual(await snapshot(), before);
});

test('F-08 changes estimates with activity, sex and goal', { skip: skipDb }, async () => {
  const estimate = async (fields) => (await targetRequest({ profile: { ...profile, ...fields } }).expect(200)).body.energy;
  const baseline = await estimate({});
  assert.ok(await estimate({ activity: 'active' }) > baseline);
  assert.ok(await estimate({ sex: 'm' }) > baseline);
  assert.equal(await estimate({ goal: 'gain' }), baseline + 300);
  assert.equal(await estimate({ goal: 'lose' }), baseline - 500);
});

test('F-08 accepts all seven diets and returns reference targets without a profile', { skip: skipDb }, async () => {
  await seed();
  const diets = ['balanced', 'keto', 'tayyibat', 'vegetarian', 'christian_fasting', 'high_protein', 'diabetes'];
  const { body: meta } = await request(app).get('/api/meta').expect(200);
  assert.deepEqual(meta.diets.map(({ key }) => key), diets);
  for (const diet of diets) {
    const { body } = await targetRequest({ diet, profile: null }).expect(200);
    assert.equal(body.diet, diet);
    assert.equal(body.profile, null);
    assert.equal(body.energy, null);
    assert.ok(body.targets.some(({ key }) => key === 'kcal'));
    if (diet === 'keto') assert.equal(body.targets.find(({ key }) => key === 'net_carbs_g').max, 50);
  }
  assert.equal((await targetRequest({}).expect(200)).body.diet, 'balanced');
});

test('F-08 weekly analysis uses personal targets and ignores meals outside the selected diet', { skip: skipDb }, async () => {
  await seed();
  const { body: meta } = await request(app).get('/api/meta').expect(200);
  const meals = Object.values(meta.meals);
  const allowed = meals.find((meal) => meal.diets.includes('vegetarian'));
  const excluded = meals.find((meal) => !meal.diets.includes('vegetarian'));
  assert.ok(allowed && excluded);
  const plan = { [`d0_${allowed.slot}`]: allowed.key, [`d1_${excluded.slot}`]: excluded.key };
  const { body } = await request(app).post('/api/week/analyze').send({ diet: 'vegetarian', profile, plan }).expect(200);
  assert.deepEqual(body.plan, { [`d0_${allowed.slot}`]: allowed.key });
  assert.equal(body.checks.find(({ target }) => target.key === 'protein_g').target.min, 58);
  assert.equal(Object.hasOwn(body, 'profile'), false);
});

test('FR-04 rejects unrealistic, missing, malformed and non-finite BMI inputs without saving history', { skip: skipDb }, async () => {
  const invalidBodies = [
    { weightKg: 0.1, heightCm: 33, age: 99 }, // confirmed example: negative calories
    { weightKg: 0.1, heightCm: 33, age: 16000 }, // confirmed example: extreme age
    { weightKg: 0, heightCm: 175, age: 22 },
    { weightKg: -1, heightCm: 175, age: 22 },
    { weightKg: 70, heightCm: 0, age: 22 },
    { weightKg: 70, heightCm: -1, age: 22 },
    { weightKg: 70, heightCm: 175, age: 0 },
    { weightKg: 70, heightCm: 175, age: -1 },
    { weightKg: 29.9, heightCm: 175, age: 22 },
    { weightKg: 250.1, heightCm: 175, age: 22 },
    { weightKg: 70, heightCm: 119.9, age: 22 },
    { weightKg: 70, heightCm: 230.1, age: 22 },
    { weightKg: 70, heightCm: 175, age: 17 },
    { weightKg: 70, heightCm: 175, age: 101 },
    { weightKg: 70, heightCm: 175, age: 22.5 },
    { weightKg: '70', heightCm: 175, age: 22 },
    { weightKg: 70, heightCm: '175', age: 22 },
    { weightKg: 70, heightCm: 175, age: '22' },
    { weightKg: null, heightCm: 175, age: 22 }, // JSON representation of NaN/Infinity is null
    { weightKg: 70, heightCm: null, age: 22 },
    { weightKg: 70, heightCm: 175, age: null },
    { heightCm: 175, age: 22 },
    { weightKg: 70, age: 22 },
    { weightKg: 70, heightCm: 175 },
  ];

  for (const body of invalidBodies) {
    const response = await userRequest(app).post('/api/calculations').send(body);
    assert.equal(response.status, 400, JSON.stringify(body));
  }

  const history = await userRequest(app).get('/api/calculations').expect(200);
  assert.deepEqual(history.body, []);
});

test('FR-04 rejects invalid calculated numeric results before persistence', () => {
  const isValid = app.locals.isValidBmiResult;
  assert.equal(isValid({ bmi: 22.9, bmr: 1605.75, dailyCalories: 1927 }), true);
  for (const invalid of [
    { bmi: NaN, bmr: 1600, dailyCalories: 1900 },
    { bmi: Infinity, bmr: 1600, dailyCalories: 1900 },
    { bmi: 22, bmr: NaN, dailyCalories: 1900 },
    { bmi: 22, bmr: 1600, dailyCalories: Infinity },
    { bmi: 22, bmr: 1600, dailyCalories: 0 },
    { bmi: 22, bmr: 1600, dailyCalories: -1 },
  ]) assert.equal(isValid(invalid), false);
});
test('FR-04 rejects non-finite and non-numeric BMI values at the validation boundary', () => {
  const validate = app.locals.validateBmiInputs;
  const valid = { weightKg: 70, heightCm: 175, age: 22 };
  for (const [field, value] of [
    ['weightKg', NaN], ['weightKg', Infinity], ['weightKg', -Infinity], ['weightKg', '70'],
    ['heightCm', NaN], ['heightCm', Infinity], ['heightCm', -Infinity], ['heightCm', '175'],
    ['age', NaN], ['age', Infinity], ['age', -Infinity], ['age', '22'], ['age', 22.5],
  ]) {
    assert.ok(validate({ ...valid, [field]: value }), `${field}: ${String(value)}`);
  }
  assert.equal(validate(valid), null);
  assert.equal(validate({ ...valid, weightKg: 30 }), null);
  assert.equal(validate({ ...valid, weightKg: 250 }), null);
  assert.equal(validate({ ...valid, heightCm: 120 }), null);
  assert.equal(validate({ ...valid, heightCm: 230 }), null);
  assert.equal(validate({ ...valid, age: 18 }), null);
  assert.equal(validate({ ...valid, age: 100 }), null);
});

