// F-06 integration and security regressions. Existing F-05 tests remain unchanged.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
const app = require('../server');
const { User, WeeklyPlan, SavedPlan, Meal, Staple, Price, Retraction } = require('../schemas');
const seed = require('../seed');
const { skipDb, useTestDb, setSeedDate } = require('./helpers');
useTestDb();
setSeedDate(app);
const adminEmail = 'admin-f06@test.local';
const password = 'test-password-f06';
const dish = { name: 'Test rice dish', type: 'lunch', price: 10, calories: 400 };
const product = { name: 'Okra', nameAr: 'Okra', unit: 'kg', foodGroup: 'vegetables', prices: { carrefour_eg: 30 } };
const week = { d0_breakfast: 'shakshuka', d0_lunch: 'koshari' };
async function signIn() {
  await User.create({ email: adminEmail, name: 'Test Admin', role: 'admin', passwordHash: await bcrypt.hash(password, 4) });
  const agent = request.agent(app);
  assert.equal((await agent.post('/api/auth/login').send({ email: adminEmail, password })).status, 200);
  return agent;
}

test('F-06 anonymous and forged sessions cannot call any admin write endpoint', async () => {
  for (const path of ['/api/admin/meals', '/api/admin/meals/0123456789abcdef01234567', '/api/admin/products', '/api/admin/products/rice']) {
    assert.equal((await request(app).post(path).send({})).status, 401);
    assert.equal((await request(app).post(path).set('Cookie', 'session=forged').send({})).status, 401);
  }
  for (const path of ['/api/admin/meals/0123456789abcdef01234567', '/api/admin/products/rice']) {
    assert.equal((await request(app).delete(path)).status, 401);
  }
  assert.equal((await request(app).get('/api/auth/me')).body.user, null);
});

test('F-06 rejects missing, injection, malformed or overlong login credentials', async () => {
  for (const body of [{}, { email: adminEmail }, { email: '', password }, { email: 'bad-email', password },
    { email: { $gt: '' }, password }, { email: adminEmail, password: {} }, { email: adminEmail, password: '' },
    { email: adminEmail, password: 'x'.repeat(73) }]) {
    assert.equal((await request(app).post('/api/auth/login').send(body)).status, 400);
  }
});

test('F-06 weekly validation rejects malformed input for authenticated accounts', { skip: skipDb }, async () => {
  const owner = await signIn();
  for (const body of [{}, { plan: [] }, { plan: {} }, { plan: week, people: 0 }, { plan: week, people: 21 },
    { plan: week, people: 1.5 }, { plan: week, title: 3 }, { plan: week, title: 'x'.repeat(121) },
    { plan: { d7_lunch: 'koshari' } }, { plan: { d0_lunch: { $ne: '' } } }]) {
    assert.equal((await owner.post('/api/weekly-plans').send(body)).status, 400);
  }
  assert.equal((await owner.get('/api/weekly-plans/invalid')).status, 400);
  assert.equal((await owner.delete('/api/weekly-plans/invalid')).status, 400);
});

test('F-06 model rejects plaintext password storage and fractional households', () => {
  assert.ok(new User({ email: adminEmail, name: 'Admin', passwordHash: password }).validateSync());
  assert.ok(new WeeklyPlan({ title: 'Week', people: 1.5, plan: week }).validateSync());
});

test('F-06 login and logout use production cookie flags and exactly 12-hour tokens', () => {
  const code = `
    const assert = require('node:assert/strict');
    const request = require('supertest');
    const bcrypt = require('bcryptjs');
    const jwt = require('jsonwebtoken');
    const app = require('./server');
    const { User } = require('./schemas');
    User.findOne = () => ({ select: async () => ({ _id: '0123456789abcdef01234567', email: 'a@test.local', name: 'Admin', role: 'admin', passwordHash: bcrypt.hashSync('test-only-password', 4) }) });
    (async () => {
      const login = await request(app).post('/api/auth/login').send({ email: 'a@test.local', password: 'test-only-password' });
      assert.equal(login.status, 200);
      const cookie = login.headers['set-cookie'][0];
      for (const flag of ['HttpOnly', 'Secure', 'SameSite=None', 'Path=/api', 'Max-Age=43200']) assert.ok(cookie.includes(flag), 'missing cookie flag');
      const token = jwt.verify(cookie.split(';')[0].slice(8), process.env.JWT_SECRET);
      assert.equal(token.exp - token.iat, 43200);
      const logout = await request(app).post('/api/auth/logout');
      const clear = logout.headers['set-cookie'][0];
      assert.ok(clear.startsWith('session=;'));
      for (const flag of ['HttpOnly', 'Secure', 'SameSite=None', 'Path=/api', 'Expires=Thu, 01 Jan 1970']) assert.ok(clear.includes(flag), 'missing logout flag');
    })().catch(() => { console.error('Production session check failed'); process.exitCode = 1; });
  `;
  execFileSync(process.execPath, ['-e', code], {
    cwd: require('node:path').join(__dirname, '..'),
    env: { ...process.env, NODE_ENV: 'production', JWT_SECRET: crypto.randomBytes(32).toString('hex') },
    timeout: 20000, stdio: 'pipe',
  });
});

test('F-06 successful login normalizes email, hides hashes, authenticates and logs out', { skip: skipDb }, async () => {
  await signIn();
  const admin = request.agent(app);
  const login = await admin.post('/api/auth/login').send({ email: ' ADMIN-F06@test.local ', password });
  assert.equal(login.status, 200);
  assert.equal(login.body.user.email, adminEmail);
  assert.ok(!JSON.stringify(login.body).includes('password'));
  const cookie = login.headers['set-cookie'][0];
  assert.ok(cookie.includes('HttpOnly') && cookie.includes('SameSite=Strict'));
  assert.ok(!cookie.includes('Secure'));
  const claims = jwt.decode(cookie.split(';')[0].slice(8));
  assert.equal(claims.exp - claims.iat, 43200);
  assert.equal((await admin.get('/api/auth/me')).body.user.role, 'admin');
  assert.equal((await admin.post('/api/auth/logout')).status, 200);
  assert.equal((await admin.get('/api/auth/me')).body.user, null);
  assert.equal((await admin.post('/api/admin/meals').send(dish)).status, 401);
});

test('F-06 deleted users and expired or invalid JWT subjects cannot authorize writes', { skip: skipDb }, async () => {
  const admin = await signIn();
  await User.deleteMany();
  assert.equal((await admin.get('/api/auth/me')).body.user, null);
  assert.equal((await admin.post('/api/admin/meals').send(dish)).status, 401);
  const wrong = jwt.sign({ sub: '0123456789abcdef01234567' }, process.env.JWT_SECRET, { expiresIn: -1 });
  assert.equal((await request(app).post('/api/admin/meals').set('Cookie', `session=${wrong}`).send(dish)).status, 401);
  const invalidSubject = jwt.sign({ sub: 'bad-id' }, process.env.JWT_SECRET);
  assert.equal((await request(app).get('/api/auth/me').set('Cookie', `session=${invalidSubject}`)).body.user, null);
});

test('F-06 first-start bootstrap stores a bcrypt hash, normalizes email and preserves existing credentials', { skip: skipDb }, async () => {
  const previous = { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD };
  try {
    process.env.ADMIN_EMAIL = ' BOOTSTRAP@test.local ';
    process.env.ADMIN_PASSWORD = 'bootstrap-test-password';
    await app.locals.ensureAdmin();
    const stored = await User.findOne({ email: 'bootstrap@test.local' }).select('+passwordHash');
    assert.equal(await bcrypt.compare(process.env.ADMIN_PASSWORD, stored.passwordHash), true);
    assert.equal(bcrypt.getRounds(stored.passwordHash), 12);
    assert.ok(!(await User.findById(stored._id)).passwordHash);
    const originalHash = stored.passwordHash;
    process.env.ADMIN_PASSWORD = 'different-test-password';
    await app.locals.ensureAdmin();
    assert.equal((await User.findById(stored._id).select('+passwordHash')).passwordHash, originalHash);
    assert.equal(await User.countDocuments(), 1);
    await User.deleteMany();
    process.env.ADMIN_PASSWORD = 'short';
    await assert.rejects(app.locals.ensureAdmin());
    assert.equal(await User.countDocuments(), 0);
  } finally {
    if (previous.email === undefined) delete process.env.ADMIN_EMAIL; else process.env.ADMIN_EMAIL = previous.email;
    if (previous.password === undefined) delete process.env.ADMIN_PASSWORD; else process.env.ADMIN_PASSWORD = previous.password;
  }
});

test('F-06 ten failures lock email/IP for a full 15 minutes; success resets failures', { skip: skipDb }, async () => {
  await signIn();
  const realNow = Date.now;
  let clock = realNow();
  Date.now = () => clock;
  const login = (pass, email = adminEmail) => request(app).post('/api/auth/login').send({ email, password: pass });
  try {
    for (let i = 0; i < 9; i++) assert.equal((await login('wrong')).status, 401);
    assert.equal((await login(password)).status, 200); // clears the first nine
    assert.equal((await login('wrong')).status, 401);
    clock += 14 * 60000;
    for (let i = 0; i < 9; i++) assert.equal((await login('wrong')).status, 401);
    const locked = await login(password);
    assert.equal(locked.status, 429);
    assert.equal(Number(locked.headers['retry-after']), 900);
    assert.equal((await login('wrong', 'unknown-f06@test.local')).status, 401);
    clock += 14 * 60000;
    assert.equal((await login(password)).status, 429);
    clock += 60001;
    assert.equal((await login(password)).status, 200);
    assert.equal((await login('wrong')).status, 401);
  } finally { Date.now = realNow; }
});

test('F-06 concurrent failures do not lose counts or permit a locked login', { skip: skipDb }, async () => {
  const email = 'concurrent-f06@test.local';
  await User.create({ email, name: 'Admin', role: 'admin', passwordHash: await bcrypt.hash(password, 4) });
  const results = await Promise.all(Array.from({ length: 14 }, () => request(app).post('/api/auth/login').send({ email, password: 'wrong' })));
  assert.equal(results.filter((r) => r.status === 401).length, 10);
  assert.ok(results.every((r) => [401, 429].includes(r.status)));
  assert.equal((await request(app).post('/api/auth/login').send({ email, password })).status, 429);
});

test('F-06 non-admin accounts cannot use an existing session to manage data', { skip: skipDb }, async () => {
  const admin = await signIn();
  await User.collection.updateOne({ email: adminEmail }, { $set: { role: 'visitor' } });
  assert.equal((await admin.post('/api/admin/meals').send(dish)).status, 403);
});

test('F-06 saves, lists newest first, reopens and deletes weeks separately from daily plans', { skip: skipDb }, async () => {
  const owner = await signIn();
  await seed();
  const saved = await owner.post('/api/weekly-plans').send({ plan: week, people: 2, title: 'First week', total: 1 });
  assert.equal(saved.status, 201);
  assert.deepEqual(saved.body.plan, week);
  assert.equal(saved.body.people, 2);
  await WeeklyPlan.updateOne({ _id: saved.body._id }, { $set: { createdAt: new Date('2020-01-01') } });
  const second = await owner.post('/api/weekly-plans').send({ plan: week, title: '' });
  assert.equal(second.status, 201);
  assert.equal(second.body.title, app.locals.today);
  const listed = await owner.get('/api/weekly-plans');
  assert.equal(listed.status, 200);
  assert.equal(listed.body[0]._id, second.body._id);
  const open = await owner.get(`/api/weekly-plans/${saved.body._id}`);
  assert.equal(open.status, 200);
  assert.equal(open.body.mealCount, 2);
  assert.deepEqual(open.body.plan, week);
  assert.ok(open.body.total > 1);
  assert.equal(await SavedPlan.countDocuments(), 0);
  assert.equal((await owner.delete(`/api/weekly-plans/${saved.body._id}`)).status, 200);
  assert.equal((await owner.get(`/api/weekly-plans/${saved.body._id}`)).status, 404);
  assert.equal((await owner.delete(`/api/weekly-plans/${saved.body._id}`)).status, 404);
  assert.equal(await WeeklyPlan.countDocuments(), 1);
});

test('F-06 reopening uses current prices and leaves deleted meal slots empty', { skip: skipDb }, async () => {
  const owner = await signIn();
  await seed();
  const plan = { d0_breakfast: 'shakshuka' };
  const saved = await owner.post('/api/weekly-plans').send({ plan, people: 2 });
  assert.equal(saved.status, 201);
  const before = (await owner.get(`/api/weekly-plans/${saved.body._id}`)).body.total;
  await Price.updateMany({}, { $mul: { unitPriceEgp: 2, packPriceEgp: 2 } });
  const repriced = (await owner.get(`/api/weekly-plans/${saved.body._id}`)).body;
  assert.ok(Math.abs(repriced.total - before * 2) < 0.001);
  await Meal.deleteOne({ key: 'shakshuka' });
  const removed = await owner.get(`/api/weekly-plans/${saved.body._id}`);
  assert.equal(removed.status, 200);
  assert.deepEqual(removed.body.plan, {});
  assert.equal(removed.body.total, null);
  assert.deepEqual((await WeeklyPlan.findById(saved.body._id)).plan, plan); // stored keys retained
});

test('F-06 refuses unknown or incorrectly slotted meal keys when saving a week', { skip: skipDb }, async () => {
  const owner = await signIn();
  await seed();
  for (const plan of [{ d0_breakfast: 'koshari' }, { d0_lunch: 'gone' }, { ...week, d1_lunch: 'constructor' }]) {
    assert.equal((await owner.post('/api/weekly-plans').send({ plan })).status, 400);
  }
  assert.equal(await WeeklyPlan.countDocuments(), 0);
});

test('F-06 admin dish CRUD validates fields, ingredient references and duplicates', { skip: skipDb }, async () => {
  await seed();
  const admin = await signIn();
  const made = await admin.post('/api/admin/meals').send({ ...dish, ingredients: [{ staple: 'rice', qty: 0.1 }] });
  assert.equal(made.status, 201);
  assert.ok(made.body.key);
  assert.ok(made.body.price > 0 && made.body.price < 20);
  const edit = await admin.post(`/api/admin/meals/${made.body._id}`).send({ ...dish, name: 'Edited dish' });
  assert.equal(edit.status, 200);
  assert.equal(edit.body.name, 'Edited dish');
  for (const bad of [{ name: ' ' }, { nameAr: {} }, { type: 'snack' }, { price: -1 }, { calories: '9' },
    { allergens: 'Milk' }, { ingredients: [null] }, { ingredients: [{ staple: 'absent', qty: 1 }] },
    { ingredients: [{ staple: 'rice', qty: 0 }] }, { ingredients: [{ staple: 'rice', qty: 1 }, { staple: 'rice', qty: 2 }] }]) {
    assert.equal((await admin.post('/api/admin/meals').send({ ...dish, ...bad })).status, 400);
  }
  assert.equal((await admin.post('/api/admin/meals/invalid').send(dish)).status, 400);
  assert.equal((await admin.post('/api/admin/meals/0123456789abcdef01234567').send(dish)).status, 404);
  assert.equal((await admin.delete(`/api/admin/meals/${made.body._id}`)).status, 200);
  assert.equal((await admin.delete(`/api/admin/meals/${made.body._id}`)).status, 404);
  assert.equal((await admin.delete('/api/admin/meals/invalid')).status, 400);
});

test('F-06 admin product CRUD appends price history, retracts removals and names dependent dishes', { skip: skipDb }, async () => {
  await seed();
  const admin = await signIn();
  const made = await admin.post('/api/admin/products').send(product);
  assert.equal(made.status, 201);
  const key = made.body.key;
  const save = (prices, extra = {}) => admin.post(`/api/admin/products/${key}`).send({ ...product, prices, ...extra });
  const priceNow = async () => (await request(app).get('/api/prices')).body.prices[`${key}|carrefour_eg`]?.unitPrice;
  assert.equal(await priceNow(), 30);
  assert.equal((await save({ carrefour_eg: 35 })).status, 200);
  assert.equal(await priceNow(), 35);
  assert.equal(await Price.countDocuments({ staple: key }), 2);
  await save({ carrefour_eg: 35 });
  assert.equal(await Price.countDocuments({ staple: key }), 2);
  const history = await request(app).get(`/api/prices/${key}`);
  assert.equal(history.status, 200);
  assert.ok(JSON.stringify(history.body).includes('30'));
  await save({ carrefour_eg: null });
  assert.equal(await priceNow(), undefined);
  assert.equal(await Price.countDocuments({ staple: key }), 2);
  assert.equal(await Retraction.countDocuments({ reason: 'Removed by the admin' }), 2);
  await save({ carrefour_eg: 40 });
  assert.equal(await priceNow(), 40);
  assert.equal(await Price.countDocuments({ staple: key }), 3);
  const meal = await admin.post('/api/admin/meals').send({ ...dish, ingredients: [{ staple: key, qty: 0.2 }] });
  assert.equal(meal.status, 201);
  const refused = await admin.delete(`/api/admin/products/${key}`);
  assert.equal(refused.status, 409);
  assert.ok(refused.body.message.includes(dish.name));
  await admin.delete(`/api/admin/meals/${meal.body._id}`);
  assert.equal((await admin.delete(`/api/admin/products/${key}`)).status, 200);
  assert.equal((await admin.delete(`/api/admin/products/${key}`)).status, 404);
  assert.equal(await Price.countDocuments({ staple: key }), 3);
  assert.equal(await Staple.countDocuments({ key }), 0);
});

test('F-06 admin product validation rejects bad prices, names, units and missing records', { skip: skipDb }, async () => {
  await seed();
  const admin = await signIn();
  for (const bad of [{ name: '' }, { nameAr: {} }, { unit: 'bag' }, { foodGroup: 'unknown' }, { prices: [] },
    { prices: 'bad' }, { prices: null }, { prices: { carrefour_eg: 0 } }, { prices: { carrefour_eg: -1 } },
    { prices: { carrefour_eg: '30' } }, { prices: { unknown_shop: 5 } }]) {
    assert.equal((await admin.post('/api/admin/products').send({ ...product, ...bad })).status, 400);
  }
  assert.equal((await admin.post('/api/admin/products/missing').send(product)).status, 404);
  const made = await admin.post('/api/admin/products').send(product);
  assert.equal((await admin.post(`/api/admin/products/${made.body.key}`).send({ ...product, unit: 'liter' })).status, 400);
});

test('F-06 throttle isolates the same email at different trusted client IPs', { skip: skipDb }, async () => {
  const email = 'per-ip-f06@test.local';
  await User.create({ email, name: 'Admin', role: 'admin', passwordHash: await bcrypt.hash(password, 4) });
  const previous = app.get('trust proxy');
  app.set('trust proxy', true); // Test-only simulated deployment; never trust headers by default.
  const login = (ip) => request(app).post('/api/auth/login').set('X-Forwarded-For', ip).send({ email, password: 'wrong' });
  try {
    for (let i = 0; i < 10; i++) assert.equal((await login('192.0.2.1')).status, 401);
    assert.equal((await login('192.0.2.1')).status, 429);
    assert.equal((await login('192.0.2.2')).status, 401);
  } finally { app.set('trust proxy', previous); }
});

test('F-06 malformed JSON returns a safe JSON error', async () => {
  const response = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{');
  assert.equal(response.status, 400);
  assert.equal(typeof response.body.message, 'string');
  assert.ok(!response.body.stack);
});
