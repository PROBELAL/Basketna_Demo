// FR-01 Meals Catalog (Part 1)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../server');
const { skipDb, sampleMeals, useTestDb } = require('./helpers');

useTestDb();

test('GET /api/health answers ok', async () => {
  const res = await request(app).get('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'ok');
});

test('FR-01 rejects a meal without a name', async () => {
  const res = await request(app).post('/api/meals').send({ type: 'lunch', price: 10, calories: 100 });
  assert.equal(res.status, 400);
});

test('FR-01 rejects an unknown meal type', async () => {
  const res = await request(app).post('/api/meals').send({ name: 'X', type: 'snack', price: 10, calories: 100 });
  assert.equal(res.status, 400);
});

test('FR-01 rejects a negative price', async () => {
  const res = await request(app).post('/api/meals').send({ name: 'X', type: 'lunch', price: -1, calories: 100 });
  assert.equal(res.status, 400);
});

test('FR-01 rejects allergens that are not strings', async () => {
  const res = await request(app)
    .post('/api/meals')
    .send({ name: 'X', type: 'lunch', price: 1, calories: 1, allergens: [5] });
  assert.equal(res.status, 400);
});

test('FR-01 rejects deleting with an invalid id', async () => {
  const res = await request(app).delete('/api/meals/not-an-id');
  assert.equal(res.status, 400);
});

test('FR-01 lists, adds and deletes meals', { skip: skipDb }, async () => {
  let res = await request(app).get('/api/meals');
  assert.equal(res.status, 200);
  assert.equal(res.body.length, sampleMeals.length);

  res = await request(app)
    .post('/api/meals')
    .send({ name: '  Tuna Salad ', type: 'dinner', price: 25, calories: 320, allergens: [' Fish '] });
  assert.equal(res.status, 201);
  assert.equal(res.body.name, 'Tuna Salad');
  assert.deepEqual(res.body.allergens, ['Fish']);

  res = await request(app).delete(`/api/meals/${res.body._id}`);
  assert.equal(res.status, 200);
  res = await request(app).delete('/api/meals/64b0000000000000000000001');
  assert.equal(res.status, 404);
});
