const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../server');
const seed = require('../seed');
const {
  Meal, Staple, Shop, Price, Retraction, NutritionTarget, User, WeeklyPlan, ShoppingList,
} = require('../schemas');
const { skipDb, useTestDb, signIn, setSeedDate } = require('./helpers');

useTestDb();
setSeedDate(app);

test('replacement swaps only shared catalogue and seed-owned prices, preserving user data', { skip: skipDb }, async () => {
  await seed();
  const owner = await signIn({ email: 'seed-replace@test.local' });

  const personalMeal = (await owner.post('/api/meals').send({
    name: 'My private dish', type: 'breakfast', price: 12, calories: 320,
  }).expect(201)).body;
  await owner.post('/api/weekly-plans').send({
    title: 'Keep my saved week', plan: { d0_breakfast: 'ful_medames' }, people: 1,
  }).expect(201);
  await owner.post('/api/shopping-lists').send({
    items: [{ name: 'Keep my shopping item', estimatedPrice: 15 }],
  }).expect(201);

  const oldSeedPrice = await Price.findOne({ collector: 'seed' });
  assert.ok(oldSeedPrice);
  await Retraction.create({ price: oldSeedPrice._id, reason: 'Old seed-only retraction' });

  const manualPrice = await Price.create({
    staple: 'rice', shop: 'local_souq', productTitle: 'Manually recorded rice',
    packSize: 1, packPriceEgp: 42, unitPriceEgp: 42,
    observedOn: app.locals.today, source: 'shop_visit', collector: 'shop_visit',
  });
  await Retraction.create({ price: manualPrice._id, reason: 'Keep manual retraction' });

  await Meal.create({
    key: 'obsolete_shared_meal', name: 'Obsolete shared meal', type: 'lunch', price: 10, calories: 200,
  });
  await Staple.create({
    key: 'obsolete_staple', nameAr: 'قديم', nameEn: 'Obsolete', unit: 'kg',
    foodGroup: 'other', freshDays: 30,
  });
  await Shop.create({ key: 'obsolete_shop', nameAr: 'قديم', nameEn: 'Obsolete shop' });
  await NutritionTarget.create({
    key: 'obsolete_target', labelAr: 'قديم', labelEn: 'Obsolete target', unit: 'g',
  });

  const result = await seed({ replace: true });

  assert.equal(result.mode, 'replace');
  assert.equal(result.syncedMeals, 250);
  assert.equal(result.syncedStaples, 72);
  assert.equal(result.syncedShops, 12);
  assert.equal(result.syncedTargets, 5);
  assert.equal(result.newPrices, 1000);

  assert.equal(await Meal.countDocuments({ key: { $type: 'string', $ne: '' } }), 250);
  assert.ok(await Meal.findById(personalMeal._id));
  assert.equal(await Meal.exists({ key: 'obsolete_shared_meal' }), null);
  assert.equal(await Staple.countDocuments(), 72);
  assert.equal(await Staple.exists({ key: 'obsolete_staple' }), null);
  assert.equal(await Shop.countDocuments(), 12);
  assert.equal(await Shop.exists({ key: 'obsolete_shop' }), null);
  assert.equal(await NutritionTarget.countDocuments(), 5);
  assert.equal(await NutritionTarget.exists({ key: 'obsolete_target' }), null);

  assert.equal(await Price.countDocuments({ collector: 'seed' }), 1000);
  assert.equal(await Price.countDocuments({ collector: 'shop_visit' }), 1);
  assert.ok(await Price.findById(manualPrice._id));
  assert.equal(await Retraction.exists({ price: oldSeedPrice._id }), null);
  assert.ok(await Retraction.exists({ price: manualPrice._id }));

  assert.equal(await User.countDocuments(), 1);
  assert.equal(await WeeklyPlan.countDocuments(), 1);
  assert.equal(await ShoppingList.countDocuments(), 1);
  assert.ok((await owner.get('/api/meals').expect(200)).body.some((meal) => meal._id === String(personalMeal._id)));
});
