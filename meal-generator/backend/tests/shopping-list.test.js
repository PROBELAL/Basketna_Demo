// FR-05 Shopping List (Part 5)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../server');
const { skipDb, useTestDb } = require('./helpers');

useTestDb();

test('FR-05 rejects an empty shopping list', async () => {
  const res = await request(app).post('/api/shopping-lists').send({ items: [] });
  assert.equal(res.status, 400);
});

test('FR-05 rejects an item with a negative price', async () => {
  const res = await request(app)
    .post('/api/shopping-lists')
    .send({ items: [{ name: 'Rice', estimatedPrice: -5 }] });
  assert.equal(res.status, 400);
});

test('FR-05 rejects a non-boolean purchased flag', async () => {
  const id = '64b000000000000000000001';
  const res = await request(app).patch(`/api/shopping-lists/${id}/items/${id}`).send({ purchased: 'yes' });
  assert.equal(res.status, 400);
});

test('FR-05 shopping list add, tick and remove', { skip: skipDb }, async () => {
  let res = await request(app).get('/api/shopping-lists');
  assert.deepEqual(res.body.items, []);

  res = await request(app).post('/api/shopping-lists').send({ items: [{ name: 'Rice', estimatedPrice: 30 }] });
  assert.equal(res.status, 201);
  res = await request(app).post('/api/shopping-lists').send({ items: [{ name: 'Beans', estimatedPrice: 20 }] });
  assert.equal(res.body.items.length, 2, 'second add goes into the same active list');

  const listId = res.body._id;
  const itemId = res.body.items[0]._id;
  res = await request(app).patch(`/api/shopping-lists/${listId}/items/${itemId}`).send({ purchased: true });
  assert.equal(res.status, 200);
  assert.equal(res.body.items[0].purchased, true);

  res = await request(app).delete(`/api/shopping-lists/${listId}/items/${itemId}`);
  assert.equal(res.body.items.length, 1);
});
