const { test } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const app = require('../server');
const { User } = require('../schemas');
const { skipDb, useTestDb } = require('./helpers');

useTestDb();

const account = { name: 'New Visitor', email: 'new@basketna.test', password: 'signup-test-password' };
const register = (fields) => request(app).post('/api/auth/register').send(fields);

test('F-12 rejects missing, malformed and oversized registration input', async () => {
  const cases = [
    [{ name: undefined }, 'invalid_name'], [{ name: '  ' }, 'invalid_name'],
    [{ name: 'a'.repeat(101) }, 'invalid_name'], [{ email: undefined }, 'invalid_email'],
    [{ email: 'invalid-email' }, 'invalid_email'], [{ email: `${'a'.repeat(250)}@test.local` }, 'invalid_email'],
    [{ password: undefined }, 'invalid_password'], [{ password: 'short' }, 'invalid_password'],
    [{ password: 'أ'.repeat(37) }, 'invalid_password'],
  ];
  for (const [fields, code] of cases) {
    const response = await register({ ...account, ...fields }).expect(400);
    assert.equal(response.body.code, code);
  }
});

test('F-12 signup form rejects mismatched passwords and enforces the UTF-8 limit', async () => {
  const { signupError } = await import('../../frontend/src/components/Auth/signup-validation.js');
  assert.equal(signupError({ ...account, confirmPassword: 'different-password' }), 'password_mismatch');
  assert.equal(signupError({ ...account, password: 'أ'.repeat(37), confirmPassword: 'أ'.repeat(37) }), 'invalid_password');
  assert.equal(signupError({ ...account, password: 'أ'.repeat(36), confirmPassword: 'أ'.repeat(36) }), '');
});

test('F-12 creates a regular account with a safe response and a cost-12 bcrypt hash', { skip: skipDb }, async () => {
  const response = await register({ ...account, name: '  New Visitor  ', email: '  NEW@Basketna.Test  ',
    role: 'admin', _id: '507f1f77bcf86cd799439011', confirmPassword: account.password }).expect(201);
  const { _id } = response.body.user;
  assert.notEqual(_id, '507f1f77bcf86cd799439011');
  assert.deepEqual(response.body.user, { _id, email: account.email, name: account.name, role: 'user' });
  assert.ok(response.body.message);
  assert.equal(response.headers['set-cookie'], undefined);
  assert.equal(response.text.includes(account.password), false);
  const saved = await User.findById(_id).select('+passwordHash').lean();
  assert.equal(saved.role, 'user');
  assert.equal(saved.password, undefined);
  assert.equal(saved.confirmPassword, undefined);
  assert.equal(bcrypt.getRounds(saved.passwordHash), 12);
  assert.equal(await bcrypt.compare(account.password, saved.passwordHash), true);
  assert.equal(response.text.includes(saved.passwordHash), false);
  await register({ ...account, email: ' NEW@BASKETNA.TEST ' }).expect(409);
});

test('F-12 concurrent registration cannot create two accounts with the same email', { skip: skipDb }, async () => {
  await User.createIndexes(); // The shared test setup drops collection indexes before each test.
  const responses = await Promise.all([register(account), register({ ...account, email: account.email.toUpperCase() })]);
  assert.deepEqual(responses.map(({ status }) => status).sort(), [201, 409]);
  assert.equal(await User.countDocuments({ email: account.email }), 1);
});

test('F-12 newly registered users can sign in and see only their own health records', { skip: skipDb }, async () => {
  const otherAccount = { ...account, email: 'second@basketna.test' };
  const [first, second] = await Promise.all([register(account), register(otherAccount)]);
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  assert.notEqual(first.body.user._id, second.body.user._id);

  const owner = request.agent(app);
  const visitor = request.agent(app);
  await owner.post('/api/auth/login').send(account).expect(200);
  await visitor.post('/api/auth/login').send(otherAccount).expect(200);
  const calculation = await owner.post('/api/calculations').send({ weightKg: 70, heightCm: 175, age: 30 }).expect(201);
  const history = await owner.get('/api/calculations').expect(200);
  assert.deepEqual(history.body.map(({ _id }) => _id), [calculation.body._id]);
  assert.deepEqual((await visitor.get('/api/calculations').expect(200)).body, []);
});
