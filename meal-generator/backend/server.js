const dns = require('dns');
dns.setServers(['1.1.1.1', '8.8.8.8']);
require('dotenv').config();



const path = require('path');

const fs = require('fs');
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const { Meal, SavedPlan, HealthCalculation, ShoppingList } = require('./schemas');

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
// FR-01 - Meals Catalog
// ---------------------------------------------------------------
app.get('/api/meals', async (req, res) => {
  try {
    const meals = await Meal.find().sort({ type: 1, name: 1 });
    res.json(meals);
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
