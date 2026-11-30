// Shared test setup.
// DB tests need MONGO_URI_TEST (CI starts a throwaway MongoDB for this).
// Without it they are skipped. NEVER point it at the real Atlas database:
// the test database is wiped before every test.
const { before, after, beforeEach } = require('node:test');
const mongoose = require('mongoose');

const uri = process.env.MONGO_URI_TEST;
const skipDb = uri ? false : 'MONGO_URI_TEST not set';

const sampleMeals = [
  { name: 'Eggs & Toast', type: 'breakfast', price: 18, calories: 350, allergens: ['Eggs', 'Gluten'] },
  { name: 'Foul Sandwich', type: 'breakfast', price: 10, calories: 300, allergens: ['Gluten'] },
  { name: 'Oatmeal', type: 'breakfast', price: 22, calories: 310, allergens: ['Milk'] },
  { name: 'Chicken Rice', type: 'lunch', price: 45, calories: 650, allergens: [] },
  { name: 'Koshari', type: 'lunch', price: 30, calories: 700, allergens: ['Gluten'] },
  { name: 'Lentil Soup', type: 'dinner', price: 15, calories: 280, allergens: [] },
  { name: 'Cheese Sandwich', type: 'dinner', price: 20, calories: 400, allergents: ['Milk', 'Gluten'] },
];

// Call once at the top of a test file that has DB tests.
// Every test starts with an empty database holding only the sample meals.
function useTestDb() {
  if (skipDb) return;
  const { Meal } = require('../schemas');
  before(() => mongoose.connect(uri));
  beforeEach(async () => {
    await mongoose.connection.dropDatabase();
    await Meal.insertMany(sampleMeals);
  });
  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
}

module.exports = { skipDb, sampleMeals, useTestDb };
