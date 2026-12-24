const dns = require('dns');
dns.setServers(['1.1.1.1', '8.8.8.8']);
require('dotenv').config();



const path = require('path');

const fs = require('fs');
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const highsReady = require('highs')(); // HiGHS mixed-integer optimizer for weekly plans
const {
  Meal, Staple, Shop, Price, Retraction, NutritionTarget, Setting,
  SavedPlan, WeeklyPlan, User, HealthCalculation, ShoppingList,
} = require('./schemas');
const catalog = require('./mock-data.json');
const catalogAllergensByKey = new Map(
  catalog.meals.map((meal) => [meal.key, Array.isArray(meal.allergens) ? meal.allergens : []]),
);

const app = express();

const allowedOrigins = new Set([
  'http://localhost:5173',
  ...(process.env.FRONTEND_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
]);

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    return callback(null, false);
  },
  credentials: true,
}));
app.use(express.json());

// Vercel executes the exported Express app without entering the local listen block.
// Keep one MongoDB connection per warm function instance.
let mongoConnectionPromise;
async function connectToDatabase() {
  if (mongoose.connection.readyState === 1) return;
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not configured');

  if (!mongoConnectionPromise) {
    mongoConnectionPromise = mongoose.connect(process.env.MONGO_URI)
      .then(() => ensureAdmin())
      .catch((error) => {
        mongoConnectionPromise = null;
        throw error;
      });
  }

  await mongoConnectionPromise;
}

mongoose.connection.on('disconnected', () => {
  mongoConnectionPromise = null;
});

if (process.env.VERCEL === '1') {
  app.use(async (req, res, next) => {
    try {
      await connectToDatabase();
      next();
    } catch (error) {
      console.error('MongoDB connection or admin setup failed:', error.message);
      res.status(503).json({ message: 'Database connection unavailable' });
    }
  });
}

// Health check (used by CI/CD and the hosting platform)
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', db: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected' });
});

// Small helpers (used by several endpoints)
const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);
const isNonNegative = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const isPositive = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0;

// Shared user/admin sessions: signed JWT, never exposed to frontend JavaScript.
const JWT_SECRET = process.env.JWT_SECRET || require('crypto').randomBytes(32).toString('hex');
if (process.env.NODE_ENV === 'production' && (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)) {
  throw new Error('JWT_SECRET must contain at least 32 characters in production');
}
const COOKIE = { httpOnly: true, sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'strict', secure: process.env.NODE_ENV === 'production', path: '/api' };
const SESSION_HOURS = 12;
const LOGIN_WINDOW = 15 * 60000;
const failedLogins = new Map(); // Per email/IP, process-local; resets on restart.
const dummyPasswordHash = bcrypt.hashSync(require('crypto').randomBytes(32).toString('hex'), 12);
const publicUser = (user) => user && ({ _id: user._id, email: user.email, name: user.name, role: user.role });

async function currentUser(req) {
  try {
    const token = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith('session='))?.slice(8);
    if (!token) return null;
    const { sub } = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
    if (typeof sub !== 'string' || !isValidId(sub)) return null;
    return await User.findById(sub);
  } catch (error) {
    if (['JsonWebTokenError', 'TokenExpiredError', 'NotBeforeError'].includes(error.name)) return null;
    throw error;
  }
}

async function requireAuth(req, res, next) {
  res.set('Cache-Control', 'no-store');
  try {
    req.user = await currentUser(req);
    if (!req.user) return res.status(401).json({ message: 'Please sign in' });
    next();
  } catch {
    res.status(500).json({ message: 'Server error' });
  }
}

const requireRole = (role) => (req, res, next) => {
  if (!req.user) return res.status(401).json({ message: 'Please sign in' });
  if (req.user.role !== role) return res.status(403).json({ message: 'You do not have permission' });
  next();
};
const adminOnly = [requireAuth, requireRole('admin')];

// Public catalog reads may include this account's custom meals.
async function optionalAuth(req, res, next) {
  res.set('Cache-Control', 'no-store');
  try {
    req.user = await currentUser(req);
    next();
  } catch {
    res.status(500).json({ message: 'Server error' });
  }
}
const sharedMeals = { key: { $type: 'string', $ne: '' } };
const visibleMeals = (user) => user
  ? { $or: [sharedMeals, { userId: user._id, key: { $exists: false } }] }
  : sharedMeals;

function startSession(res, user) {
  const token = jwt.sign({ sub: String(user._id) }, JWT_SECRET, { algorithm: 'HS256', expiresIn: `${SESSION_HOURS}h` });
  res.cookie('session', token, { ...COOKIE, maxAge: SESSION_HOURS * 3600000 });
  return publicUser(user);
}

app.post('/api/auth/register', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const { name, email, password } = req.body || {};
  const fullName = typeof name === 'string' ? name.trim() : '';
  const address = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!fullName || fullName.length > 100) {
    return res.status(400).json({ code: 'invalid_name', message: 'Enter a name of 1 to 100 characters' });
  }
  if (address.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
    return res.status(400).json({ code: 'invalid_email', message: 'Enter a valid email address of up to 254 characters' });
  }
  if (typeof password !== 'string' || [...password].length < 10 || Buffer.byteLength(password, 'utf8') > 72) {
    return res.status(400).json({ code: 'invalid_password', message: 'Use at least 10 characters and no more than 72 UTF-8 bytes' });
  }

  const duplicate = () => res.status(409).json({ code: 'duplicate_email', message: 'An account with this email already exists' });
  try {
    await User.init();
    if (await User.exists({ email: address })) return duplicate();
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({ name: fullName, email: address, passwordHash, role: 'user' });
    return res.status(201).json({ user: publicUser(user), message: 'Account created. You can now sign in.' });
  } catch (error) {
    if (error.code === 11000) return duplicate();
    return res.status(500).json({ message: 'Could not create account' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || email.length > 254 ||
        typeof password !== 'string' || !password || Buffer.byteLength(password, 'utf8') > 72) {
      return res.status(400).json({ message: 'A valid email and password (up to 72 bytes) are required' });
    }
    const address = email.trim().toLowerCase();
    const attemptKey = `${req.ip} ${address}`;
    const now = Date.now();
    // Prune expired entries without clearing active locks.
    for (const [key, entry] of failedLogins) {
      if (entry.until <= now && entry.failures.every((at) => at <= now - LOGIN_WINDOW)) failedLogins.delete(key);
    }
    const blocked = () => {
      const until = failedLogins.get(attemptKey)?.until || 0;
      if (until <= Date.now()) return false;
      res.set('Retry-After', String(Math.ceil((until - Date.now()) / 1000)));
      res.status(429).json({ message: 'Too many attempts. Try again in 15 minutes' });
      return true;
    };
    if (blocked()) return;
    if (!failedLogins.has(attemptKey) && failedLogins.size >= 10000) {
      return res.status(429).json({ message: 'Too many attempts. Try again later' });
    }
    const user = await User.findOne({ email: address }).select('+passwordHash');
    const ok = await bcrypt.compare(password, user?.passwordHash || dummyPasswordHash);
    // Recheck after bcrypt, so parallel requests cannot bypass a newly imposed lock.
    if (blocked()) return;
    if (!user || !ok || !['admin', 'user'].includes(user.role)) {
      const at = Date.now();
      const failures = (failedLogins.get(attemptKey)?.failures || []).filter((time) => time > at - LOGIN_WINDOW);
      failures.push(at);
      failedLogins.set(attemptKey, { failures, until: failures.length >= 10 ? at + LOGIN_WINDOW : 0 });
      return res.status(401).json({ message: 'Wrong email or password' });
    }
    failedLogins.delete(attemptKey);
    res.json({ user: startSession(res, user) });
  } catch {
    res.status(500).json({ message: 'Server error' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  res.clearCookie('session', COOKIE);
  res.json({ message: 'Signed out' });
});
app.get('/api/auth/me', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    res.json({ user: publicUser(await currentUser(req)) });
  } catch {
    res.status(500).json({ message: 'Server error' });
  }
});

// First-start bootstrap; never changes an existing admin's credentials.
async function ensureAdmin() {
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (!ADMIN_EMAIL && !ADMIN_PASSWORD) return;
  if (await User.exists({ role: 'admin' })) return;
  if (typeof ADMIN_EMAIL !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ADMIN_EMAIL.trim()) || ADMIN_EMAIL.length > 254 ||
      typeof ADMIN_PASSWORD !== 'string' || ADMIN_PASSWORD.length < 10 || Buffer.byteLength(ADMIN_PASSWORD, 'utf8') > 72) {
    throw new Error('Set a valid ADMIN_EMAIL and ADMIN_PASSWORD of 10 characters or more, up to 72 UTF-8 bytes');
  }
  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 12);
  await User.updateOne({ email: ADMIN_EMAIL.trim().toLowerCase() }, { $setOnInsert: {
    email: ADMIN_EMAIL.trim().toLowerCase(), name: 'Admin', role: 'admin', passwordHash,
  } }, { upsert: true, runValidators: true });
}
app.locals.ensureAdmin = ensureAdmin;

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
const MEAT_AND_FISH = ['chicken', 'beef', 'minced_beef', 'tilapia', 'tuna_canned', 'salmon',
  'shrimp', 'prawns', 'crab', 'lobster', 'crayfish', 'mussels', 'oysters', 'scallops', 'clams', 'squid', 'octopus', 'snails'];
const DAIRY_AND_EGGS = ['eggs', 'white_cheese', 'milk', 'yogurt', 'ghee', 'butter', 'cooking_cream',
  'mozzarella', 'cheddar', 'parmesan', 'cream_cheese'];
const DIETS = {
  balanced: { emoji: '🥗', sources: ['WHO healthy diet fact sheet', 'FAO/WHO/UNU 2007 protein report'] },
  keto: {
    emoji: '🥑', caution: true, maxNetCarbs: 15,
    excluded: ['rice', 'pasta', 'vermicelli', 'flour', 'bread_baladi', 'bread_subsidized', 'toast', 'burger_buns', 'tortilla',
      'fava_dry', 'fava_canned', 'lentils_yellow', 'lentils_brown', 'chickpeas', 'kidney_beans', 'oats', 'sweet_corn',
      'potatoes', 'sugar', 'honey', 'bananas', 'oranges', 'apples', 'peas_carrots_frozen'],
    sources: ['ADA 2019 nutrition consensus report: very low carbohydrate, 20?50 g non-fiber carbs a day'],
  },
  tayyibat: {
    emoji: '🍚', caution: true, dropTargets: ['veg_fruit_g', 'fiber_g'],
    allowedOnly: ['rice', 'vermicelli', 'potatoes', 'bananas', 'beef', 'minced_beef', 'oil', 'ghee', 'sugar', 'salt', 'tahini'],
    unconfirmed: ['cumin', 'eggplant', 'green_beans_frozen', 'tuna_canned'],
    sources: ['altayebaat.com: allowed, forbidden and vegetables lists (read 30 Oct 2026)'],
  },
  vegetarian: { emoji: '🥦', excluded: MEAT_AND_FISH },
  christian_fasting: {
    emoji: '🌿', caution: true, excluded: [...MEAT_AND_FISH, ...DAIRY_AND_EGGS],
    sources: ['Wikipedia: Fasting and abstinence of the Coptic Orthodox Church (read 11 Dec 2026)'],
  },
  high_protein: {
    emoji: '💪', minProtein: 25, proteinPerKg: 1.6,
    sources: ['ISSN position stand on protein and exercise (2017): 1.4?2.0 g/kg a day', 'Our rule: each meal gives at least 25 g of protein'],
  },
  diabetes: {
    emoji: '🍎', caution: true, excluded: ['sugar'], maxNetCarbs: 60,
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
    Meal.find(sharedMeals).sort({ type: 1, _id: 1 }).lean(),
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
      key: m.key, nameAr: m.nameAr, nameEn: m.name, emoji: m.emoji || '🍽️', slot: m.type, nutrition, unknown, costs, diets, allergens: m.allergens || [],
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

app.get('/api/meals', optionalAuth, async (req, res) => {
  try {
    const [meals, data] = await Promise.all([Meal.find(visibleMeals(req.user)).sort({ type: 1, name: 1 }).lean(), loadData()]);
    res.json(meals.map((m) => {
      const info = data.meals[m.key];
      if (!info) {
        return { ...m, allergens: catalogAllergensByKey.get(m.key) ?? (m.allergens || []) };
      }
      return {
        ...m,
        allergens: catalogAllergensByKey.get(m.key) ?? (m.allergens || []),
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

app.post('/api/meals', requireAuth, async (req, res) => {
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
      userId: req.user._id,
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

app.delete('/api/meals/:id', requireAuth, async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ message: 'Invalid meal ID' });
    const meal = await Meal.findOneAndDelete({ _id: req.params.id, userId: req.user._id, key: { $exists: false } });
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
app.post('/api/generate-plan', optionalAuth, async (req, res) => {
  try {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ message: 'Invalid plan request' });
    }

    const { budget, allergen = '', allergens, diet = 'balanced', excludeMealIds = [] } = body;
    if (!isPositive(budget)) {
      return res.status(400).json({ message: 'Budget must be a number greater than zero' });
    }
    if (typeof allergen !== 'string' ||
        (allergens !== undefined && (!Array.isArray(allergens) || !allergens.every((value) => typeof value === 'string')))) {
      return res.status(400).json({ message: 'Invalid allergen input' });
    }
    if (!Array.isArray(excludeMealIds) ||
        !excludeMealIds.every((id) => typeof id === 'string' && /^[a-f0-9]{24}$/i.test(id))) {
      return res.status(400).json({ message: 'Invalid excludeMealIds' });
    }
    if (typeof diet !== 'string' || !Object.hasOwn(DIETS, diet)) {
      return res.status(400).json({ message: 'Invalid diet' });
    }

    const normalizedAllergens = readAllergens({ allergens: [
      ...(allergens || []), ...(allergen.trim() ? allergen.split(',') : []),
    ] });
    if (normalizedAllergens === null) return res.status(400).json(ALLERGEN_ERROR);
    const selectedAllergens = new Set(normalizedAllergens);
    const dietData = await loadData();

    const allergensForMeal = (meal) => {
      const catalogAllergens = typeof meal.key === 'string'
        ? catalogAllergensByKey.get(meal.key)
        : null;
      return Array.isArray(catalogAllergens)
        ? catalogAllergens
        : (Array.isArray(meal.allergens) ? meal.allergens : []);
    };

    const safeMeals = (await Meal.find(visibleMeals(req.user))).filter((meal) => {
      if (allergensForMeal(meal).some((value) => typeof value === 'string' &&
          selectedAllergens.has(value.trim().toLowerCase()))) return false;
      if (diet === 'balanced') return true;

      // Only catalog meals with calculated diet compatibility can be verified.
      // User-created meals and dishes without reliable ingredient data are balanced-only.
      return typeof meal.key === 'string' && Boolean(dietData.meals[meal.key]?.diets.includes(diet));
    });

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
      return res.status(404).json({
        message: 'No suitable meals match the selected allergens and diet within this budget',
      });
    }

    // Regenerate: drop combos that reuse any of the current meals
    if (excludeMealIds.length > 0) {
      const excluded = new Set(excludeMealIds);
      combos = combos.filter(
        (c) => ![c.b, c.l, c.d].some((m) => excluded.has(String(m._id)))
      );
      if (combos.length === 0) {
        return res.status(404).json({
          message: 'No different plan is available for this budget, allergens and diet',
        });
      }
    }

    const ownCombos = combos.filter((combo) => !combo.b.key || !combo.l.key || !combo.d.key);
    const pick = (ownCombos.length ? ownCombos : combos)[Math.floor(Math.random() * (ownCombos.length ? ownCombos : combos).length)];
    const dailyMeal = (meal) => ({
      ...meal.toObject(),
      allergens: allergensForMeal(meal),
      diets: meal.key ? (dietData.meals[meal.key]?.diets || ['balanced']) : ['balanced'],
      mine: !meal.key,
    });
    res.json({
      meals: { breakfast: dailyMeal(pick.b), lunch: dailyMeal(pick.l), dinner: dailyMeal(pick.d) },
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
const ALLERGENS = ['eggs', 'fish', 'gluten', 'milk', 'peanuts', 'soy'];
const ALLERGEN_ERROR = {
  message: 'Unknown allergen. Allowed allergens: Eggs, Fish, Gluten, Milk, Peanuts, Soy',
  allowed: ['Eggs', 'Fish', 'Gluten', 'Milk', 'Peanuts', 'Soy'],
};
function readAllergens(body) {
  if (body?.allergens === undefined) return [];
  if (!Array.isArray(body.allergens) || !body.allergens.every((value) => typeof value === 'string')) return null;
  const values = body.allergens.map((value) => value.trim().toLowerCase());
  if (values.some((value) => !ALLERGENS.includes(value))) return null;
  return [...new Set(values)];
}
function hasAllergen(meal, wanted = []) {
  return (meal?.allergens || []).some((value) => wanted.includes(String(value).trim().toLowerCase()));
}
async function loadOwnMeals(user) {
  if (!user?._id) return {};
  const rows = await Meal.find({ userId: user._id, key: { $exists: false } }).select('_id name nameAr type price calories allergens userId').lean();
  return Object.fromEntries(rows.map((meal) => {
    const key = `own:${meal._id}`;
    return [key, { key, own: true, nameEn: meal.name, nameAr: meal.nameAr || meal.name, slot: meal.type,
      price: meal.price, calories: meal.calories, allergens: meal.allergens || [], id: String(meal._id) }];
  }));
}

function readPlan(grid, meals, diet, { own = {}, wanted = [] } = {}) {
  const plan = {};
  for (let day = 0; day < 7; day++) {
    for (const slot of SLOTS) {
      const key = grid?.[`d${day}_${slot}`];
      const meal = typeof key === 'string' ? (meals[key] || own[key]) : null;
      if (meal && meal.slot === slot && !hasAllergen(meal, wanted)
          && (meal.own ? (!diet || diet === 'balanced') : (!diet || meal.diets.includes(diet)))) {
        plan[`d${day}_${slot}`] = key;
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

const invalidPeople = {
  message: 'Household size must be a whole number from 1 to 20',
  notice: 'people_invalid',
};
const invalidBudget = { message: 'Budget must be a number from 1 to 1,000,000', notice: 'budget_invalid' };

function validPeople(value) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+$/.test(value.trim()))) return false;
  const count = Number(value);
  return Number.isInteger(count) && count >= 1 && count <= 20;
}

function validBudget(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1 && value <= 1000000;
}

function readPeople(value, settings) {
  if (value === undefined || value === '') return Number(settings.default_people);
  return Number(value);
}

const ACTIVITY_FACTORS = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725, very_active: 1.9 };
const GOAL_ADJUSTMENTS = { lose: -500, maintain: 0, gain: 300 };
const MINIMUM_LOSS_ENERGY = { f: 1200, m: 1500 };

function readNutritionProfile(given) {
  if (!given || typeof given !== 'object' || Array.isArray(given)) return null;
  const measurement = (value) => (typeof value === 'number' || typeof value === 'string') ? Number(value) : NaN;
  const p = {
    sex: given.sex, age: measurement(given.age), weightKg: measurement(given.weightKg),
    heightCm: measurement(given.heightCm), activity: given.activity, goal: given.goal,
  };
  const valid = typeof p.sex === 'string' && Object.hasOwn(MINIMUM_LOSS_ENERGY, p.sex)
    && typeof p.activity === 'string' && Object.hasOwn(ACTIVITY_FACTORS, p.activity)
    && typeof p.goal === 'string' && Object.hasOwn(GOAL_ADJUSTMENTS, p.goal)
    && Number.isInteger(p.age) && p.age >= 18 && p.age <= 100 && p.weightKg >= 30 && p.weightKg <= 250
    && p.heightCm >= 120 && p.heightCm <= 230;
  return valid ? p : null;
}

function nutritionTargets(body, baseTargets, p = readNutritionProfile(body.profile)) {
  const diet = body.diet || 'balanced';
  const rules = DIETS[diet];
  const valid = p !== null;
  let energy = null;
  if (valid) {
    const bmr = 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age + (p.sex === 'm' ? 5 : -161);
    energy = bmr * ACTIVITY_FACTORS[p.activity] + GOAL_ADJUSTMENTS[p.goal];
    if (p.goal === 'lose') energy = Math.max(energy, MINIMUM_LOSS_ENERGY[p.sex]);
  }
  const kcal = energy ?? 2000;
  const weight = valid ? p.weightKg : 70;
  const proteinPerKg = rules.proteinPerKg ?? 0.83;
  const targets = [];
  for (const base of baseTargets) {
    if (rules.dropTargets?.includes(base.key)) continue;
    const t = {
      key: base.key, labelAr: base.labelAr, labelEn: base.labelEn, emoji: base.emoji || (base.key === 'kcal' ? '🔥' : '🎯'), unit: base.unit,
      min: base.min ?? null, max: base.max ?? null, source: base.source || '',
    };
    if (t.key === 'kcal') {
      t.min = Math.round(kcal * 0.75);
      t.max = Math.round(kcal * 1.15);
      t.source = energy ? `Mifflin–St Jeor estimate ${Math.round(kcal)} kcal/day`
        : 'WHO EMRO reference 2,000 kcal/day';
    } else if (t.key === 'protein_g' && (valid || rules.proteinPerKg)) {
      t.min = Math.round(proteinPerKg * weight);
      t.source = `${proteinPerKg} g per kg × ${weight} kg${valid ? '' : ' (reference weight)'}`;
    } else if (t.key === 'iron_mg' && valid) {
      t.min = p.sex === 'f' && p.age < 50 ? 16 : 11;
    } else if (t.key === 'fiber_g' && diet === 'diabetes') {
      t.min = Math.round((14 * kcal) / 1000);
      t.source = 'Dietary Guidelines for Americans: 14 g per 1,000 kcal';
    }
    targets.push(t);
  }
  if (diet === 'keto') targets.push({
    key: 'net_carbs_g', emoji: '🌾', min: null, max: 50, labelAr: 'الكربوهيدرات الصافية',
    labelEn: 'Net carbs', unit: 'g', source: 'ADA 2019 consensus: 20–50 g non-fiber carbs a day',
  });
  if (diet === 'diabetes') targets.push({
    key: 'carbs_g', emoji: '🍞', min: null, max: Math.round((0.45 * kcal) / 4),
    labelAr: 'الكربوهيدرات', labelEn: 'Carbohydrates', unit: 'g',
    source: 'ADA 2019 consensus: low carbohydrate = up to 45% of calories',
  });
  return { diet, profile: valid ? p : null, energy, targets };
}

app.post('/api/nutrition/targets', async (req, res) => {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)
      || (body.diet !== undefined && (typeof body.diet !== 'string' || !Object.hasOwn(DIETS, body.diet)))) {
    return res.status(400).json({ message: 'Invalid diet or request body' });
  }
  const profile = readNutritionProfile(body.profile);
  if (body.profile != null && !profile) {
    return res.status(400).json({ message: 'Invalid personal profile' });
  }
  try {
    const base = await NutritionTarget.find().sort({ _id: 1 }).lean();
    res.set('Cache-Control', 'no-store').json(nutritionTargets(body, base, profile));
  } catch {
    res.status(500).json({ message: 'Server error' });
  }
});

function packsToBuy(qty, shop, prices) {
  const lines = [];
  const missing = [];
  for (const staple of Object.keys(qty).sort()) {
    const price = prices[`${staple}|${shop}`];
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

function analyzeWeek(data, plan, people, targets, own = {}) {
  const { staples, prices, meals, settings } = data;
  const allQty = {};
  const daily = { kcal: 0, protein_g: 0, fat_g: 0, carbs_g: 0, fiber_g: 0, iron_mg: 0, veg_fruit_g: 0, net_carbs_g: 0 };
  const unknown = new Set();
  const ownCounts = {};
  for (const key of Object.values(plan)) {
    if (own[key]) {
      ownCounts[key] = (ownCounts[key] || 0) + 1;
      daily.kcal += own[key].calories || 0;
      continue;
    }
    for (const [staple, qty] of Object.entries(meals[key].ingredients)) allQty[staple] = (allQty[staple] || 0) + qty * people;
    for (const nutrient of Object.keys(daily)) daily[nutrient] += meals[key].nutrition[nutrient] || 0;
    meals[key].unknown.forEach((staple) => unknown.add(staple));
  }
  const ownItems = Object.entries(ownCounts).map(([key, servings]) => ({
    key, nameEn: own[key].nameEn, nameAr: own[key].nameAr, servings,
    cost: own[key].price * servings * people,
  }));
  const ownTotal = ownItems.reduce((sum, item) => sum + item.cost, 0);
  for (const nutrient of Object.keys(daily)) daily[nutrient] /= 7;
  const qty = Object.fromEntries(Object.entries(allQty).filter(([staple]) => staples[staple].compare));
  const totals = [];
  for (const shop of data.comparisonShops) {
    const row = { shop, total: 0, low: 0, high: 0, missing: [], stale: [], freshShare: 0, oldest: null, lines: {} };
    let fresh = 0;
    for (const [staple, quantity] of Object.entries(qty)) {
      const price = prices[`${staple}|${shop}`];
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
  const outside = Object.keys(allQty).filter((staple) => !Object.hasOwn(qty, staple)).map((staple) => {
    const known = Object.values(prices).filter((price) => price.staple === staple)
      .sort((a, b) => a.unitPrice - b.unitPrice);
    const cheapest = known[0];
    return {
      staple, qty: allQty[staple], unit: staples[staple].unit, known,
      cost: cheapest ? allQty[staple] * cheapest.unitPrice : null,
      costShop: cheapest?.shop ?? null,
    };
  });
  const outsideTotal = outside.reduce((sum, item) => sum + (item.cost ?? 0), 0);
  const outsideComplete = outside.every((item) => item.cost !== null);
  const checkout = {};
  for (const row of totals) checkout[row.shop] = row.missing.length ? null : packsToBuy(qty, row.shop, prices).total;
  const checks = targets.map((target) => {
    const value = daily[target.key] ?? 0;
    return { target, value, ok: (target.min == null || value >= target.min) && (target.max == null || value <= target.max) };
  });
  return { plan, people, qty, totals, recommendation, daily, checks, unknownNutrition: [...unknown].sort(), outside, outsideTotal, outsideComplete, checkout, pricedOn: data.date, ownItems, ownTotal };
}

async function solve(objective, rows, upper, integer) {
  const number = (value) => Number(value.toFixed(10)).toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 12 });
  const expression = (coeffs) => coeffs.map((coefficient, index) =>
    coefficient ? `${coefficient < 0 ? '-' : '+'} ${number(Math.abs(coefficient))} x${index}` : '')
    .filter(Boolean).join(' ') || '0 x0';
  const lines = ['Minimize', ` obj: ${expression(objective)}`, 'Subject To'];
  rows.forEach((row, index) => {
    if (row.lo != null && row.lo === row.hi) lines.push(` e${index}: ${expression(row.coeffs)} = ${number(row.lo)}`);
    else {
      if (row.lo != null) lines.push(` l${index}: ${expression(row.coeffs)} >= ${number(row.lo)}`);
      if (row.hi != null) lines.push(` u${index}: ${expression(row.coeffs)} <= ${number(row.hi)}`);
    }
  });
  lines.push('Bounds', ...upper.map((hi, index) => ` 0 <= x${index} <= ${number(hi)}`));
  const generals = integer.map((yes, index) => yes ? `x${index}` : '').filter(Boolean).join(' ');
  if (generals) lines.push('General', ` ${generals}`);
  lines.push('End');
  const result = (await highsReady).solve(lines.join('\n'), { mip_rel_gap: 0 });
  return result.Status === 'Optimal' ? objective.map((_, index) => result.Columns[`x${index}`].Primal) : null;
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
    const softMins = soft ? targets.filter((target) => target.min && dropped.includes(`${target.key} min`)) : [];
    const pad = (coeffs, key = -1, value = 0) => [...coeffs, ...softMins.map((_, index) => index === key ? value : 0)];
    const rows = SLOTS.map((slot) => ({ coeffs: pad(meals.map((meal) => meal.slot === slot ? 1 : 0)), lo: 7, hi: 7 }));
    for (const target of targets) {
      const lo = target.min == null || dropped.includes(`${target.key} min`) ? null : target.min * 7;
      const hi = target.max == null || dropped.includes(`${target.key} max`) ? null : target.max * 7;
      if (lo != null || hi != null) rows.push({ coeffs: pad(meals.map((meal) => meal.nutrition[target.key] ?? 0)), lo, hi });
    }
    softMins.forEach((target, index) => rows.push({
      coeffs: pad(meals.map((meal) => -(meal.nutrition[target.key] ?? 0)), index, target.min * 7), lo: null, hi: 0,
    }));
    return solve(
      [...meals.map((meal) => meal.costs[shop]), ...softMins.map((target) => -1e5 * (order.indexOf(`${target.key} min`) + 1))],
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
    [0, 2, 4, 6, 1, 3, 5].forEach((day, index) => { plan[`d${day}_${slot}`] = picked[index]; });
  }
  return plan;
}

function repeatLimit(meals, settings) {
  const smallest = Math.min(...SLOTS.map((slot) => meals.filter((meal) => meal.slot === slot).length));
  return smallest > 0 ? Math.max(Number(settings.max_repeat), Math.ceil(7 / smallest)) : Number(settings.max_repeat);
}

app.post('/api/week/analyze', optionalAuth, async (req, res) => {
  try {
    if (!validWeekInput(req.body, true)) return res.status(400).json({ message: 'Invalid weekly plan data' });
    const wanted = readAllergens(req.body);
    if (wanted === null) return res.status(400).json(ALLERGEN_ERROR);
    const data = await loadData();
    const own = await loadOwnMeals(req.user);
    const { targets } = nutritionTargets(req.body, data.targets);
    const plan = readPlan(req.body.plan, data.meals, req.body.diet, { own, wanted });
    res.json(analyzeWeek(data, plan, readPeople(req.body.people, data.settings), targets, own));
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

app.post('/api/week/cheapest', async (req, res) => {
  try {
    const wanted = readAllergens(req.body);
    if (wanted === null) return res.status(400).json(ALLERGEN_ERROR);
    if (!validPeople(req.body?.people)) return res.status(400).json(invalidPeople);
    if (!validWeekInput(req.body)) return res.status(400).json({ message: 'Invalid weekly planning data' });
    const data = await loadData();
    const { diet, targets } = nutritionTargets(req.body, data.targets);
    const meals = Object.values(data.meals).filter((meal) => meal.diets.includes(diet) && !hasAllergen(meal, wanted));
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
    const wanted = readAllergens(req.body);
    if (wanted === null) return res.status(400).json(ALLERGEN_ERROR);
    const { budget, people: size } = req.body || {};
    if (!validPeople(size)) return res.status(400).json(invalidPeople);
    if (!validWeekInput(req.body)) return res.status(400).json({ message: 'Invalid weekly planning data' });
    if (!validBudget(budget)) return res.status(400).json(invalidBudget);
    const data = await loadData();
    const people = readPeople(req.body.people, data.settings);
    const { diet, targets } = nutritionTargets(req.body, data.targets);
    const dietMeals = Object.values(data.meals).filter((meal) => meal.diets.includes(diet) && !hasAllergen(meal, wanted));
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
app.get('/api/plans', requireAuth, async (req, res) => {
  try {
    const plans = await SavedPlan.find({ userId: req.user._id }).sort({ createdAt: -1 });
    res.json(plans);
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

app.post('/api/plans', requireAuth, async (req, res) => {
  try {
    const { mealIds } = req.body;
    const types = ['breakfast', 'lunch', 'dinner'];
    if (!mealIds || !types.every((t) => isValidId(mealIds[t]))) {
      return res.status(400).json({ message: 'mealIds must contain valid breakfast, lunch, and dinner IDs' });
    }

    // Totals are computed from the database, not trusted from the frontend
    const meals = {};
    for (const t of types) {
      const meal = await Meal.findOne({ _id: mealIds[t], ...visibleMeals(req.user) });
      if (!meal || meal.type !== t) {
        return res.status(404).json({ message: `The ${t} meal was not found` });
      }
      meals[t] = meal.toObject();
    }
    const plan = await SavedPlan.create({
      userId: req.user._id,
      meals,
      totalPrice: meals.breakfast.price + meals.lunch.price + meals.dinner.price,
      totalCalories: meals.breakfast.calories + meals.lunch.calories + meals.dinner.calories,
    });
    res.status(201).json(plan);
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

app.delete('/api/plans/:id', requireAuth, async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ message: 'Invalid plan ID' });
    const plan = await SavedPlan.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
    if (!plan) return res.status(404).json({ message: 'Plan not found' });
    res.json({ message: 'Plan deleted' });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

// ----- Admin: add, edit and delete dishes and products -----
// Adds a dish, or saves the one with that ID. A dish with ingredients follows the shop prices and joins the weekly planner.
app.post(['/api/admin/meals', '/api/admin/meals/:id'], adminOnly, async (req, res) => {
  try {
    const { id } = req.params;
    const { name, nameAr = '', type, price, calories, allergens = [], ingredients = [] } = req.body;
    if (id && !isValidId(id)) return res.status(400).json({ message: 'Invalid meal ID' });
    if (typeof name !== 'string' || !name.trim() || typeof nameAr !== 'string' || name.length > 100 || nameAr.length > 100) {
      return res.status(400).json({ message: 'Enter a name of up to 100 characters' });
    }
    if (!SLOTS.includes(type)) return res.status(400).json({ message: 'Type must be breakfast, lunch or dinner' });
    if (![price, calories].every((n) => Number.isFinite(n) && n >= 0 && n <= 100000)) {
      return res.status(400).json({ message: 'Price and calories must be numbers from 0 to 100,000' });
    }
    if (!Array.isArray(allergens) || !allergens.every((a) => typeof a === 'string')) {
      return res.status(400).json({ message: 'Allergens must be a list of words' });
    }
    const staples = new Set((await Staple.find().lean()).map((s) => s.key));
    if (!Array.isArray(ingredients) || !ingredients.every((i) => staples.has(i?.staple) && isPositive(i.qty) && i.qty <= 100)) {
      return res.status(400).json({ message: 'Each ingredient needs a product and a quantity up to 100' });
    }
    if (new Set(ingredients.map((i) => i.staple)).size < ingredients.length) {
      return res.status(400).json({ message: 'The same product is there twice' });
    }

    const meal = id ? await Meal.findOne({ _id: id, ...sharedMeals }) : new Meal();
    if (!meal) return res.status(404).json({ message: 'Meal not found' });
    meal.set({
      name: name.trim(), nameAr: nameAr.trim() || name.trim(), type, price, calories, allergens,
      ingredients: ingredients.length > 0 ? ingredients.map(({ staple, qty }) => ({ staple, qty })) : undefined,
    });
    if (!meal.key) meal.key = `dish_${meal._id}`;
    await meal.save();
    await refreshMealPrices();
    res.status(id ? 200 : 201).json(await Meal.findById(meal._id));
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

app.delete('/api/admin/meals/:id', adminOnly, async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ message: 'Invalid meal ID' });
    if (!(await Meal.findOneAndDelete({ _id: req.params.id, ...sharedMeals }))) return res.status(404).json({ message: 'Meal not found' });
    res.json({ message: 'Meal deleted' });
  } catch {
    res.status(500).json({ message: 'Server error' });
  }
});

// Adds a product, or saves the one with that key. prices: { shop: EGP per unit, or null when not sold there }
app.post(['/api/admin/products', '/api/admin/products/:key'], adminOnly, async (req, res) => {
  try {
    const { key } = req.params;
    const { name, nameAr = '', unit, foodGroup, prices } = req.body;
    if (typeof name !== 'string' || !name.trim() || typeof nameAr !== 'string' || name.length > 100 || nameAr.length > 100) {
      return res.status(400).json({ message: 'Enter a name of up to 100 characters' });
    }
    if (!key && !['kg', 'liter', 'piece'].includes(unit)) return res.status(400).json({ message: 'Unit must be kg, liter or piece' });
    const groups = ['vegetables', 'fruits', 'starchy', 'protein', 'dairy', 'grains', 'legumes', 'fats', 'sugars', 'other'];
    if (!groups.includes(foodGroup)) return res.status(400).json({ message: 'Unknown product type' });
    const data = await loadData();
    if (prices !== undefined && (!prices || typeof prices !== 'object' || Array.isArray(prices))) {
      return res.status(400).json({ message: 'Prices must be a shop-to-price object' });
    }
    const entries = Object.entries(prices || {});
    if (!entries.every(([shop, p]) => data.comparisonShops.includes(shop) && (p === null || (isPositive(p) && p >= 0.01 && p <= 100000)))) {
      return res.status(400).json({ message: 'Prices must be from 0.01 to 100,000' });
    }

    const product = key ? await Staple.findOne({ key }) : new Staple({ unit, freshDays: 14 });
    if (!product) return res.status(404).json({ message: 'Product not found' });
    if (key && unit !== undefined && unit !== product.unit) return res.status(400).json({ message: 'A product unit cannot be changed' });
    if (!key) product.key = `product_${product._id}`;
    product.set({ nameEn: name.trim(), nameAr: nameAr.trim() || name.trim(), foodGroup });
    await product.save();

    // Old prices stay in the history: a new price is added after them, and an emptied one is retracted
    for (const [shop, price] of entries) {
      const last = data.prices[`${product.key}|${shop}`];
      if (price === null) {
        for (const old of await Price.find({ staple: product.key, shop })) {
          await Retraction.updateOne({ price: old._id }, { $setOnInsert: { reason: 'Removed by the admin' } }, { upsert: true });
        }
      } else if (!last || Math.round(last.unitPrice * 100) !== Math.round(price * 100)) {
        const packSize = last?.packSize || 1;
        await Price.create({
          staple: product.key, shop, productTitle: last?.productTitle, packSize, packPriceEgp: Math.max(price * packSize, 0.01),
          unitPriceEgp: price, observedOn: today(), source: 'shop_visit', collector: req.user.name,
        });
      }
    }
    await refreshMealPrices();
    res.status(key ? 200 : 201).json(product);
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

// A product used in a dish cannot be deleted, so no dish loses an ingredient
app.delete('/api/admin/products/:key', adminOnly, async (req, res) => {
  try {
    const { key } = req.params;
    const used = await Meal.find({ ...sharedMeals, 'ingredients.staple': key }).lean();
    if (used.length > 0) {
      const names = used.map((m) => m.name).join(', ');
      return res.status(409).json({ message: `This product is used in: ${names}${used.length > 3 ? '…' : ''}. Remove it from them first.` });
    }
    if (!(await Staple.findOneAndDelete({ key }))) return res.status(404).json({ message: 'Product not found' });
    // Retain historical prices and retractions for audit, even after product removal.
    res.json({ message: 'Product deleted' });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

// ----- Weekly plans: meal keys are resolved at today's prices. -----
function savedWeekView(doc, data, own = {}) {
  const wanted = readAllergens({ allergens: doc.allergens || [] }) || [];
  const plan = readPlan(doc.plan, data.meals, doc.diet || 'balanced', { own, wanted });
  const planWasFullyRestored = Object.keys(plan).length === Object.keys(doc.plan || {}).length;
  const week = analyzeWeek(data, plan, doc.people, data.targets, own);
  const cheapest = Object.keys(plan).length ? week.totals.find((x) => x.missing.length === 0) : null;
  return {
    _id: doc._id, title: doc.title, people: doc.people, createdAt: doc.createdAt, plan,
    allergens: wanted.map((value) => value.charAt(0).toUpperCase() + value.slice(1)),
    diet: doc.diet || 'balanced',
    mealCount: Object.keys(plan).length, dailyCalories: week.daily.kcal,
    ownItems: week.ownItems, ownTotal: week.ownTotal,
    budget: doc.budget ?? null,
    savedTotal: planWasFullyRestored ? (doc.savedTotal ?? null) : null,
    savedShop: planWasFullyRestored ? (doc.savedShop ?? null) : null,
    total: cheapest?.total ?? null, shop: cheapest?.shop ?? null,
  };
}
app.get('/api/weekly-plans', requireAuth, async (req, res) => {
  try {
    const [plans, data, own] = await Promise.all([WeeklyPlan.find({ userId: req.user._id }).sort({ createdAt: -1, _id: -1 }).lean(), loadData(), loadOwnMeals(req.user)]);
    res.json(plans.map((doc) => savedWeekView(doc, data, own)));
  } catch {
    res.status(500).json({ message: 'Server error' });
  }
});
app.get('/api/weekly-plans/:id', requireAuth, async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ message: 'Invalid plan ID' });
    const doc = await WeeklyPlan.findOne({ _id: req.params.id, userId: req.user._id }).lean();
    if (!doc) return res.status(404).json({ message: 'Plan not found' });
    const [data, own] = await Promise.all([loadData(), loadOwnMeals(req.user)]);
    res.json(savedWeekView(doc, data, own));
  } catch {
    res.status(500).json({ message: 'Server error' });
  }
});

app.post('/api/weekly-plans', requireAuth, async (req, res) => {
  try {
    const { title = '', people, budget } = req.body || {};
    const wanted = readAllergens(req.body);
    if (wanted === null) return res.status(400).json(ALLERGEN_ERROR);
    if (budget !== undefined && !validBudget(budget)) return res.status(400).json(invalidBudget);
    if (!validWeekInput(req.body, true) || Object.keys(req.body.plan).length === 0 ||
        Object.entries(req.body.plan).some(([slot, key]) => !/^d[0-6]_(breakfast|lunch|dinner)$/.test(slot) || typeof key !== 'string')) {
      return res.status(400).json({ message: 'Supply a week plan and an integer household size from 1 to 20' });
    }
    if (typeof title !== 'string' || title.length > 120) {
      return res.status(400).json({ message: 'Title must be at most 120 characters' });
    }
    const [data, own] = await Promise.all([loadData(), loadOwnMeals(req.user)]);
    const plan = readPlan(req.body.plan, data.meals, req.body.diet || 'balanced', { own, wanted });
    if (Object.keys(plan).length !== Object.keys(req.body.plan).length) {
      return res.status(400).json({ message: 'Each slot must contain an existing meal of the matching type' });
    }
    const count = readPeople(people, data.settings);
    if (!Number.isInteger(count) || count < 1 || count > 20) return res.status(400).json({ message: 'Invalid household size' });
    const week = analyzeWeek(data, plan, count, data.targets, own);
    const cheapest = week.totals.find((row) => row.missing.length === 0);
    const doc = await WeeklyPlan.create({
      userId: req.user._id, title: title.trim() || data.date, people: count, plan, budget, allergens: wanted, diet: req.body.diet || 'balanced',
      savedTotal: cheapest?.total, savedShop: cheapest?.shop,
    });
    res.status(201).json(doc);
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

app.delete('/api/weekly-plans/:id', requireAuth, async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(400).json({ message: 'Invalid plan ID' });
    const doc = await WeeklyPlan.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
    if (!doc) return res.status(404).json({ message: 'Plan not found' });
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
// Supported adult profile boundaries, shared with My Nutrition.
const BMI_INPUT_LIMITS = {
  age: { min: 18, max: 100 },
  weightKg: { min: 30, max: 250 },
  heightCm: { min: 120, max: 230 },
};

function validateBmiInputs({ weightKg, heightCm, age } = {}) {
  if (typeof age !== 'number' || !Number.isFinite(age) || !Number.isInteger(age)
      || age < BMI_INPUT_LIMITS.age.min || age > BMI_INPUT_LIMITS.age.max) return 'Invalid age';
  if (typeof weightKg !== 'number' || !Number.isFinite(weightKg)
      || weightKg < BMI_INPUT_LIMITS.weightKg.min || weightKg > BMI_INPUT_LIMITS.weightKg.max) return 'Invalid weight';
  if (typeof heightCm !== 'number' || !Number.isFinite(heightCm)
      || heightCm < BMI_INPUT_LIMITS.heightCm.min || heightCm > BMI_INPUT_LIMITS.heightCm.max) return 'Invalid height';
  return null;
}
app.locals.validateBmiInputs = validateBmiInputs;

function isValidBmiResult({ bmi, bmr, dailyCalories }) {
  return Number.isFinite(bmi) && bmi > 0
    && Number.isFinite(bmr)
    && Number.isFinite(dailyCalories) && dailyCalories > 0;
}
app.locals.isValidBmiResult = isValidBmiResult;

app.post('/api/calculations', optionalAuth, async (req, res) => {
  try {
    const body = req.body || {};
    const { weightKg, heightCm, age } = body;

    const inputError = validateBmiInputs(body);
    if (inputError) return res.status(400).json({ message: inputError });

    const profile = body.profile == null ? null : readNutritionProfile(body.profile);
    if (body.profile != null && !profile) {
      return res.status(400).json({ message: 'Invalid personal profile' });
    }
    if (profile && (profile.weightKg !== weightKg || profile.heightCm !== heightCm || profile.age !== age)) {
      return res.status(400).json({ message: 'Personal profile measurements must match the calculation inputs' });
    }

    const heightM = heightCm / 100;
    const bmi = Math.round((weightKg / (heightM * heightM)) * 10) / 10;
    let bmiCategory = 'Obese';
    if (bmi < 18.5) bmiCategory = 'Underweight';
    else if (bmi < 25) bmiCategory = 'Normal';
    else if (bmi < 30) bmiCategory = 'Overweight';

    // Profile-based estimates use the exact same assumptions as the weekly planner.
    // Legacy requests without a profile keep the original average-sex/sedentary formula.
    const bmr = 10 * weightKg + 6.25 * heightCm - 5 * age - 78;
    const dailyCalories = profile
      ? Math.round(nutritionTargets({ profile }, [], profile).energy)
      : Math.round(bmr * 1.2);
    if (!isValidBmiResult({ bmi, bmr, dailyCalories })) {
      return res.status(400).json({ message: 'Invalid calculation result' });
    }
    const calorieMethod = profile ? 'personalized_profile' : 'legacy_average_sedentary';

    const result = { weightKg, heightCm, age, bmi, bmiCategory, dailyCalories, calorieMethod };
    if (!req.user) return res.status(200).json({ ...result, saved: false });

    const calculation = await HealthCalculation.create({
      userId: req.user._id,
      ...result,
    });
    res.status(201).json({ ...calculation.toObject(), saved: true });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});
app.get('/api/calculations', requireAuth, async (req, res) => {
  try {
    const history = await HealthCalculation.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(10);
    res.json(history);
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

 // ---------------------------------------------------------------
 // FR-05 - Personal Shopping List (the account's most recent list)
 // ---------------------------------------------------------------
 app.get('/api/shopping-lists', requireAuth, async (req, res) => {
   try {
     const list = await ShoppingList.findOne({ userId: req.user._id }).sort({ createdAt: -1 });
     res.json(list || { _id: null, items: [] });
   } catch (error) {
     res.status(500).json({ message: 'Server error' });
   }
 });

 app.post('/api/shopping-lists', requireAuth, async (req, res) => {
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

     let list = await ShoppingList.findOne({ userId: req.user._id }).sort({ createdAt: -1 });
     if (list) {
       list.items.push(...newItems);
       await list.save();
     } else {
       list = await ShoppingList.create({ userId: req.user._id, items: newItems });
     }
     res.status(201).json(list);
   } catch (error) {
     res.status(500).json({ message: 'Server error' });
   }
 });

 app.patch('/api/shopping-lists/:listId/items/:itemId', requireAuth, async (req, res) => {
   try {
     const { listId, itemId } = req.params;
     const { purchased } = req.body;
     if (!isValidId(listId) || !isValidId(itemId)) return res.status(400).json({ message: 'Invalid ID' });
     if (typeof purchased !== 'boolean') return res.status(400).json({ message: 'Purchased must be true or false' });

     const list = await ShoppingList.findOneAndUpdate(
       { _id: listId, userId: req.user._id, 'items._id': itemId },
       { $set: { 'items.$.purchased': purchased } },
       { new: true }
     );
     if (!list) return res.status(404).json({ message: 'Item not found' });
     res.json(list);
   } catch (error) {
     res.status(500).json({ message: 'Server error' });
   }
 });

 app.delete('/api/shopping-lists/:listId/items/:itemId', requireAuth, async (req, res) => {
   try {
     const { listId, itemId } = req.params;
     if (!isValidId(listId) || !isValidId(itemId)) return res.status(400).json({ message: 'Invalid ID' });

     const list = await ShoppingList.findOneAndUpdate(
       { _id: listId, userId: req.user._id, 'items._id': itemId },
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
// ----- Weekly shopping list: whole packs at one shop, grouped by aisle -----
app.post('/api/shopping-lists/week', optionalAuth, async (req, res) => {
  if (!validWeekInput(req.body, true)) {
    return res.status(400).json({ message: 'A valid weekly plan and household size are required' });
  }

  const expectedSlots = Array.from({ length: 7 }, (_, day) =>
    SLOTS.map((slot) => `d${day}_${slot}`)
  ).flat();
  const submittedKeys = Object.keys(req.body.plan);
  if (submittedKeys.length !== expectedSlots.length
      || expectedSlots.some((key) => typeof req.body.plan[key] !== 'string')
      || submittedKeys.some((key) => !expectedSlots.includes(key))) {
    return res.status(400).json({ message: 'The weekly plan must contain all 21 meal slots' });
  }

  try {
    const wanted = readAllergens(req.body);
    if (wanted === null) return res.status(400).json(ALLERGEN_ERROR);
    const [data, own] = await Promise.all([loadData(), loadOwnMeals(req.user)]);
    const plan = readPlan(req.body.plan, data.meals, req.body.diet || 'balanced', { own, wanted });
    if (Object.keys(plan).length !== expectedSlots.length) {
      return res.status(400).json({ message: 'The weekly plan contains an unknown meal or a meal in the wrong slot' });
    }

    const people = readPeople(req.body.people, data.settings);
    if (!Number.isInteger(people) || people < 1 || people > 20) {
      return res.status(400).json({ message: 'Household size must be between 1 and 20' });
    }
    if (req.body.shop !== undefined && req.body.shop !== ''
        && (typeof req.body.shop !== 'string' || !data.comparisonShops.includes(req.body.shop))) {
      return res.status(400).json({ message: 'Choose one of the available comparison shops' });
    }

    const week = analyzeWeek(data, plan, people, data.targets, own);
    const options = week.totals
      .map((row) => ({ shop: row.shop, total: week.checkout[row.shop], missing: row.missing.length }))
      .sort((a, b) => a.missing - b.missing || (a.total ?? Number.POSITIVE_INFINITY) - (b.total ?? Number.POSITIVE_INFINITY));

    const shop = (req.body.shop && req.body.shop !== '')
      ? req.body.shop
      : week.recommendation.best?.shop || null;
    const { lines, missing, total } = packsToBuy(week.qty, shop, data.prices);

    const groups = {
      produce: ['vegetables', 'fruits', 'starchy'],
      meat: ['protein'],
      dairy: ['dairy'],
      dry: ['grains', 'legumes'],
      pantry: ['fats', 'sugars', 'other'],
    };
    const aisles = Object.entries(groups)
      .map(([aisle, foodGroups]) => ({
        aisle,
        lines: lines.filter((line) => foodGroups.includes(data.staples[line.staple].foodGroup)),
      }))
      .filter((aisle) => aisle.lines.length > 0);

    res.json({
      shop,
      options,
      aisles,
      missing,
      total,
      complete: missing.length === 0,
      people,
      outside: week.outside,
      empty: false,
      ownItems: week.ownItems, ownTotal: week.ownTotal,
      usedTotal: lines.reduce((sum, line) => sum + line.qty * line.price.unitPrice, 0),
      pantryTotal: (aisles.find((aisle) => aisle.aisle === 'pantry')?.lines || [])
        .reduce((sum, line) => sum + line.cost, 0),
    });
  } catch {
    res.status(500).json({ message: 'Server error' });
  }
});

// Production: serve the built React app from the same server
// (frontend/dist locally, or ./public inside the Docker image)
// ---------------------------------------------------------------
const staticDir = [path.join(__dirname, 'public'), path.join(__dirname, '../frontend/dist')]
  .find((dir) => fs.existsSync(path.join(dir, 'index.html')));
if (staticDir) {
  app.use(express.static(staticDir));
  app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(staticDir, 'index.html')));
}

app.use((error, req, res, next) => {
  const status = error.type === 'entity.too.large' ? 413 : error instanceof SyntaxError ? 400 : 500;
  res.status(status).json({ message: status === 500 ? 'Server error' : 'Invalid JSON request body' });
});

// Local development starts a normal HTTP server. Vercel uses the exported app.
if (require.main === module) {
  const PORT = process.env.PORT || 5000;

  connectToDatabase()
    .then(() => {
      console.log('MongoDB connected');
      app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
    })
    .catch((error) => {
      console.error('MongoDB connection or admin setup failed:', error.message);
      process.exitCode = 1;
    });
}

module.exports = app;

