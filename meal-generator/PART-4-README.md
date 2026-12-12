# Part 4 of 5: BMI & Calories (FR-04)

Calculate BMI, BMI category and estimated daily calories from weight, height and age, and show recent history.

## Before you start

Parts 1 to 3 must already be extracted in the same folder.

## How to apply

1. Extract this zip into your repo folder. It contains a `meal-generator/` folder.
2. Allow it to **overwrite** existing files. The shared files (`backend/server.js`, `backend/schemas.js`, `frontend/src/pages/Dashboard.jsx`) are full replacements that already contain the earlier parts, so nothing needs to be merged by hand.
3. No new packages are needed for this part.

## Run it

```
cd meal-generator/backend
npm start          # API on http://localhost:5000
```

In a second terminal:

```
cd meal-generator/frontend
npm run dev        # app on http://localhost:5173
```

## Test it

Open BMI & Calories, enter 70 kg, 175 cm, age 22. You should get BMI 22.9 (Normal) and 1927 kcal.

> Daily calories use Mifflin-St Jeor with the average of the male and female constants (-78) times 1.2 (sedentary), because the SRS has no sex or activity input.

Automatic tests for this part are in `backend/tests/bmi.test.js`:

```
cd meal-generator/backend
npm test
```

Without `MONGO_URI_TEST` only the input-validation tests run; the database tests run in CI (GitHub Actions starts a throwaway MongoDB). Never set `MONGO_URI_TEST` to your Atlas URI: the test database is wiped.

## What this part adds

**Endpoints (in `backend/server.js`):**

- `POST /api/calculations`
- `GET /api/calculations`

**MongoDB collection:** HealthCalculations (weightKg, heightCm, age, bmi, bmiCategory, dailyCalories, createdAt)

**Files in this zip:**

- `backend/schemas.js`
- `backend/server.js`
- `frontend/src/components/BmiCalculator/BmiCalculator.jsx`
- `frontend/src/components/BmiCalculator/BmiCalculator.module.css`
- `frontend/src/pages/Dashboard.jsx`
- `backend/tests/bmi.test.js`
- `PART-4-README.md` (this file)

## Phase 2: Diets and personal targets (F-08)

In **BMI & Calories**, open **My nutrition** to choose from the seven diets and optionally enter your sex, age, weight, height, activity and goal. Seed the catalog with `npm run seed` in the backend if the reference targets are missing.

The screen calls `POST /api/nutrition/targets` with the selected diet and optional profile. Without a profile it shows reference targets, and invalid details return HTTP 400. The settings are saved in browser storage under `nutrition`. **Clear profile** removes the details from browser storage while keeping the diet. The API calculates the response without storing the profile.

Choose **Build my week** to open the weekly planner. Meal choices and suggested weeks follow the active diet, and the weekly comparison uses the personalized targets when a profile is present. The original BMI and calories calculator and its history are unchanged.

## Commit and push

```
git add meal-generator
git commit -m "Part 4: BMI & Calories (FR-04)"
git push
```

If you created the starter issues, add `Closes #<number>` (the FR-04 issue) to the commit message so GitHub closes it. After pushing, open the **Actions** tab: the CI run must be green.

Next: extract `part5-shopping-list.zip` and follow its `PART-5-README.md`.
