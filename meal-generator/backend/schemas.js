const mongoose = require('mongoose');

// FR-01 - Meals
const mealSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  type: { type: String, required: true, enum: ['breakfast', 'lunch', 'dinner'] },
  price: { type: Number, required: true, min: 0 },
  calories: { type: Number, required: true, min: 0 },
  allergens: { type: [String], default: [] },
});

// FR-03 - SavedPlans
const savedPlanSchema = new mongoose.Schema({
  meals: {
    breakfast: { type: Object, required: true },
    lunch: { type: Object, required: true },
    dinner: { type: Object, required: true },
  },
  totalPrice: { type: Number, required: true },
  totalCalories: { type: Number, required: true },
  createdAt: { type: Date, default: Date.now },
});

// FR-04 - HealthCalculations
const healthCalculationSchema = new mongoose.Schema({
  weightKg: { type: Number, required: true },
  heightCm: { type: Number, required: true },
  age: { type: Number, required: true },
  bmi: { type: Number, required: true },
  bmiCategory: { type: String, required: true },
  dailyCalories: { type: Number, required: true },
  createdAt: { type: Date, default: Date.now },
});

// FR-05 - ShoppingLists
const shoppingListSchema = new mongoose.Schema({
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
  SavedPlan: mongoose.model('SavedPlan', savedPlanSchema, 'SavedPlans'),
  HealthCalculation: mongoose.model('HealthCalculation', healthCalculationSchema, 'HealthCalculations'),
  ShoppingList: mongoose.model('ShoppingList', shoppingListSchema, 'ShoppingLists'),
};
