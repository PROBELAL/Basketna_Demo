# Part 3 of 5: Saved Plans (FR-03)

Save the generated plan, list saved plans and delete them. Totals are calculated by the backend.

## Before you start

Parts 1 to 2 must already be extracted in the same folder.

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

Generate a plan in Plan Generator, open Saved Plans, click Save current plan, then delete it.

Automatic tests for this part are in `backend/tests/saved-plans.test.js`:

```
cd meal-generator/backend
npm test
```

Without `MONGO_URI_TEST` only the input-validation tests run; the database tests run in CI (GitHub Actions starts a throwaway MongoDB). Never set `MONGO_URI_TEST` to your Atlas URI: the test database is wiped.

## What this part adds

**Endpoints (in `backend/server.js`):**

- `GET /api/plans`
- `POST /api/plans`
- `DELETE /api/plans/:id`

**MongoDB collection:** SavedPlans (meals, totalPrice, totalCalories, createdAt)

**Files in this zip:**

- `backend/schemas.js`
- `backend/server.js`
- `frontend/src/components/SavedPlans/SavedPlans.jsx`
- `frontend/src/components/SavedPlans/SavedPlans.module.css`
- `frontend/src/pages/Dashboard.jsx`
- `backend/tests/saved-plans.test.js`
- `PART-3-README.md` (this file)

## Commit and push

```
git add meal-generator
git commit -m "Part 3: Saved Plans (FR-03)"
git push
```

If you created the starter issues, add `Closes #<number>` (the FR-03 issue) to the commit message so GitHub closes it. After pushing, open the **Actions** tab: the CI run must be green.

Next: extract `part4-bmi-calories.zip` and follow its `PART-4-README.md`.
