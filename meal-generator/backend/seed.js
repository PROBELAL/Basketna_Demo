// Synchronizes the shared Basketna catalogue from mock-data.json.
// The normal seed adds/updates shared rows. The explicit --replace mode also removes
// obsolete shared rows and replaces only seed-owned price observations.
// Key-less user-created dishes and non-seed price observations are preserved.
require('dotenv').config({ path: require('path').join(__dirname, '.env') });
const mongoose = require('mongoose');
const app = require('./server');
const { Meal, Staple, Shop, Price, Retraction, NutritionTarget } = require('./schemas');
const data = require('./mock-data.json');

const ALLERGEN_STAPLES = {
  Eggs: ['eggs', 'egg_powder'],
  Fish: ['tilapia', 'tuna_canned', 'salmon', 'sardines', 'mackerel'],
  Gluten: ['pasta', 'vermicelli', 'flour', 'bread_baladi', 'bread_subsidized', 'toast', 'burger_buns', 'tortilla',
    'wheat', 'barley', 'rye', 'orzo'],
  Milk: ['white_cheese', 'milk', 'yogurt', 'ghee', 'butter', 'cooking_cream', 'mozzarella', 'cheddar', 'parmesan', 'cream_cheese'],
  Peanuts: ['peanuts', 'peanut_butter', 'peanut_oil'],
  Sesame: ['tahini', 'sesame', 'sesame_seed', 'sesame_oil'],
  Shellfish: ['shrimp', 'prawns', 'crab', 'lobster', 'crayfish', 'mussels', 'oysters', 'scallops', 'clams', 'squid', 'octopus', 'snails'],
  Soy: ['soybeans', 'soy_sauce', 'tofu', 'soy_milk', 'edamame', 'miso'],
  'Tree nuts': ['almonds', 'walnuts', 'cashews', 'hazelnuts', 'pistachios', 'pecans', 'macadamia', 'brazil_nuts', 'pine_nuts'],
};
const ALLERGEN_KEYS = Object.fromEntries(
  Object.entries(ALLERGEN_STAPLES).map(([name, keys]) => [name, new Set(keys)]),
);

function allergensForIngredients(ingredients = []) {
  const used = new Set(ingredients.map((item) => item.staple));
  return Object.entries(ALLERGEN_KEYS)
    .filter(([, keys]) => [...keys].some((key) => used.has(key)))
    .map(([name]) => name);
}

const syncByKey = (rows) => rows.map(({ key, ...rest }) => ({
  updateOne: { filter: { key }, update: { $set: rest }, upsert: true },
}));

function uniqueKeys(rows, label) {
  const keys = rows.map((row) => row.key);
  if (keys.some((key) => typeof key !== 'string' || !key.trim()) || new Set(keys).size !== keys.length) {
    throw new Error(`Dataset contains a missing or duplicate ${label} key`);
  }
  return keys;
}

function validateDataset() {
  const stapleKeys = new Set(uniqueKeys(data.staples, 'staple'));
  const shopKeys = new Set(uniqueKeys(data.shops, 'shop'));
  const mealKeys = uniqueKeys(data.meals, 'meal');
  uniqueKeys(data.targets, 'nutrition target');

  for (const meal of data.meals) {
    if (!['breakfast', 'lunch', 'dinner'].includes(meal.slot) || !Array.isArray(meal.ingredients) || !meal.ingredients.length) {
      throw new Error(`Invalid meal structure: ${meal.key}`);
    }
    for (const ingredient of meal.ingredients) {
      if (!stapleKeys.has(ingredient.staple) || !Number.isFinite(ingredient.qty) || ingredient.qty <= 0) {
        throw new Error(`Invalid ingredient in meal ${meal.key}: ${ingredient.staple}`);
      }
    }
    const derived = allergensForIngredients(meal.ingredients);
    if (Array.isArray(meal.allergens) &&
        JSON.stringify([...meal.allergens].sort()) !== JSON.stringify([...derived].sort())) {
      throw new Error(`Allergen tags do not match the ingredient list for meal ${meal.key}`);
    }
    if (!meal.emoji || typeof meal.emoji !== 'string') throw new Error(`Meal emoji is missing: ${meal.key}`);
  }

  for (const observation of data.observations) {
    if (!stapleKeys.has(observation.staple) || !shopKeys.has(observation.shop) ||
        !Number.isFinite(observation.pack_size) || observation.pack_size <= 0 ||
        !Number.isFinite(observation.pack_price_egp) || observation.pack_price_egp <= 0 ||
        !/^\d{4}-\d{2}-\d{2}$/.test(observation.observed_on)) {
      throw new Error('Dataset contains an invalid price observation');
    }
  }
  return { stapleKeys: [...stapleKeys], shopKeys: [...shopKeys], mealKeys };
}

async function seed({ replace = false } = {}) {
  const keys = validateDataset();
  const staplesByKey = Object.fromEntries(data.staples.map((staple) => [staple.key, staple]));

  const stapleRows = data.staples.map((s) => ({
    key: s.key, nameAr: s.name_ar, nameEn: s.name_en, emoji: s.emoji || '🥬',
    unit: s.unit, foodGroup: s.food_group, freshDays: s.fresh_days,
    compare: s.compare !== false, gramsPerUnit: s.grams_per_unit,
    nutrition: s.nutrition, nutritionSource: s.nutrition_source,
  }));
  const shopRows = data.shops.map((s) => ({
    key: s.key, nameAr: s.name_ar, nameEn: s.name_en, emoji: s.emoji || '🏪',
    kind: s.kind, inComparison: Boolean(s.in_comparison ?? true), website: s.website ?? null,
  }));
  const targetRows = data.targets.map((t) => ({
    key: t.key, labelAr: t.label_ar, labelEn: t.label_en, emoji: t.emoji || '🎯',
    unit: t.unit, min: t.min, max: t.max, source: t.source,
  }));
  const mealRows = data.meals.map((m) => ({
    key: m.key, name: m.name_en, nameAr: m.name_ar, type: m.slot,
    emoji: m.emoji || '🍽️', sourceUrl: m.source_url || null, ingredients: m.ingredients,
    price: 0, // recalculated from the current shop prices below
    calories: Math.round(m.ingredients.reduce((sum, { staple, qty }) => {
      const s = staplesByKey[staple];
      return sum + ((qty * (s.grams_per_unit || 0)) / 100) * (s.nutrition?.kcal || 0);
    }, 0)),
    allergens: allergensForIngredients(m.ingredients),
  }));

  const toPriceRow = (o) => ({
    staple: o.staple, shop: o.shop, productTitle: o.product_title, packSize: o.pack_size,
    packPriceEgp: o.pack_price_egp, unitPriceEgp: o.pack_price_egp / o.pack_size,
    isPromo: Boolean(o.is_promo), observedOn: o.observed_on, source: o.source,
    sourceUrl: o.source_url, notes: o.notes, collector: 'seed',
  });
  const priceId = (p) => [p.staple, p.shop, p.observedOn, p.packPriceEgp, p.packSize].join('|');
  const seen = new Set();
  const incomingPrices = data.observations.map(toPriceRow).filter((p) => !seen.has(priceId(p)) && seen.add(priceId(p)));
  let newPriceCount = incomingPrices.length;

  // Upsert the current records first. In replace mode stale keys are removed only
  // after the new versions have been written successfully.
  await Staple.bulkWrite(syncByKey(stapleRows));
  await Shop.bulkWrite(syncByKey(shopRows));
  await NutritionTarget.bulkWrite(syncByKey(targetRows));
  await Meal.bulkWrite(syncByKey(mealRows));

  if (replace) {
    // Stage the replacement price snapshot before removing any old seed-owned prices.
    // If this step fails, the previous seed prices are still intact and the job can be rerun.
    await Price.deleteMany({ collector: 'seed_replacement' });
    if (incomingPrices.length) {
      await Price.insertMany(incomingPrices.map((price) => ({ ...price, collector: 'seed_replacement' })));
    }
    const oldSeedPrices = await Price.find({ collector: 'seed' }).select('_id').lean();
    const oldSeedIds = oldSeedPrices.map((price) => price._id);
    if (oldSeedIds.length) await Retraction.deleteMany({ price: { $in: oldSeedIds } });
    await Price.deleteMany({ collector: 'seed' });
    await Price.updateMany({ collector: 'seed_replacement' }, { $set: { collector: 'seed' } });

    // Remove only obsolete shared catalogue rows. Personal dishes have no shared key.
    await Meal.deleteMany({ key: { $type: 'string', $nin: keys.mealKeys } });
    await Staple.deleteMany({ key: { $nin: keys.stapleKeys } });
    await Shop.deleteMany({ key: { $nin: keys.shopKeys } });
    await NutritionTarget.deleteMany({ key: { $nin: data.targets.map((target) => target.key) } });
  } else {
    const known = new Set((await Price.find().lean()).map(priceId));
    const newPrices = incomingPrices.filter((price) => !known.has(priceId(price)) && known.add(priceId(price)));
    if (newPrices.length) await Price.insertMany(newPrices);
    newPriceCount = newPrices.length;
  }

  await app.locals.refreshMealPrices();
  return {
    mode: replace ? 'replace' : 'sync',
    syncedMeals: data.meals.length,
    syncedStaples: data.staples.length,
    syncedShops: data.shops.length,
    syncedTargets: data.targets.length,
    newPrices: newPriceCount,
  };
}

module.exports = seed;
module.exports.allergensForIngredients = allergensForIngredients;
module.exports.ALLERGEN_STAPLES = ALLERGEN_STAPLES;

if (require.main === module) {
  const replace = process.argv.includes('--replace');
  mongoose
    .connect(process.env.MONGO_URI)
    .then(() => seed({ replace }))
    .then((counts) => console.log('Data loaded:', counts))
    .catch((error) => {
      console.error('Loading failed:', error.message);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}
