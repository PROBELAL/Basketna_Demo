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
