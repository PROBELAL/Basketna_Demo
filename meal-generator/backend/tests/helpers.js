// Shared test setup.
// DB tests need MONGO_URI_TEST (CI starts a throwaway MongoDB for this).
// Without it they are skipped. NEVER point it at the real Atlas database:
// the test database is wiped before every test.
const { before, after, beforeEach } = require('node:test');
const mongoose = require('mongoose');
const seedData = require('../mock-data.json');

const latestSeedObservation = seedData.observations.reduce(
  (latest, observation) => (observation.observed_on > latest ? observation.observed_on : latest),
  '0000-00-00',
);
function setSeedDate(app) {
  const date = new Date(`${latestSeedObservation}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  app.locals.today = date.toISOString().slice(0, 10);
  return app.locals.today;
}

const uri = process.env.MONGO_URI_TEST;
const skipDb = uri ? false : 'MONGO_URI_TEST not set';

const sampleMeals = [
  { name: 'Eggs & Toast', type: 'breakfast', price: 18, calories: 350, allergens: ['Eggs', 'Gluten'] },
  { name: 'Foul Sandwich', type: 'breakfast', price: 10, calories: 300, allergens: ['Gluten'] },
  { name: 'Oatmeal', type: 'breakfast', price: 22, calories: 310, allergens: ['Milk'] },
  { name: 'Plain Banana', type: 'breakfast', price: 12, calories: 100, allergens: [] },
  { name: 'Chicken Rice', type: 'lunch', price: 45, calories: 650, allergens: [] },
  { name: 'Koshari', type: 'lunch', price: 30, calories: 700, allergens: ['Gluten'] },
  { name: 'Lentil Soup', type: 'dinner', price: 15, calories: 280, allergens: [] },
  { name: 'Cheese Sandwich', type: 'dinner', price: 20, calories: 400, allergens: ['Milk', 'Gluten'] },
];

// Call once at the top of a test file that has DB tests.
// Every test starts with an empty database holding only the sample meals.
function useTestDb({ authenticate = false } = {}) {
  if (skipDb) return;
  const { Meal } = require('../schemas');
  before(() => mongoose.connect(uri));
  beforeEach(async () => {
    await mongoose.connection.dropDatabase();
    // Fixtures are shared catalog meals; unowned unkeyed legacy meals stay private.
    await Meal.insertMany(sampleMeals.map((meal, index) => ({ ...meal, key: `fixture_${index}` })));
    signedInAgent = authenticate ? await signIn() : null;
  });
  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
}

let signedInAgent;

// Use a real cookie session for feature tests whose endpoints now require login.
async function signIn({ email = 'fixture@test.local', name = 'Fixture user', role = 'user' } = {}) {
  const request = require('supertest');
  const bcrypt = require('bcryptjs');
  const { User } = require('../schemas');
  const password = 'fixture-test-password';
  const user = await User.create({ email, name, role, passwordHash: await bcrypt.hash(password, 4) });
  const agent = request.agent(require('../server'));
  const login = await agent.post('/api/auth/login').send({ email, password });
  require('node:assert/strict').equal(login.status, 200);
  agent.testUser = user;
  return agent;
}

function userRequest() {
  if (!signedInAgent) throw new Error('Call useTestDb({ authenticate: true }) before userRequest');
  return signedInAgent;
}

module.exports = { skipDb, sampleMeals, useTestDb, signIn, userRequest, setSeedDate };
