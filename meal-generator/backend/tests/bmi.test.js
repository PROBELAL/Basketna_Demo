// FR-04 BMI & Calories (Part 4)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../server');
const { skipDb, useTestDb } = require('./helpers');

useTestDb();

test('FR-04 rejects non-positive body measurements', async () => {
  const res = await request(app).post('/api/calculations').send({ weightKg: 70, heightCm: 0, age: 20 });
  assert.equal(res.status, 400);
});

test('FR-04 BMI, category and daily calories', { skip: skipDb }, async () => {
  const res = await request(app).post('/api/calculations').send({ weightKg: 70, heightCm: 175, age: 22 });
  assert.equal(res.status, 201);
  assert.equal(res.body.bmi, 22.9);
  assert.equal(res.body.bmiCategory, 'Normal');
  // (10*70 + 6.25*175 - 5*22 - 78) * 1.2 = 1926.9 -> 1927
  assert.equal(res.body.dailyCalories, 1927);

  const history = await request(app).get('/api/calculations');
  assert.equal(history.body.length, 1);
});

test('FR-04 BMI categories', { skip: skipDb }, async () => {
  const cases = [
    [50, 180, 'Underweight'],
    [85, 175, 'Overweight'],
    [110, 170, 'Obese'],
  ];
  for (const [weightKg, heightCm, category] of cases) {
    const res = await request(app).post('/api/calculations').send({ weightKg, heightCm, age: 30 });
    assert.equal(res.body.bmiCategory, category);
  }
});
