// F-11: real cookie sessions and account ownership, using two independent users.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
const app = require('../server');
const { User, Meal, SavedPlan, WeeklyPlan, HealthCalculation, ShoppingList } = require('../schemas');
const { skipDb, useTestDb, signIn } = require('./helpers');
const seed = require('../seed');
useTestDb();
app.locals.today = '2026-11-01';
const validWeek = { d0_breakfast: 'shakshuka', d0_lunch: 'koshari' };
const measurements = { weightKg: 70, heightCm: 175, age: 22 };
const newMeal = { name: 'Private meal', type: 'lunch', price: 5, calories: 300 };

async function accounts() {
  const a = await signIn({ email: 'person-a@test.local', name: 'Person A' });
  const b = await signIn({ email: 'person-b@test.local', name: 'Person B' });
  return { a, b, aId: String(a.testUser._id), bId: String(b.testUser._id) };
}
async function mealIds() {
  const meals = await Meal.find({ key: { $exists: true } });
  return Object.fromEntries(['breakfast', 'lunch', 'dinner'].map((slot) =>
    [slot, String(meals.find((meal) => meal.type === slot)._id)]));
}

test('F-11 every private endpoint rejects absent and forged sessions', async () => {
  const id = '0123456789abcdef01234567';
  const routes = [
    ['get', '/api/plans'], ['post', '/api/plans'], ['delete', `/api/plans/${id}`],
    ['get', '/api/weekly-plans'], ['post', '/api/weekly-plans'],
    ['get', `/api/weekly-plans/${id}`], ['delete', `/api/weekly-plans/${id}`],
    ['get', '/api/calculations'], // History remains private; guests can POST calculations without saving them.
    ['get', '/api/shopping-lists'], ['post', '/api/shopping-lists'],
    ['patch', `/api/shopping-lists/${id}/items/${id}`],
    ['delete', `/api/shopping-lists/${id}/items/${id}`],
    ['post', '/api/meals'], ['delete', `/api/meals/${id}`],
  ];
  for (const [method, path] of routes) {
    await request(app)[method](path).expect(401).expect('Cache-Control', 'no-store');
    await request(app)[method](path).set('Cookie', 'session=forged').expect(401);
  }
});

test('F-11 the single User model defaults to user and permits only user/admin roles', () => {
  const user = new User({ email: 'user@test.local', name: 'User', passwordHash: bcrypt.hashSync('test-password', 4) });
  assert.equal(user.role, 'user');
  assert.equal(user.validateSync(), undefined);
  user.role = 'owner';
  assert.ok(user.validateSync());
});

test('F-11 regular login restores a safe user, normalizes email and ignores requested roles', { skip: skipDb }, async () => {
  const { a, aId } = await accounts();
  const agent = request.agent(app);
  const response = await agent.post('/api/auth/login')
    .send({ email: ' PERSON-A@test.local ', password: 'fixture-test-password', role: 'admin', userId: 'forged' }).expect(200);
  assert.deepEqual(Object.keys(response.body.user).sort(), ['_id', 'email', 'name', 'role']);
  assert.equal(response.body.user._id, aId);
  assert.equal(response.body.user.role, 'user');
  assert.equal(response.body.user.email, 'person-a@test.local');
  assert.ok(!JSON.stringify(response.body).includes('password'));
  const cookie = response.headers['set-cookie'][0];
  assert.ok(cookie.includes('HttpOnly') && cookie.includes('SameSite=Strict'));
  const claims = jwt.decode(cookie.split(';')[0].slice(8));
  assert.equal(claims.exp - claims.iat, 43200);
  assert.equal(claims.role, undefined);
  assert.equal((await agent.get('/api/auth/me').expect(200).expect('Cache-Control', 'no-store')).body.user._id, aId);
  await agent.post('/api/auth/logout').expect(200);
  assert.equal((await agent.get('/api/auth/me')).body.user, null);
  await agent.get('/api/plans').expect(401);
  await a.get('/api/plans').expect(200); // another valid session still identifies the same account
});

test('F-11 wrong passwords and unknown email addresses return the same generic failure', { skip: skipDb }, async () => {
  await accounts();
  const wrong = await request(app).post('/api/auth/login').send({ email: 'person-a@test.local', password: 'wrong' }).expect(401);
  const absent = await request(app).post('/api/auth/login').send({ email: 'absent@test.local', password: 'wrong' }).expect(401);
  assert.deepEqual(wrong.body, absent.body);
});

test('F-11 regular users cannot use admin endpoints or request-body privilege escalation', { skip: skipDb }, async () => {
  const { a } = await accounts();
  for (const path of ['/api/admin/meals', '/api/admin/meals/0123456789abcdef01234567',
    '/api/admin/products', '/api/admin/products/rice']) {
    await a.post(path).send({ ...newMeal, role: 'admin' }).expect(403);
  }
  await a.delete('/api/admin/products/rice').expect(403);
  await a.delete('/api/admin/meals/0123456789abcdef01234567').expect(403);
});

test('F-11 expired and deleted-account sessions cannot read private records', { skip: skipDb }, async () => {
  const { a, aId } = await accounts();
  const expired = jwt.sign({ sub: aId }, process.env.JWT_SECRET, { expiresIn: -1 });
  await request(app).get('/api/plans').set('Cookie', `session=${expired}`).expect(401);
  await User.deleteOne({ _id: aId });
  await a.get('/api/plans').expect(401);
});

test('F-11 saved plans use server ownership, hide other users and reject foreign deletions', { skip: skipDb }, async () => {
  const { a, b, aId, bId } = await accounts();
  const ids = await mealIds();
  const other = (await b.post('/api/plans').send({ mealIds: ids }).expect(201)).body;
  const own = (await a.post('/api/plans').send({ mealIds: ids, userId: bId }).expect(201)).body;
  assert.equal(own.userId, aId);
  const listed = await a.get(`/api/plans?userId=${bId}`).expect(200);
  assert.deepEqual(listed.body.map((plan) => plan._id), [own._id]);
  await a.delete(`/api/plans/${other._id}?userId=${bId}`).expect(404);
  assert.ok(await SavedPlan.findById(other._id));
  await b.delete(`/api/plans/${other._id}`).expect(200);
  await a.delete(`/api/plans/${own._id}`).expect(200);
});

test('F-11 saving a daily plan cannot copy another user custom meal', { skip: skipDb }, async () => {
  const { a, b } = await accounts();
  const other = (await b.post('/api/meals').send(newMeal).expect(201)).body;
  const ids = await mealIds();
  await a.post('/api/plans').send({ mealIds: { ...ids, lunch: other._id } }).expect(404);
  assert.equal(await SavedPlan.countDocuments(), 0);
});

test('F-11 weeks are isolated on save, list, view and delete, including known foreign IDs', { skip: skipDb }, async () => {
  await seed();
  const { a, b, aId, bId } = await accounts();
  const other = (await b.post('/api/weekly-plans').send({ plan: validWeek, people: 2, title: 'B week' }).expect(201)).body;
  const own = (await a.post('/api/weekly-plans').send({ plan: validWeek, people: 1, title: 'A week', userId: bId }).expect(201)).body;
  assert.equal(own.userId, aId);
  const list = (await a.get(`/api/weekly-plans?userId=${bId}`).expect(200)).body;
  assert.deepEqual(list.map((week) => week._id), [own._id]);
  await a.get(`/api/weekly-plans/${other._id}`).expect(404);
  await a.delete(`/api/weekly-plans/${other._id}`).expect(404);
  assert.ok(await WeeklyPlan.findById(other._id));
  await a.get(`/api/weekly-plans/${own._id}`).expect(200);
  await b.delete(`/api/weekly-plans/${other._id}`).expect(200);
});

test('F-11 BMI history belongs only to the signed-in account', { skip: skipDb }, async () => {
  const { a, b, aId, bId } = await accounts();
  await b.post('/api/calculations').send(measurements).expect(201);
  const own = (await a.post('/api/calculations').send({ ...measurements, weightKg: 85, userId: bId }).expect(201)).body;
  assert.equal(own.userId, aId);
  const history = (await a.get(`/api/calculations?userId=${bId}`).expect(200)).body;
  assert.deepEqual(history.map((row) => row._id), [own._id]);
  assert.equal(history[0].weightKg, 85);
});

test('F-11 shopping lists and item updates/deletions are restricted to their owner', { skip: skipDb }, async () => {
  const { a, b, aId, bId } = await accounts();
  const other = (await b.post('/api/shopping-lists').send({ items: [{ name: 'B rice', estimatedPrice: 20 }] }).expect(201)).body;
  assert.deepEqual((await a.get('/api/shopping-lists').expect(200)).body.items, []);
  const own = (await a.post('/api/shopping-lists').send({ userId: bId, items: [{ name: 'A beans', estimatedPrice: 10 }] }).expect(201)).body;
  assert.equal(own.userId, aId);
  const otherPath = `/api/shopping-lists/${other._id}/items/${other.items[0]._id}`;
  await a.patch(otherPath).send({ purchased: true, userId: bId }).expect(404);
  await a.delete(otherPath).expect(404);
  assert.equal((await ShoppingList.findById(other._id)).items[0].purchased, false);
  assert.equal((await a.get(`/api/shopping-lists?userId=${bId}`)).body._id, own._id);
  await b.patch(otherPath).send({ purchased: true }).expect(200);
  await b.delete(otherPath).expect(200);
});

test('F-11 custom meals cannot spoof ownership or catalog keys, and are invisible to other accounts', { skip: skipDb }, async () => {
  const { a, b, aId, bId } = await accounts();
  const other = (await b.post('/api/meals').send({ ...newMeal, userId: aId, key: 'catalog_spoof', role: 'admin' }).expect(201)).body;
  assert.equal(other.userId, bId);
  assert.equal(other.key, undefined);
  const aMeals = (await a.get(`/api/meals?userId=${bId}`).expect(200)).body;
  assert.ok(!aMeals.some((meal) => meal._id === other._id));
  const publicMeals = (await request(app).get('/api/meals').expect(200)).body;
  assert.ok(!publicMeals.some((meal) => meal._id === other._id));
  assert.ok((await b.get('/api/meals')).body.some((meal) => meal._id === other._id));
  await a.delete(`/api/meals/${other._id}`).expect(404);
  assert.ok(await Meal.findById(other._id));
  await b.delete(`/api/meals/${other._id}`).expect(200);
});

test('F-11 public day generation cannot leak another account custom meals', { skip: skipDb }, async () => {
  const { a, b } = await accounts();
  for (const type of ['breakfast', 'lunch', 'dinner']) {
    await b.post('/api/meals').send({ ...newMeal, name: `B ${type}`, type, price: 0 }).expect(201);
  }
  await request(app).post('/api/generate-plan').send({ budget: 1 }).expect(404);
  await a.post('/api/generate-plan').send({ budget: 1 }).expect(404);
  const ownPlan = (await b.post('/api/generate-plan').send({ budget: 1 }).expect(200)).body;
  assert.ok(Object.values(ownPlan.meals).every((meal) => meal.name.startsWith('B ')));
});

test('F-11 shared catalog stays public and can be managed only through admin endpoints', { skip: skipDb }, async () => {
  const { a, b } = await accounts();
  const admin = await signIn({ email: 'catalog-admin@test.local', role: 'admin' });
  const catalog = (await admin.post('/api/admin/meals').send(newMeal).expect(201)).body;
  assert.ok(catalog.key);
  for (const agent of [request(app), a, b]) {
    assert.ok((await agent.get('/api/meals').expect(200)).body.some((meal) => meal._id === catalog._id));
  }
  await a.delete(`/api/meals/${catalog._id}`).expect(404);
  await admin.delete(`/api/meals/${catalog._id}`).expect(404);
  const custom = (await b.post('/api/meals').send(newMeal).expect(201)).body;
  await admin.post(`/api/admin/meals/${custom._id}`).send(newMeal).expect(404);
  await admin.delete(`/api/admin/meals/${custom._id}`).expect(404);
  await admin.post(`/api/admin/meals/${catalog._id}`).send({ ...newMeal, price: 7 }).expect(200);
  await admin.delete(`/api/admin/meals/${catalog._id}`).expect(200);
});

test('F-11 unowned legacy records remain stored but are never exposed or assigned on login', { skip: skipDb }, async () => {
  await seed();
  const ids = await mealIds();
  const meals = {};
  for (const [slot, id] of Object.entries(ids)) meals[slot] = (await Meal.findById(id)).toObject();
  const legacyDay = await SavedPlan.create({ meals, totalPrice: 50, totalCalories: 900 });
  const legacyWeek = await WeeklyPlan.create({ title: 'Legacy week', people: 2, plan: validWeek });
  const legacyBmi = await HealthCalculation.create({ ...measurements, bmi: 22.9, bmiCategory: 'Normal', dailyCalories: 1927 });
  const legacyList = await ShoppingList.create({ items: [{ name: 'Legacy item', estimatedPrice: 10 }] });
  const legacyMeal = await Meal.create(newMeal);
  const { a, b } = await accounts();
  for (const agent of [a, b]) {
    assert.deepEqual((await agent.get('/api/plans')).body, []);
    assert.deepEqual((await agent.get('/api/weekly-plans')).body, []);
    assert.deepEqual((await agent.get('/api/calculations')).body, []);
    assert.deepEqual((await agent.get('/api/shopping-lists')).body.items, []);
    assert.ok(!(await agent.get('/api/meals')).body.some((meal) => meal._id === String(legacyMeal._id)));
    await agent.delete(`/api/plans/${legacyDay._id}`).expect(404);
    await agent.get(`/api/weekly-plans/${legacyWeek._id}`).expect(404);
    await agent.delete(`/api/meals/${legacyMeal._id}`).expect(404);
  }
  for (const [Model, doc] of [[SavedPlan, legacyDay], [WeeklyPlan, legacyWeek], [HealthCalculation, legacyBmi],
    [ShoppingList, legacyList], [Meal, legacyMeal]]) {
    const retained = await Model.findById(doc._id);
    assert.ok(retained);
    assert.equal(retained.userId, undefined);
  }
});

test('F-11 nutrition and shopping ticks use different browser keys for two accounts', async () => {
  const { readNutrition, writeNutrition } = await import('../../frontend/src/account-storage.js');
  const { readWeekTicks, writeWeekTicks } = await import('../../frontend/src/components/ShoppingList/week-list-utils.js');
  const values = new Map();
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const defaults = { diet: 'balanced', profile: null };
  values.set('nutrition', JSON.stringify({ diet: 'keto', profile: { weightKg: 99 } }));
  values.set('week-ticks', JSON.stringify({ week: 'legacy', items: ['rice'] }));
  assert.deepEqual(readNutrition(storage, 'a'), defaults);
  assert.deepEqual(readWeekTicks(storage, 'a'), { week: '', items: [] });
  const first = { diet: 'keto', profile: { weightKg: 70 } };
  const second = { diet: 'vegetarian', profile: { weightKg: 85 } };
  writeNutrition(storage, 'a', first);
  writeNutrition(storage, 'b', second);
  assert.deepEqual(readNutrition(storage, 'a'), first);
  assert.deepEqual(readNutrition(storage, 'b'), second);
  assert.deepEqual(readNutrition(storage, null), defaults);
  writeWeekTicks(storage, { week: 'A week', items: ['rice'] }, 'a');
  writeWeekTicks(storage, { week: 'B week', items: ['beans'] }, 'b');
  assert.deepEqual(readWeekTicks(storage, 'a'), { week: 'A week', items: ['rice'] });
  assert.deepEqual(readWeekTicks(storage, 'b'), { week: 'B week', items: ['beans'] });
  const before = values.size;
  writeNutrition(storage, null, first);
  writeWeekTicks(storage, { week: 'guest', items: [] }, null);
  assert.equal(values.size, before);
  values.set('nutrition:a', '{bad json');
  assert.deepEqual(readNutrition(storage, 'a'), defaults);
});
