import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requestDailyPlan } from './daily-plan-request.js';

test('a stale daily response cannot replace the current plan', async () => {
  let finishRequest;
  let current = true;
  let plan = { old: true };
  let error = null;
  const pending = requestDailyPlan({
    request: () => new Promise((resolve) => { finishRequest = resolve; }),
    setPlan: (value) => { plan = value; },
    setError: (value) => { error = value; },
    isCurrent: () => current,
  });
  assert.equal(plan, null);
  current = false;
  finishRequest({ ok: true, json: async () => ({ meals: { breakfast: { name: 'Stale' } } }) });
  await pending;
  assert.equal(plan, null);
  assert.equal(error, null);
});

test('a current daily response updates the plan', async () => {
  let plan = null;
  let error = null;
  await requestDailyPlan({
    request: async () => ({ ok: true, json: async () => ({ totalCalories: 900 }) }),
    setPlan: (value) => { plan = value; },
    setError: (value) => { error = value; },
  });
  assert.deepEqual(plan, { totalCalories: 900 });
  assert.equal(error, null);
});
