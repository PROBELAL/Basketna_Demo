// FR-03 Saved Plans (Part 3)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../server');
const { Meal } = require('../schemas');
const { skipDb, useTestDb, userRequest } = require('./helpers');

useTestDb({ authenticate: true });

test('FR-03 rejects a plan without valid meal ids', { skip: skipDb }, async () => {
  const res = await userRequest(app).post('/api/plans').send({ mealIds: { breakfast: 'x' } });
  assert.equal(res.status, 400);
});

test('FR-03 rejects deleting with an invalid id', { skip: skipDb }, async () => {
  const res = await userRequest(app).delete('/api/plans/not-an-id');
  assert.equal(res.status, 400);
});

test('FR-03 saves a plan with totals computed on the server', { skip: skipDb }, async () => {
  const meals = await Meal.find();
  const pick = (t) => String(meals.find((m) => m.type === t)._id);
  const mealIds = { breakfast: pick('breakfast'), lunch: pick('lunch'), dinner: pick('dinner') };

  let res = await userRequest(app).post('/api/plans').send({ mealIds, totalPrice: 1 });
  assert.equal(res.status, 201);
  const m = res.body.meals;
  assert.equal(res.body.totalPrice, m.breakfast.price + m.lunch.price + m.dinner.price);

  res = await userRequest(app).get('/api/plans');
  assert.equal(res.body.length, 1);

  res = await userRequest(app).delete(`/api/plans/${res.body[0]._id}`);
  assert.equal(res.status, 200);
});

test('FR-03 rejects a meal in the wrong slot', { skip: skipDb }, async () => {
  const meals = await Meal.find();
  const lunchId = String(meals.find((m) => m.type === 'lunch')._id);
  const res = await userRequest(app)
    .post('/api/plans')
    .send({ mealIds: { breakfast: lunchId, lunch: lunchId, dinner: lunchId } });
  assert.equal(res.status, 404);
});
