const mongoose = require('mongoose');

// FR-01 - Meals
const mealSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  type: { type: String, required: true, enum: ['breakfast', 'lunch', 'dinner'] },
  price: { type: Number, required: true, min: 0 },
  calories: { type: Number, required: true, min: 0 },
  allergens: { type: [String], default: [] },
});

module.exports = {
  Meal: mongoose.model('Meal', mealSchema, 'Meals'),
};
