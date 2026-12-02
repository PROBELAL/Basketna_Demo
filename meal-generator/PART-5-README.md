# Part 5 of 5: Shopping List (FR-05)

A shopping list: add items with an estimated price, add a saved plan's meals, tick items as bought, delete items, and see the totals.

## Before you start

Parts 1 to 4 must already be extracted in the same folder.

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

Open Shopping List, add an item, tick it as bought, then delete it. Pick a saved plan and click Add plan meals.

Automatic tests for this part are in `backend/tests/shopping-list.test.js`:

```
cd meal-generator/backend
npm test
```

Without `MONGO_URI_TEST` only the input-validation tests run; the database tests run in CI (GitHub Actions starts a throwaway MongoDB). Never set `MONGO_URI_TEST` to your Atlas URI: the test database is wiped.

## What this part adds

**Endpoints (in `backend/server.js`):**

- `GET /api/shopping-lists`
- `POST /api/shopping-lists`
- `PATCH /api/shopping-lists/:listId/items/:itemId`
- `DELETE /api/shopping-lists/:listId/items/:itemId`

**MongoDB collection:** ShoppingLists (items: name, estimatedPrice, purchased; createdAt)

**Files in this zip:**

- `backend/schemas.js`
- `backend/server.js`
- `frontend/src/components/ShoppingList/ShoppingList.jsx`
- `frontend/src/components/ShoppingList/ShoppingList.module.css`
- `frontend/src/pages/Dashboard.jsx`
- `backend/tests/shopping-list.test.js`
- `PART-5-README.md` (this file)

## Commit and push

```
git add meal-generator
git commit -m "Part 5: Shopping List (FR-05)"
git push
```

If you created the starter issues, add `Closes #<number>` (the FR-05 issue) to the commit message so GitHub closes it. After pushing, open the **Actions** tab: the CI run must be green.

This is the last part. After it, all five features are complete.
