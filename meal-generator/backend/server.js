const dns = require('dns');
dns.setServers(['1.1.1.1', '8.8.8.8']);
require('dotenv').config();



const path = require('path');

const fs = require('fs');
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const highsReady = require('highs')(); // HiGHS mixed-integer optimizer for weekly plans
const {
  Meal, Staple, Shop, Price, Retraction, NutritionTarget, Setting,
  SavedPlan, HealthCalculation, ShoppingList,
} = require('./schemas');

const app = express();
app.use(cors());
app.use(express.json());

// Health check (used by CI/CD and the hosting platform)
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', db: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected' });
});

// Small helpers (used by several endpoints)
const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);
const isNonNegative = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const isPositive = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0;

// ---------------------------------------------------------------
// FR-01 - Meals Catalog (meals, shop prices, diets)
// ---------------------------------------------------------------
const SLOTS = ['breakfast', 'lunch', 'dinner'];
const today = () => app.locals.today || new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

const DEFAULT_SETTINGS = {
  city_ar: 'القاهرة', city_en: 'Cairo', neighborhood_ar: '', neighborhood_en: '',
  min_saving_pct: '3', split_min_pct: '8', split_min_egp: '100', max_repeat: '2', default_people: '4',
};

// Eating systems: which ingredients are out, and limits for one serving
const MEAT_AND_FISH = ['chicken', 'beef', 'minced_beef', 'tilapia', 'tuna_canned'];
const DIETS = {
  balanced: { emoji: '??', sources: ['WHO healthy diet fact sheet', 'FAO/WHO/UNU 2007 protein report'] },
  keto: {
    emoji: '??', caution: true, maxNetCarbs: 15,
    excluded: ['rice', 'pasta', 'vermicelli', 'flour', 'bread_baladi', 'bread_subsidized', 'fava_dry', 'fava_canned',
      'lentils_yellow', 'lentils_brown', 'chickpeas', 'potatoes', 'sugar', 'bananas', 'oranges', 'peas_carrots_frozen'],
    sources: ['ADA 2019 nutrition consensus report: very low carbohydrate, 20?50 g non-fiber carbs a day'],
  },
  tayyibat: {
    emoji: '??', caution: true, dropTargets: ['veg_fruit_g', 'fiber_g'],
    allowedOnly: ['rice', 'vermicelli', 'potatoes', 'bananas', 'beef', 'minced_beef', 'oil', 'ghee', 'sugar', 'salt', 'tahini'],
    unconfirmed: ['cumin', 'eggplant', 'green_beans_frozen', 'tuna_canned'],
    sources: ['altayebaat.com: allowed, forbidden and vegetables lists (read 30 Oct 2026)'],
  },
  vegetarian: { emoji: '??', excluded: MEAT_AND_FISH },
  christian_fasting: {
    emoji: '??', caution: true, excluded: [...MEAT_AND_FISH, 'eggs', 'white_cheese', 'milk', 'yogurt', 'ghee'],
    sources: ['Wikipedia: Fasting and abstinence of the Coptic Orthodox Church (read 11 Dec 2026)'],
  },
  high_protein: {
    emoji: '??', minProtein: 25, proteinPerKg: 1.6,
    sources: ['ISSN position stand on protein and exercise (2017): 1.4?2.0 g/kg a day', 'Our rule: each meal gives at least 25 g of protein'],
  },
  diabetes: {
    emoji: '??', caution: true, excluded: ['sugar'], maxNetCarbs: 60,
    sources: ['ADA 2019 nutrition consensus report: low carbohydrate = 26?45% of calories',
      'Dietary Guidelines for Americans: 14 g fiber per 1,000 kcal', 'Our rule: each meal has at most 60 g of net carbs'],
  },
};

// Everything the price and planning features need, read and worked out once per request:
// settings, staples, shops, targets, latest prices ("staple|shop"), and for every meal its
// nutrition, the cost of one serving at each shop, and the diets it fits.
async function loadData(date = today()) {
  const [settingRows, stapleRows, shops, mealRows, targets, priceRows, retractions] = await Promise.all([
    Setting.find().lean(),
    Staple.find().sort({ _id: 1 }).lean(),
    Shop.find().sort({ _id: 1 }).lean(),
    Meal.find({ key: { $exists: true } }).sort({ type: 1, _id: 1 }).lean(),
    NutritionTarget.find().sort({ _id: 1 }).lean(),
    Price.find({ observedOn: { $lte: date } }).sort({ _id: 1 }).lean(),
    Retraction.find().lean(),
  ]);
  const settings = { ...DEFAULT_SETTINGS, ...Object.fromEntries(settingRows.map((s) => [s.key, s.value])) };
  const staples = Object.fromEntries(stapleRows.map((s) => [s.key, s]));

  // Latest price of each staple at each shop. Retracted prices are ignored.
  const retracted = new Set(retractions.map((r) => String(r.price)));
  const groups = {};
  for (const p of priceRows) {
    if (retracted.has(String(p._id)) || !staples[p.staple]) continue;
    (groups[`${p.staple}|${p.shop}`] ||= []).push(p);
  }
  const prices = {};
  for (const [key, rows] of Object.entries(groups)) {
    rows.sort((a, b) => a.observedOn.localeCompare(b.observedOn)); // same day: the later record stays last
    const latest = rows[rows.length - 1];
    const { freshDays } = staples[latest.staple];
    const recent = rows.filter((r) => daysBetween(r.observedOn, latest.observedOn) <= 2 * freshDays).map((r) => r.unitPriceEgp);
    const ageDays = daysBetween(latest.observedOn, date);
    prices[key] = {
      staple: latest.staple, shop: latest.shop, unitPrice: latest.unitPriceEgp,
      low: Math.min(...recent), high: Math.max(...recent),
      observedOn: latest.observedOn, ageDays, stale: ageDays > freshDays,
      isPromo: latest.isPromo, packSize: latest.packSize, productTitle: latest.productTitle,
    };
  }

  const comparisonShops = shops.filter((s) => s.inComparison).map((s) => s.key);
  const meals = {};
  for (const m of mealRows) {
    const ingredients = m.ingredients || [];
    if (ingredients.length === 0 || ingredients.some((i) => !staples[i.staple])) continue;

    // Nutrition of one adult serving
    const nutrition = { kcal: 0, protein_g: 0, fat_g: 0, carbs_g: 0, fiber_g: 0, iron_mg: 0, veg_fruit_g: 0 };
    const unknown = [];
    for (const { staple, qty } of ingredients) {
      const s = staples[staple];
      if (!s.gramsPerUnit || !s.nutrition || Object.keys(s.nutrition).length === 0) {
        unknown.push(staple);
        continue;
      }
      const grams = qty * s.gramsPerUnit;
      for (const n of ['kcal', 'protein_g', 'fat_g', 'carbs_g', 'fiber_g', 'iron_mg']) {
        nutrition[n] += (grams / 100) * (s.nutrition[n] ?? 0);
      }
      if (['vegetables', 'fruits'].includes(s.foodGroup)) nutrition.veg_fruit_g += grams;
    }
    nutrition.net_carbs_g = Math.max(0, nutrition.carbs_g - nutrition.fiber_g);

    // Cost of one serving at each shop that prices every ingredient (bakery bread is not compared)
    const costs = {};
    const compared = ingredients.filter((i) => staples[i.staple].compare);
    for (const shop of compared.length > 0 ? comparisonShops : []) {
      if (compared.every((i) => prices[`${i.staple}|${shop}`])) {
        costs[shop] = compared.reduce((sum, i) => sum + prices[`${i.staple}|${shop}`].unitPrice * i.qty, 0);
      }
    }

    const diets = Object.keys(DIETS).filter((key) => {
      const d = DIETS[key];
      if (key !== 'balanced' && unknown.length > 0) return false; // not sure it fits
      return ingredients.every((i) => (d.allowedOnly ? d.allowedOnly.includes(i.staple) : !d.excluded?.includes(i.staple)))
        && (d.maxNetCarbs == null || nutrition.net_carbs_g <= d.maxNetCarbs)
        && (d.minProtein == null || nutrition.protein_g >= d.minProtein);
    });

    meals[m.key] = {
      key: m.key, nameAr: m.nameAr, nameEn: m.name, slot: m.type, nutrition, unknown, costs, diets,
      ingredients: Object.fromEntries(ingredients.map((i) => [i.staple, i.qty])),
    };
  }
  return { date, settings, staples, shops, comparisonShops, targets, prices, meals };
}

// Keep each seeded meal's price (used by the daily plan) equal to its cost at the cheapest shop
async function refreshMealPrices() {
  const { meals } = await loadData();
  const changes = Object.values(meals).filter((m) => Object.keys(m.costs).length > 0).map((m) => ({
    updateOne: {
      filter: { key: m.key },
      update: { $set: { price: Math.round(Math.min(...Object.values(m.costs)) * 100) / 100 } },
    },
  }));
  if (changes.length > 0) await Meal.bulkWrite(changes);
}
app.locals.refreshMealPrices = refreshMealPrices; // used by seed.js

app.get('/api/meals', async (req, res) => {
  try {
    const [meals, data] = await Promise.all([Meal.find().sort({ type: 1, name: 1 }).lean(), loadData()]);
    res.json(meals.map((m) => {
      const info = data.meals[m.key];
      if (!info) return { ...m, allergens: m.allergens || [] };
      return {
        ...m,
        proteinG: info.nutrition.protein_g,
        netCarbsG: info.nutrition.net_carbs_g,
        diets: info.diets,
        costs: Object.entries(info.costs).map(([shop, cost]) => ({ shop, cost })).sort((a, b) => a.cost - b.cost),
      };
    }));
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

app.post('/api/meals', async (req, res) => {
  try {
    const { name, type, price, calories, allergens = [] } = req.body;
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ message: 'Name is required' });
    }
    if (!['breakfast', 'lunch', 'dinner'].includes(type)) {
      return res.status(400).json({ message: 'Type must be breakfast, lunch, or dinner' });
    }
    if (!isNonNegative(price) || !isNonNegative(calories)) {
      return res.status(400).json({ message: 'Price and calories must be non-negative numbers' });
    }
    if (!Array.isArray(allergens) || !allergens.every((a) => typeof a === 'string')) {
      return res.status(400).json({ message: 'Allergens must be an array of strings' });
    }
    const meal = await Meal.create({
      name: name.trim(),
      type,
      price,
      calories,
      allergens: allergens.map((a) => a.trim()).filter(Boolean),
    });
    res.status(201).json(meal);
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

app.delete('/api/meals/:id', async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ message: 'Invalid meal ID' });
    const meal = await Meal.findByIdAndDelete(req.params.id);
    if (!meal) return res.status(404).json({ message: 'Meal not found' });
    res.json({ message: 'Meal deleted' });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

// Reference data the screens need once: staples, shops, planner meals, diets, settings, counts
app.get('/api/meta', async (req, res) => {
  try {
    const [data, priceCount] = await Promise.all([loadData(), Price.countDocuments()]);
    const all = Object.values(data.prices);
    const pricedShops = new Set(all.map((p) => p.shop).filter((s) => data.comparisonShops.includes(s)));
    res.json({
      settings: data.settings, staples: data.staples, shops: data.shops, meals: data.meals, today: data.date,
      diets: Object.entries(DIETS).map(([key, d]) => ({
        key, emoji: d.emoji, excluded: d.excluded || [], allowedOnly: d.allowedOnly || null,
        unconfirmed: d.unconfirmed || [], sources: d.sources || [], caution: Boolean(d.caution),
      })),
      stats: {
        meals: Object.keys(data.meals).length, shops: pricedShops.size, prices: priceCount,
        latest: all.map((p) => p.observedOn).sort().pop() || null,
      },
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

// Latest price of every staple at every shop
app.get('/api/prices', async (req, res) => {
  try {
    const { prices, shops } = await loadData();
    res.json({ prices, shops: shops.filter((s) => s.inComparison), references: shops.filter((s) => !s.inComparison) });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

// One staple's price history, with chart positions for a 480 x 260 drawing
app.get('/api/prices/:staple', async (req, res) => {
  try {
    const staple = await Staple.findOne({ key: req.params.staple }).lean();
    if (!staple) return res.status(404).json({ message: 'Staple not found' });
    const retracted = (await Retraction.find().lean()).map((r) => r.price);
    const rows = await Price.find({ staple: staple.key, observedOn: { $lte: today() }, _id: { $nin: retracted } }).sort({ observedOn: -1, _id: -1 }).lean();

    const chart = { width: 480, height: 260, lines: {}, yTicks: [], xTicks: [] };
    if (rows.length > 0) {
      const pad = 40;
      const first = rows[rows.length - 1].observedOn;
      const last = rows[0].observedOn;
      const span = daysBetween(first, last);
      let low = Math.min(...rows.map((r) => r.unitPriceEgp));
      let high = Math.max(...rows.map((r) => r.unitPriceEgp));
      if (low === high) {
        low *= 0.9;
        high *= 1.1;
      }
      const x = (d) => (span === 0 ? chart.width / 2 : pad + ((chart.width - 2 * pad) * daysBetween(first, d)) / span);
      const y = (v) => chart.height - pad - ((chart.height - 2 * pad) * (v - low)) / (high - low);
      for (const r of [...rows].reverse()) {
        (chart.lines[r.shop] ||= []).push({ x: x(r.observedOn), y: y(r.unitPriceEgp), date: r.observedOn, value: r.unitPriceEgp });
      }
      chart.yTicks = [0, 1, 2, 3].map((i) => low + ((high - low) * i) / 3).map((v) => ({ y: y(v), value: v }));
      chart.xTicks = [{ x: x(first), date: first }];
      if (span > 0) chart.xTicks.push({ x: x(last), date: last });
    }
    res.json({ staple, rows, chart });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

// ---------------------------------------------------------------
// FR-02 - Plan Generator (handles generate AND regenerate)
// ---------------------------------------------------------------
app.post('/api/generate-plan', async (req, res) => {
  try {
    const { budget, allergen = '', excludeMealIds = [] } = req.body;
    if (!isPositive(budget)) {
      return res.status(400).json({ message: 'Budget must be a number greater than zero' });
    }
    if (typeof allergen !== 'string' || !Array.isArray(excludeMealIds)) {
      return res.status(400).json({ message: 'Invalid allergen or excludeMealIds' });
    }

    // Hard allergen filter (case-insensitive)
    const wanted = allergen.trim().toLowerCase();
    const safeMeals = (await Meal.find()).filter(
      (m) => !wanted || !m.allergens.some((a) => a.toLowerCase() === wanted)
    );

    // Build every breakfast + lunch + dinner combination within budget
    const byType = (t) => safeMeals.filter((m) => m.type === t);
    let combos = [];
    for (const b of byType('breakfast')) {
      for (const l of byType('lunch')) {
        for (const d of byType('dinner')) {
          const totalPrice = b.price + l.price + d.price;
          if (totalPrice <= budget) combos.push({ b, l, d, totalPrice });
        }
      }
    }

    if (combos.length === 0) {
      return res.status(404).json({ message: 'Budget is too low: no safe 3-meal plan fits this budget' });
    }

    // Regenerate: drop combos that reuse any of the current meals
    if (excludeMealIds.length > 0) {
      const excluded = excludeMealIds.map(String);
      combos = combos.filter(
        (c) => ![c.b, c.l, c.d].some((m) => excluded.includes(String(m._id)))
      );
      if (combos.length === 0) {
        return res.status(404).json({ message: 'No different plan is available for this budget and allergen' });
      }
    }

    const pick = combos[Math.floor(Math.random() * combos.length)];
    res.json({
      meals: { breakfast: pick.b, lunch: pick.l, dinner: pick.d },
      totalPrice: pick.totalPrice,
      totalCalories: pick.b.calories + pick.l.calories + pick.d.calories,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});


// ---------------------------------------------------------------
// FR-02 - Weekly planner (F-04)
// Day 0 is Saturday. Plans use d0_breakfast ... d6_dinner keys.
// ---------------------------------------------------------------
function readPlan(grid, meals) {
  const plan = {};
  for (let day = 0; day < 7; day++) {
    for (const slot of SLOTS) {
      const key = grid?.[\`d\${day}_\${slot}\`];
      if (typeof key === 'string' && Object.hasOwn(meals, key) && meals[key].slot === slot) {
        plan[\`d\${day}_\${slot}\`] = key;
      }
    }
  }
  return plan;
}

function validWeekInput(body, requirePlan = false) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return false;
  if (requirePlan && (!body.plan || typeof body.plan !== 'object' || Array.isArray(body.plan))) return false;
  if (body.people !== undefined && body.people !== '' &&
      (!Number.isInteger(Number(body.people)) || Number(body.people) < 1 || Number(body.people) > 20)) return false;
  if (body.diet !== undefined && (typeof body.diet !== 'string' || !Object.hasOwn(DIETS, body.diet))) return false;
  if (body.profile !== undefined && (!body.profile || typeof body.profile !== 'object' || Array.isArray(body.profile))) return false;
  return true;
}

function readPeople(value, settings) {
  if (value === undefined || value === '') return Number(settings.default_people);
  return Number(value);
}

function nutritionTargets(body, baseTargets) {
  const diet = body.diet || 'balanced';
  const rules = DIETS[diet];
  const activity = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725, very_active: 1.9 };
  const goals = { lose: -500, maintain: 0, gain: 300 };
  const lowest = { f: 1200, m: 1500 };
  const given = body.profile || {};
  const p = {
    sex: String(given.sex), age: Number(given.age), weightKg: Number(given.weightKg),
    heightCm: Number(given.heightCm), activity: String(given.activity), goal: String(given.goal),
  };
  const valid = Object.hasOwn(lowest, p.sex) && Object.hasOwn(activity, p.activity) && Object.hasOwn(goals, p.goal)
    && p.age >= 18 && p.age <= 100 && p.weightKg >= 30 && p.weightKg <= 250
    && p.heightCm >= 120 && p.heightCm <= 230;
  let energy = null;
  if (valid) {
    const bmr = 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age + (p.sex === 'm' ? 5 : -161);
    energy = bmr * activity[p.activity] + goals[p.goal];
    if (p.goal === 'lose') energy = Math.max(energy, lowest[p.sex]);
  }
  const kcal = energy ?? 2000;
  const weight = valid ? p.weightKg : 70;
  const proteinPerKg = rules.proteinPerKg ?? 0.83;
  const targets = [];
  for (const base of baseTargets) {
    if (rules.dropTargets?.includes(base.key)) continue;
    const t = {
      key: base.key, labelAr: base.labelAr, labelEn: base.labelEn, unit: base.unit,
      min: base.min ?? null, max: base.max ?? null, source: base.source || '',
    };
    if (t.key === 'kcal') {
      t.min = Math.round(kcal * 0.75);
      t.max = Math.round(kcal * 1.15);
      t.source = energy ? \`Mifflin–St Jeor estimate \${Math.round(kcal)} kcal/day\`
        : 'WHO EMRO reference 2,000 kcal/day';
    } else if (t.key === 'protein_g' && (valid || rules.proteinPerKg)) {
      t.min = Math.round(proteinPerKg * weight);
      t.source = \`\${proteinPerKg} g per kg × \${weight} kg\${valid ? '' : ' (reference weight)'}\`;
    } else if (t.key === 'iron_mg' && valid) {
      t.min = p.sex === 'f' && p.age < 50 ? 16 : 11;
    } else if (t.key === 'fiber_g' && diet === 'diabetes') {
      t.min = Math.round((14 * kcal) / 1000);
      t.source = 'Dietary Guidelines for Americans: 14 g per 1,000 kcal';
    }
    targets.push(t);
  }
  if (diet === 'keto') targets.push({
    key: 'net_carbs_g', min: null, max: 50, labelAr: 'الكربوهيدرات الصافية',
    labelEn: 'Net carbs', unit: 'g', source: 'ADA 2019 consensus: 20–50 g non-fiber carbs a day',
  });
  if (diet === 'diabetes') targets.push({
    key: 'carbs_g', min: null, max: Math.round((0.45 * kcal) / 4),
    labelAr: 'الكربوهيدرات', labelEn: 'Carbohydrates', unit: 'g',
    source: 'ADA 2019 consensus: low carbohydrate = up to 45% of calories',
  });
  return { diet, profile: valid ? p : null, energy, targets };
}

function packsToBuy(qty, shop, prices) {
  const lines = [];
  const missing = [];
  for (const staple of Object.keys(qty).sort()) {
    const price = prices[\`\${staple}|\${shop}\`];
    if (!price) { missing.push(staple); continue; }
    const packs = Math.max(1, Math.ceil(qty[staple] / price.packSize - 1e-9));
    const packPrice = price.unitPrice * price.packSize;
    lines.push({
      staple, qty: qty[staple], packs, packSize: price.packSize, packPrice,
      cost: packs * packPrice, leftover: packs * price.packSize - qty[staple], price,
    });
  }
  return { lines, missing, total: lines.reduce((sum, line) => sum + line.cost, 0) };
}

function analyzeWeek(data, plan, people, targets) {
  const { staples, prices, meals, settings } = data;
  const allQty = {};
  const daily = { kcal: 0, protein_g: 0, fat_g: 0, carbs_g: 0, fiber_g: 0, iron_mg: 0, veg_fruit_g: 0, net_carbs_g: 0 };
  const unknown = new Set();
  for (const key of Object.values(plan)) {
    for (const [staple, qty] of Object.entries(meals[key].ingredients)) allQty[staple] = (allQty[staple] || 0) + qty * people;
    for (const nutrient of Object.keys(daily)) daily[nutrient] += meals[key].nutrition[nutrient] || 0;
    meals[key].unknown.forEach((staple) => unknown.add(staple));
  }
  for (const nutrient of Object.keys(daily)) daily[nutrient] /= 7;
  const qty = Object.fromEntries(Object.entries(allQty).filter(([staple]) => staples[staple].compare));
  const totals = [];
  for (const shop of data.comparisonShops) {
    const row = { shop, total: 0, low: 0, high: 0, missing: [], stale: [], freshShare: 0, oldest: null, lines: {} };
    let fresh = 0;
    for (const [staple, quantity] of Object.entries(qty)) {
      const price = prices[\`\${staple}|\${shop}\`];
      if (!price) { row.missing.push(staple); continue; }
      const cost = price.unitPrice * quantity;
      row.lines[staple] = cost;
      row.total += cost;
      row.low += price.low * quantity;
      row.high += price.high * quantity;
      if (!row.oldest || price.observedOn < row.oldest) row.oldest = price.observedOn;
      if (price.stale) row.stale.push(staple);
      else fresh += cost;
    }
    row.freshShare = row.total ? fresh / row.total : 0;
    if (Object.keys(row.lines).length) totals.push(row);
  }
  totals.sort((a, b) => a.missing.length - b.missing.length || a.total - b.total);
  const complete = totals.filter((row) => row.missing.length === 0);
  const best = complete[0] || null;
  const runnerUp = complete[1] || null;
  const recommendation = {
    kind: 'empty', best: best || totals[0] || null, runnerUp,
    saving: runnerUp && best ? runnerUp.total - best.total : 0, split: null,
  };
  if (Object.keys(qty).length) {
    if (!best) recommendation.kind = 'incomplete';
    else if ([best, runnerUp].some((row) => row && row.freshShare < 0.9)) recommendation.kind = 'stale';
    else {
      const clear = !runnerUp || (best.high < runnerUp.low
        && recommendation.saving >= runnerUp.total * Number(settings.min_saving_pct) / 100);
      recommendation.kind = clear ? 'single' : 'no_clear_winner';
    }
  }
  const outside = Object.keys(allQty).filter((staple) => !(staple in qty)).map((staple) => ({
    staple, qty: allQty[staple], unit: staples[staple].unit,
    known: Object.values(prices).filter((price) => !staples[price.staple].compare
      && staples[price.staple].unit === staples[staple].unit).sort((a, b) => a.unitPrice - b.unitPrice),
  }));
  const checkout = {};
  for (const row of totals) checkout[row.shop] = row.missing.length ? null : packsToBuy(qty, row.shop, prices).total;
  const checks = targets.map((target) => {
    const value = daily[target.key] ?? 0;
    return { target, value, ok: (target.min == null || value >= target.min) && (target.max == null || value <= target.max) };
  });
  return { plan, people, qty, totals, recommendation, daily, checks, unknownNutrition: [...unknown].sort(), outside, checkout, pricedOn: data.date };
}

async function solve(objective, rows, upper, integer) {
  const number = (value) => Number(value.toFixed(10)).toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 12 });
  const expression = (coeffs) => coeffs.map((coefficient, index) =>
    coefficient ? \`\${coefficient < 0 ? '-' : '+'} \${number(Math.abs(coefficient))} x\${index}\` : '')
    .filter(Boolean).join(' ') || '0 x0';
  const lines = ['Minimize', \` obj: \${expression(objective)}\`, 'Subject To'];
  rows.forEach((row, index) => {
    if (row.lo != null && row.lo === row.hi) lines.push(\` e\${index}: \${expression(row.coeffs)} = \${number(row.lo)}\`);
    else {
      if (row.lo != null) lines.push(\` l\${index}: \${expression(row.coeffs)} >= \${number(row.lo)}\`);
      if (row.hi != null) lines.push(\` u\${index}: \${expression(row.coeffs)} <= \${number(row.hi)}\`);
    }
  });
  lines.push('Bounds', ...upper.map((hi, index) => \` 0 <= x\${index} <= \${number(hi)}\`));
  const generals = integer.map((yes, index) => yes ? \`x\${index}\` : '').filter(Boolean).join(' ');
  if (generals) lines.push('General', \` \${generals}\`);
  lines.push('End');
  const result = (await highsReady).solve(lines.join('\\n'), { mip_rel_gap: 0 });
  return result.Status === 'Optimal' ? objective.map((_, index) => result.Columns[\`x\${index}\`].Primal) : null;
}

async function cheapestWeek(allMeals, shop, targets, maxRepeat) {
  const meals = allMeals.filter((meal) => shop in meal.costs);
  if (!meals.length) return null;
  const order = ['iron_mg min', 'fiber_g min', 'veg_fruit_g min', 'kcal max', 'protein_g min', 'kcal min'];
  const limitOf = (constraint) => {
    const [key, side] = constraint.split(' ');
    return targets.find((target) => target.key === key && target[side] != null)?.[side] ?? null;
  };
  const active = order.filter((constraint) => limitOf(constraint) != null);
  const attempt = (dropped, soft = false) => {
    const softMins = soft ? targets.filter((target) => target.min && dropped.includes(\`\${target.key} min\`)) : [];
    const pad = (coeffs, key = -1, value = 0) => [...coeffs, ...softMins.map((_, index) => index === key ? value : 0)];
    const rows = SLOTS.map((slot) => ({ coeffs: pad(meals.map((meal) => meal.slot === slot ? 1 : 0)), lo: 7, hi: 7 }));
    for (const target of targets) {
      const lo = target.min == null || dropped.includes(\`\${target.key} min\`) ? null : target.min * 7;
      const hi = target.max == null || dropped.includes(\`\${target.key} max\`) ? null : target.max * 7;
      if (lo != null || hi != null) rows.push({ coeffs: pad(meals.map((meal) => meal.nutrition[target.key] ?? 0)), lo, hi });
    }
    softMins.forEach((target, index) => rows.push({
      coeffs: pad(meals.map((meal) => -(meal.nutrition[target.key] ?? 0)), index, target.min * 7), lo: null, hi: 0,
    }));
    return solve(
      [...meals.map((meal) => meal.costs[shop]), ...softMins.map((target) => -1e5 * (order.indexOf(\`\${target.key} min\`) + 1))],
      rows, [...meals.map(() => maxRepeat), ...softMins.map(() => 1)],
      [...meals.map(() => true), ...softMins.map(() => false)],
    );
  };
  let dropped = null;
  for (let count = 0; count <= active.length && !dropped; count++) {
    if (await attempt(active.slice(0, count))) dropped = active.slice(0, count);
  }
  if (!dropped) return null;
  for (const constraint of [...active].reverse()) {
    const without = dropped.filter((item) => item !== constraint);
    if (without.length < dropped.length && await attempt(without)) dropped = without;
  }
  const result = await attempt(dropped, true);
  if (!result) return null;
  const counts = result.slice(0, meals.length).map(Math.round);
  const relaxed = dropped.filter((constraint) => {
    const [key, side] = constraint.split(' ');
    const weekly = meals.reduce((sum, meal, index) => sum + (meal.nutrition[key] ?? 0) * counts[index], 0);
    return side === 'min' ? weekly < limitOf(constraint) * 7 - 1e-6 : weekly > limitOf(constraint) * 7 + 1e-6;
  });
  return { meals, counts, cost: meals.reduce((sum, meal, index) => sum + meal.costs[shop] * counts[index], 0), relaxed };
}

function spreadWeek(meals, counts) {
  const plan = {};
  for (const slot of SLOTS) {
    const picked = meals.flatMap((meal, index) => meal.slot === slot ? Array(counts[index]).fill(meal.key) : []).sort();
    [0, 2, 4, 6, 1, 3, 5].forEach((day, index) => { plan[\`d\${day}_\${slot}\`] = picked[index]; });
  }
  return plan;
}

function repeatLimit(meals, settings) {
  const smallest = Math.min(...SLOTS.map((slot) => meals.filter((meal) => meal.slot === slot).length));
  return smallest > 0 ? Math.max(Number(settings.max_repeat), Math.ceil(7 / smallest)) : Number(settings.max_repeat);
}

app.post('/api/week/analyze', async (req, res) => {
  try {
    if (!validWeekInput(req.body, true)) return res.status(400).json({ message: 'Invalid weekly plan data' });
    const data = await loadData();
    const { targets } = nutritionTargets(req.body, data.targets);
    const plan = readPlan(req.body.plan, data.meals);
    res.json(analyzeWeek(data, plan, readPeople(req.body.people, data.settings), targets));
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

app.post('/api/week/cheapest', async (req, res) => {
  try {
    if (!validWeekInput(req.body)) return res.status(400).json({ message: 'Invalid weekly planning data' });
    const data = await loadData();
    const { diet, targets } = nutritionTargets(req.body, data.targets);
    const meals = Object.values(data.meals).filter((meal) => meal.diets.includes(diet));
    const maxRepeat = repeatLimit(meals, data.settings);
    let best = null;
    for (const shop of data.comparisonShops) {
      const week = await cheapestWeek(meals, shop, targets, maxRepeat);
      if (!week) continue;
      if (!best || week.relaxed.length < best.relaxed.length
        || (week.relaxed.length === best.relaxed.length && week.cost < best.cost)) best = { ...week, shop };
    }
    if (!best) return res.status(404).json({
      message: 'No full week fits this diet with the meals and prices available',
      notice: diet === 'balanced' ? 'optimize_failed' : 'diet_no_week',
    });
    res.json({
      plan: spreadWeek(best.meals, best.counts), shop: best.shop, costPerPerson: best.cost, maxRepeat,
      relaxed: [...new Set(best.relaxed.map((constraint) => constraint.split(' ')[0]))],
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

app.post('/api/week/budget', async (req, res) => {
  try {
    const { budget } = req.body || {};
    if (!validWeekInput(req.body) || typeof budget !== 'number' || !Number.isFinite(budget) || budget < 1 || budget > 1000000) {
      return res.status(400).json({ message: 'Budget must be a number from 1 to 1,000,000', notice: 'budget_invalid' });
    }
    const data = await loadData();
    const people = readPeople(req.body.people, data.settings);
    const { diet, targets } = nutritionTargets(req.body, data.targets);
    const dietMeals = Object.values(data.meals).filter((meal) => meal.diets.includes(diet));
    const maxRepeat = repeatLimit(dietMeals, data.settings);
    const perPerson = budget / people;
    const mins = targets.filter((target) => target.min);
    const limits = targets.filter((target) => target.max != null && target.key !== 'kcal');
    const kcalMax = targets.find((target) => target.key === 'kcal')?.max ?? null;
    let best = null;
    let minimum = null;
    for (const shop of data.comparisonShops) {
      const floor = await cheapestWeek(dietMeals, shop, limits, maxRepeat);
      if (!floor) continue;
      minimum = minimum == null ? floor.cost : Math.min(minimum, floor.cost);
      const meals = floor.meals;
      const pad = (coeffs, key = -1, value = 0) => [...coeffs, ...mins.map((_, index) => index === key ? value : 0)];
      const nutrient = (key) => meals.map((meal) => meal.nutrition[key] ?? 0);
      const rows = SLOTS.map((slot) => ({ coeffs: pad(meals.map((meal) => meal.slot === slot ? 1 : 0)), lo: 7, hi: 7 }));
      rows.push({ coeffs: pad(meals.map((meal) => meal.costs[shop])), lo: null, hi: perPerson });
      mins.forEach((target, index) => rows.push({
        coeffs: pad(nutrient(target.key).map((value) => -value), index, target.min * 7), lo: null, hi: 0,
      }));
      const kcalRow = kcalMax == null ? [] : [{ coeffs: pad(nutrient('kcal')), lo: null, hi: kcalMax * 7 }];
      const limitRows = limits.map((target) => ({ coeffs: pad(nutrient(target.key)), lo: null, hi: target.max * 7 }));
      const tieBreak = 1e-4 / Math.max(perPerson, 1);
      const objective = [...meals.map((meal) => meal.costs[shop] * tieBreak), ...mins.map(() => -1)];
      const upper = [...meals.map(() => maxRepeat), ...mins.map(() => 1)];
      const integer = [...meals.map(() => true), ...mins.map(() => false)];
      const solution = (await solve(objective, [...rows, ...kcalRow, ...limitRows], upper, integer))
        || (await solve(objective, [...rows, ...limitRows], upper, integer));
      if (!solution) continue;
      const counts = solution.slice(0, meals.length).map(Math.round);
      const cost = meals.reduce((sum, meal, index) => sum + meal.costs[shop] * counts[index], 0);
      const coverage = {};
      for (const target of mins) {
        const weekly = meals.reduce((sum, meal, index) => sum + (meal.nutrition[target.key] ?? 0) * counts[index], 0);
        coverage[target.key] = Math.min(1, weekly / (target.min * 7));
      }
      const score = Math.round(Object.values(coverage).reduce((sum, value) => sum + value, 0) * 1e6);
      if (!best || score > best.score || (score === best.score && cost < best.cost)) {
        best = { score, shop, meals, counts, cost, coverage };
      }
    }
    if (minimum == null) return res.status(404).json({
      message: 'No full week fits this diet with the meals and prices available',
      notice: diet === 'balanced' ? 'optimize_failed' : 'diet_no_week',
    });
    if (!best) return res.status(404).json({
      message: 'Budget is too low for a full week', notice: 'budget_too_low', minimum: Math.ceil(minimum * people),
    });
    res.json({ plan: spreadWeek(best.meals, best.counts), shop: best.shop, total: best.cost * people, budget, coverage: best.coverage });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

// ---------------------------------------------------------------
// FR-03 - Saved Plans
// ---------------------------------------------------------------
app.get('/api/plans', async (req, res) => {
  try {
    const plans = await SavedPlan.find().sort({ createdAt: -1 });
    res.json(plans);
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

app.post('/api/plans', async (req, res) => {
  try {
    const { mealIds } = req.body;
    const types = ['breakfast', 'lunch', 'dinner'];
    if (!mealIds || !types.every((t) => isValidId(mealIds[t]))) {
      return res.status(400).json({ message: 'mealIds must contain valid breakfast, lunch, and dinner IDs' });
    }

    // Totals are computed from the database, not trusted from the frontend
    const meals = {};
    for (const t of types) {
      const meal = await Meal.findById(mealIds[t]);
      if (!meal || meal.type !== t) {
        return res.status(404).json({ message: `The ${t} meal was not found` });
      }
      meals[t] = meal.toObject();
    }
    const plan = await SavedPlan.create({
      meals,
      totalPrice: meals.breakfast.price + meals.lunch.price + meals.dinner.price,
      totalCalories: meals.breakfast.calories + meals.lunch.calories + meals.dinner.calories,
    });
    res.status(201).json(plan);
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

app.delete('/api/plans/:id', async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ message: 'Invalid plan ID' });
    const plan = await SavedPlan.findByIdAndDelete(req.params.id);
    if (!plan) return res.status(404).json({ message: 'Plan not found' });
    res.json({ message: 'Plan deleted' });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

// ---------------------------------------------------------------
// FR-04 - BMI & Calories
// BMI = kg / m^2
// TDEE assumption (SRS gives no sex/activity): Mifflin-St Jeor with the
// average of the male (+5) and female (-161) constants = -78,
// multiplied by a sedentary activity factor of 1.2.
// ---------------------------------------------------------------
app.post('/api/calculations', async (req, res) => {
  try {
    const { weightKg, heightCm, age } = req.body;
    if (!isPositive(weightKg) || !isPositive(heightCm) || !isPositive(age)) {
      return res.status(400).json({ message: 'Weight, height, and age must be positive numbers' });
    }

    const heightM = heightCm / 100;
    const bmi = Math.round((weightKg / (heightM * heightM)) * 10) / 10;
    let bmiCategory = 'Obese';
    if (bmi < 18.5) bmiCategory = 'Underweight';
    else if (bmi < 25) bmiCategory = 'Normal';
    else if (bmi < 30) bmiCategory = 'Overweight';

    const bmr = 10 * weightKg + 6.25 * heightCm - 5 * age - 78;
    const dailyCalories = Math.round(bmr * 1.2);

    const calculation = await HealthCalculation.create({
      weightKg, heightCm, age, bmi, bmiCategory, dailyCalories,
    });
    res.status(201).json(calculation);
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

app.get('/api/calculations', async (req, res) => {
  try {
    const history = await HealthCalculation.find().sort({ createdAt: -1 }).limit(10);
    res.json(history);
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

 // ---------------------------------------------------------------
 // FR-05 - Shopping List (one active list: the most recent one)
 // ---------------------------------------------------------------
 app.get('/api/shopping-lists', async (req, res) => {
   try {
     const list = await ShoppingList.findOne().sort({ createdAt: -1 });
     res.json(list || { _id: null, items: [] });
   } catch (error) {
     res.status(500).json({ message: 'Server error' });
   }
 });

 app.post('/api/shopping-lists', async (req, res) => {
   try {
     const { items } = req.body;
     if (!Array.isArray(items) || items.length === 0) {
       return res.status(400).json({ message: 'Items must be a non-empty array' });
     }
     for (const item of items) {
       if (!item || typeof item.name !== 'string' || !item.name.trim()) {
         return res.status(400).json({ message: 'Every item needs a name' });
       }
       if (!isNonNegative(item.estimatedPrice)) {
         return res.status(400).json({ message: 'Estimated price must be a non-negative number' });
       }
     }
     const newItems = items.map((i) => ({ name: i.name.trim(), estimatedPrice: i.estimatedPrice }));

     let list = await ShoppingList.findOne().sort({ createdAt: -1 });
     if (list) {
       list.items.push(...newItems);
       await list.save();
     } else {
       list = await ShoppingList.create({ items: newItems });
     }
     res.status(201).json(list);
   } catch (error) {
     res.status(500).json({ message: 'Server error' });
   }
 });

 app.patch('/api/shopping-lists/:listId/items/:itemId', async (req, res) => {
   try {
     const { listId, itemId } = req.params;
     const { purchased } = req.body;
     if (!isValidId(listId) || !isValidId(itemId)) return res.status(400).json({ message: 'Invalid ID' });
     if (typeof purchased !== 'boolean') return res.status(400).json({ message: 'Purchased must be true or false' });

     const list = await ShoppingList.findOneAndUpdate(
       { _id: listId, 'items._id': itemId },
       { $set: { 'items.$.purchased': purchased } },
       { new: true }
     );
     if (!list) return res.status(404).json({ message: 'Item not found' });
     res.json(list);
   } catch (error) {
     res.status(500).json({ message: 'Server error' });
   }
 });

 app.delete('/api/shopping-lists/:listId/items/:itemId', async (req, res) => {
   try {
     const { listId, itemId } = req.params;
     if (!isValidId(listId) || !isValidId(itemId)) return res.status(400).json({ message: 'Invalid ID' });

     const list = await ShoppingList.findOneAndUpdate(
       { _id: listId, 'items._id': itemId },
       { $pull: { items: { _id: itemId } } },
       { new: true }
     );
     if (!list) return res.status(404).json({ message: 'Item not found' });
     res.json(list);
   } catch (error) {
     res.status(500).json({ message: 'Server error' });
   }
 });

// ---------------------------------------------------------------
// Production: serve the built React app from the same server
// (frontend/dist locally, or ./public inside the Docker image)
// ---------------------------------------------------------------
const staticDir = [path.join(__dirname, 'public'), path.join(__dirname, '../frontend/dist')]
  .find((dir) => fs.existsSync(path.join(dir, 'index.html')));
if (staticDir) {
  app.use(express.static(staticDir));
  app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(staticDir, 'index.html')));
}

// Only connect and listen when run directly (tests import the app instead)
if (require.main === module) {
  mongoose
    .connect(process.env.MONGO_URI)
    .then((conn) => console.log(`MongoDB connected: ${conn.connection.host}/${conn.connection.name}`))
    .catch((error) => console.error('MongoDB connection error:', error.message));

  const PORT = process.env.PORT || 5000;
  app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
}

module.exports = app;
