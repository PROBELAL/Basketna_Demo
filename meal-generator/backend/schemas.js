const mongoose = require('mongoose');

// FR-01 - Meals
const mealSchema = new mongoose.Schema({
  // Optional for legacy records; authenticated writes always assign the owner.
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  name: { type: String, required: true, trim: true },
  type: { type: String, required: true, enum: ['breakfast', 'lunch', 'dinner'] },
  price: { type: Number, required: true, min: 0 },
  calories: { type: Number, required: true, min: 0 },
  allergens: { type: [String], default: [] },
  emoji: { type: String, trim: true, maxlength: 12 },
  // Only on meals with ingredients, which the weekly planner uses
  key: { type: String, unique: true, sparse: true },
  nameAr: String,
  sourceUrl: String,
  ingredients: { type: [{ _id: false, staple: String, qty: Number }], default: undefined }, // for one adult serving
});

// FR-01 - Staples: ingredients sold per kg, liter or piece, with nutrition per 100 g
const stapleSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  nameAr: { type: String, required: true },
  nameEn: { type: String, required: true },
  emoji: { type: String, trim: true, maxlength: 12 },
  unit: { type: String, enum: ['kg', 'liter', 'piece'], required: true },
  foodGroup: { type: String, required: true },
  freshDays: { type: Number, required: true, min: 1 }, // a price older than this is called old
  compare: { type: Boolean, default: true }, // false: bought elsewhere, such as bread at the bakery
  gramsPerUnit: Number,
  nutrition: { kcal: Number, protein_g: Number, fat_g: Number, carbs_g: Number, fiber_g: Number, iron_mg: Number },
  nutritionSource: String,
});

// FR-01 - Shops
const shopSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  nameAr: { type: String, required: true },
  nameEn: { type: String, required: true },
  emoji: { type: String, trim: true, maxlength: 12 },
  kind: String,
  inComparison: { type: Boolean, default: true }, // false: official or wholesale reference prices
  website: String,
});

// FR-01 - Prices: one dated price at one shop. Never edited or deleted; a wrong one is retracted.
const priceSchema = new mongoose.Schema({
  staple: { type: String, required: true, index: true },
  shop: { type: String, required: true },
  productTitle: String,
  packSize: { type: Number, required: true, min: 1e-9 }, // in the staple's unit
  packPriceEgp: { type: Number, required: true, min: 0.01 },
  unitPriceEgp: { type: Number, required: true },
  isPromo: { type: Boolean, default: false },
  observedOn: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  source: { type: String, required: true, enum: ['shop_visit', 'online', 'receipt', 'official', 'wholesale'] },
  sourceUrl: String,
  proofNote: String,
  collector: String,
  notes: String,
});

// FR-01 - Retractions
const retractionSchema = new mongoose.Schema({
  price: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true },
  reason: { type: String, required: true },
  createdAt: { type: Date, default: Date.now },
});

// FR-01 - NutritionTargets: per adult, per day
const nutritionTargetSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  labelAr: { type: String, required: true },
  labelEn: { type: String, required: true },
  emoji: { type: String, trim: true, maxlength: 12 },
  unit: { type: String, required: true },
  min: Number,
  max: Number,
  source: String,
});

// FR-01 - Settings
const settingSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  value: { type: String, default: '' },
});

// FR-03 - SavedPlans
const savedPlanSchema = new mongoose.Schema({
  // Optional for legacy records; authenticated writes always assign the owner.
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  meals: {
    breakfast: { type: Object, required: true },
    lunch: { type: Object, required: true },
    dinner: { type: Object, required: true },
  },
  totalPrice: { type: Number, required: true },
  totalCalories: { type: Number, required: true },
  createdAt: { type: Date, default: Date.now },
});

// FR-03 - WeeklyPlans
const weeklyPlanSchema = new mongoose.Schema({
  // Optional for legacy records; authenticated writes always assign the owner.
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  title: { type: String, required: true, maxlength: 120 },
  people: { type: Number, required: true, min: 1, max: 20, validate: Number.isInteger },
  plan: { type: Object, required: true }, // { d0_breakfast: meal key, ... }
  allergens: { type: [String], default: [] },
  diet: { type: String, enum: ['balanced', 'keto', 'tayyibat', 'vegetarian', 'christian_fasting', 'high_protein', 'diabetes'], default: 'balanced' },
  budget: { type: Number, min: 1, max: 1000000 },
  savedTotal: { type: Number, min: 0 },
  savedShop: String,
  createdAt: { type: Date, default: Date.now },
});

// Shared accounts for regular users and administrators
const userSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, trim: true, lowercase: true, maxlength: 254 },
  name: { type: String, required: true },
  passwordHash: { type: String, required: true, select: false, match: /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/ },
  role: { type: String, enum: ['admin', 'user'], default: 'user' },
  createdAt: { type: Date, default: Date.now },
});

// FR-04 - HealthCalculations
const healthCalculationSchema = new mongoose.Schema({
  // Optional for legacy records; authenticated writes always assign the owner.
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  weightKg: { type: Number, required: true },
  heightCm: { type: Number, required: true },
  age: { type: Number, required: true },
  bmi: { type: Number, required: true },
  bmiCategory: { type: String, required: true },
  dailyCalories: { type: Number, required: true },
  // Optional on legacy documents; never rewrite historical calorie assumptions.
  calorieMethod: { type: String, enum: ['personalized_profile', 'legacy_average_sedentary'] },
  createdAt: { type: Date, default: Date.now },
});

// FR-05 - ShoppingLists
const shoppingListSchema = new mongoose.Schema({
  // Optional for legacy records; authenticated writes always assign the owner.
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  items: [
    {
      name: { type: String, required: true, trim: true },
      estimatedPrice: { type: Number, required: true, min: 0 },
      purchased: { type: Boolean, default: false },
    },
  ],
  createdAt: { type: Date, default: Date.now },
});

module.exports = {
  Meal: mongoose.model('Meal', mealSchema, 'Meals'),
  Staple: mongoose.model('Staple', stapleSchema, 'Staples'),
  Shop: mongoose.model('Shop', shopSchema, 'Shops'),
  Price: mongoose.model('Price', priceSchema, 'Prices'),
  Retraction: mongoose.model('Retraction', retractionSchema, 'Retractions'),
  NutritionTarget: mongoose.model('NutritionTarget', nutritionTargetSchema, 'NutritionTargets'),
  Setting: mongoose.model('Setting', settingSchema, 'Settings'),
  SavedPlan: mongoose.model('SavedPlan', savedPlanSchema, 'SavedPlans'),
  WeeklyPlan: mongoose.model('WeeklyPlan', weeklyPlanSchema, 'WeeklyPlans'),
  User: mongoose.model('User', userSchema, 'Users'),
  HealthCalculation: mongoose.model('HealthCalculation', healthCalculationSchema, 'HealthCalculations'),
  ShoppingList: mongoose.model('ShoppingList', shoppingListSchema, 'ShoppingLists'),
};

