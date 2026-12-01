# Part 2 of 5: Plan Generator (FR-02)

Generate a breakfast + lunch + dinner plan within a daily budget, excluding one allergen, with a Regenerate button.

## Before you start

Part 1 must already be extracted in the same folder.

You also need: Some meals of each type in the catalog (import mock-meals.json or add them in Meals Catalog).

## How to apply

1. Extract this zip into your repo folder. It contains a `meal-generator/` folder.
2. Allow it to **overwrite** existing files. The shared files (`backend/server.js`, `frontend/src/pages/Dashboard.jsx`) are full replacements that already contain the earlier parts, so nothing needs to be merged by hand.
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

Open Plan Generator, enter a budget (and optionally an allergen), click Generate plan, then Regenerate. Try a very low budget to see the "budget too low" message.

Automatic tests for this part are in `backend/tests/plan-generator.test.js`:

```
cd meal-generator/backend
npm test
```

Without `MONGO_URI_TEST` only the input-validation tests run; the database tests run in CI (GitHub Actions starts a throwaway MongoDB). Never set `MONGO_URI_TEST` to your Atlas URI: the test database is wiped.

## What this part adds

**Endpoints (in `backend/server.js`):**

- `POST /api/generate-plan`

**MongoDB collection:** None (reads Meals)

**Files in this zip:**

- `backend/server.js`
- `frontend/src/components/PlanGenerator/PlanGenerator.jsx`
- `frontend/src/components/PlanGenerator/PlanGenerator.module.css`
- `frontend/src/pages/Dashboard.jsx`
- `backend/tests/plan-generator.test.js`
- `PART-2-README.md` (this file)

## Commit and push

```
git add meal-generator
git commit -m "Part 2: Plan Generator (FR-02)"
git push
```

If you created the starter issues, add `Closes #<number>` (the FR-02 issue) to the commit message so GitHub closes it. After pushing, open the **Actions** tab: the CI run must be green.

Next: extract `part3-saved-plans.zip` and follow its `PART-3-README.md`.
