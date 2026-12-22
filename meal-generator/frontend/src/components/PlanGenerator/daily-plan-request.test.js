import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requestDailyPlan } from './daily-plan-request.js';

function createState() {
  return {
    plan: { meals: { breakfast: { name: 'Old plan' } } },
    error: null,
  };
}

test('clears the previous plan after an HTTP error', async () => {
  const state = createState();
  await requestDailyPlan({
    request: async () => ({
      ok: false,
      json: async () => ({ message: 'No suitable meals match the selected allergens and diet within this budget' }),
    }),
    setPlan: (value) => { state.plan = value; },
    setError: (value) => { state.error = value; },
  });
  assert.equal(state.plan, null);
  assert.match(state.error.message, /No suitable meals/);
});

test('clears the previous plan after a network error', async () => {
  const state = createState();
  await requestDailyPlan({
    request: async () => { throw new Error('Network unavailable'); },
    setPlan: (value) => { state.plan = value; },
    setError: (value) => { state.error = value; },
  });
  assert.equal(state.plan, null);
  assert.deepEqual(state.error, { key: 'no_server' });
});

test('displays the new plan after a successful request', async () => {
  const state = createState();
  const nextPlan = { meals: { breakfast: { name: 'New plan' } } };
  await requestDailyPlan({
    request: async () => ({ ok: true, json: async () => nextPlan }),
    setPlan: (value) => { state.plan = value; },
    setError: (value) => { state.error = value; },
  });
  assert.deepEqual(state.plan, nextPlan);
  assert.equal(state.error, null);
});
