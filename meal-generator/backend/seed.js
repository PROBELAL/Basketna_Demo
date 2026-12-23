// Loads mock-data.json (meals, ingredients, shops, prices) into MongoDB: npm run seed
// Synchronizes shared catalogue rows by key; key-less user-created dishes remain untouched.
require('dotenv').config({ path: require('path').join(__dirname, '.env') });
const mongoose = require('mongoose');
const app = require('./server');
const { Meal, Staple, Shop, Price, NutritionTarget } = require('./schemas');
const data = require('./mock-data.json');

// Allergens come from the ingredients
const ALLERGENS = {
  pasta: 'Gluten', vermicelli: 'Gluten', flour: 'Gluten', bread_baladi: 'Gluten', bread_subsidized: 'Gluten',
  eggs: 'Eggs', white_cheese: 'Milk', milk: 'Milk', yogurt: 'Milk', ghee: 'Milk',
  tilapia: 'Fish', tuna_canned: 'Fish', tahini: 'Sesame',
};

// Update existing shared catalogue rows and insert missing rows by stable key.
// User-created meals have no key, so they are never matched or changed.
const syncByKey = (rows) => rows.map(({ key, ...rest }) => ({
  updateOne: { filter: { key }, update: { $set: rest }, upsert: true },
}));

async function seed() {
  await Staple.bulkWrite(syncByKey(data.staples.map((s) => ({
    key: s.key, nameAr: s.name_ar, nameEn: s.name_en, emoji: s.emoji, unit: s.unit, foodGroup: s.food_group, freshDays: s.fresh_days,
    compare: s.compare !== false, gramsPerUnit: s.grams_per_unit, nutrition: s.nutrition, nutritionSource: s.nutrition_source,
  }))));
  await Shop.bulkWrite(syncByKey(data.shops.map((s) => ({
    key: s.key, nameAr: s.name_ar, nameEn: s.name_en, emoji: s.emoji, kind: s.kind, inComparison: Boolean(s.in_comparison ?? true), website: s.website ?? null,
  }))));
  await NutritionTarget.bulkWrite(syncByKey(data.targets.map((t) => ({
    key: t.key, labelAr: t.label_ar, labelEn: t.label_en, emoji: t.emoji, unit: t.unit, min: t.min, max: t.max, source: t.source,
  }))));

  const staples = Object.fromEntries(data.staples.map((s) => [s.key, s]));
  await Meal.bulkWrite(syncByKey(data.meals.map((m) => ({
    key: m.key, name: m.name_en, nameAr: m.name_ar, type: m.slot, emoji: m.emoji, sourceUrl: m.source_url || null, ingredients: m.ingredients,
    price: 0, // set from the shop prices below
    calories: Math.round(m.ingredients.reduce((sum, { staple, qty }) => {
      const s = staples[staple];
      return sum + ((qty * (s.grams_per_unit || 0)) / 100) * (s.nutrition?.kcal || 0);
    }, 0)),
    allergens: [...new Set(m.ingredients.map((i) => ALLERGENS[i.staple]).filter(Boolean))],
  }))));

  // Prices already there are recognised by staple, shop, date, pack price and pack size
  const id = (p) => [p.staple, p.shop, p.observedOn, p.packPriceEgp, p.packSize].join('|');
  const known = new Set((await Price.find().lean()).map(id));
  const prices = data.observations.map((o) => ({
    staple: o.staple, shop: o.shop, productTitle: o.product_title, packSize: o.pack_size, packPriceEgp: o.pack_price_egp,
    unitPriceEgp: o.pack_price_egp / o.pack_size, isPromo: Boolean(o.is_promo), observedOn: o.observed_on, source: o.source,
    sourceUrl: o.source_url, notes: o.notes, collector: 'seed',
  })).filter((p) => !known.has(id(p)) && known.add(id(p)));
  await Price.insertMany(prices);

  await app.locals.refreshMealPrices();
  return { syncedMeals: data.meals.length, syncedStaples: data.staples.length, syncedShops: data.shops.length, syncedTargets: data.targets.length, newPrices: prices.length };
}

module.exports = seed;

if (require.main === module) {
  mongoose
    .connect(process.env.MONGO_URI)
    .then(seed)
    .then((counts) => console.log('Data loaded:', counts))
    .catch((error) => {
      console.error('Loading failed:', error.message);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}
