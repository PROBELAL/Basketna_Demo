# Part 1 of 5: Meals Catalog (FR-01) + Shop Prices and Arabic (F-02)

Part 1 keeps the existing Meals Catalog add/list/delete operations and extends the catalog with prepared Egyptian meals, shop prices, price comparison and history, diet filters, sorting, and English/Arabic support. The selected language is saved in the browser, and Arabic uses right-to-left layout.

This part does not implement the weekly planner or replace the other four feature implementations. Those remain in their own parts.

## Before you start

Start from the current `Basketna_Demo` files, with `meal-generator/backend/.env` already configured.

If a teammate has changed a shared file such as `backend/server.js`, `backend/schemas.js`, or `frontend/src/pages/Dashboard.jsx`, merge the changes instead of blindly overwriting that file.

## What this part adds

- Diet and meal-type filters, plus sorting by price, protein, calories, or name.
- Each prepared meal's one-serving cost at available shops, sorted from cheapest to most expensive.
- The latest product price at each shop, including the observation date, stale-price indication, and missing-price handling.
- Product price history displayed as a chart and dated table.
- English and Arabic interface text across the existing screens, with RTL layout for Arabic and language persistence in `localStorage`.
- Starting data for 59 prepared meals, 44 staples, 12 shops, and 832 dated price observations.
- An idempotent `npm run seed` command. It adds missing keyed data and price observations without replacing user-created meals.

## Apply and seed the data

Extract the Part 1 files into the repository folder. The archive contains a `meal-generator/` directory. Review shared-file changes before allowing any overwrite.

No new npm dependencies are required. Load the starting data once (or safely run the command again):

```bash
cd meal-generator/backend
npm install
npm run seed
```

The seed command reads `backend/mock-data.json`. It is designed to be re-runnable and does not replace existing user-created meals.

## Run the application

Start the backend:

```bash
cd meal-generator/backend
npm start
```

In a second terminal, start the frontend:

```bash
cd meal-generator/frontend
npm install
npm run dev
```

Open the Vite address printed in the terminal (normally `http://localhost:5173`). The backend normally runs on `http://localhost:5000`.

## Verify the feature

1. Open **Meals Catalog** and confirm that the prepared meals load.
2. Filter by a diet and by meal type; try sorting by cheapest, most protein, calories, and name.
3. Confirm that a meal's shop costs are ordered from cheapest to most expensive.
4. Open **Prices**, select a product, and confirm that its dated history and chart are displayed.
5. Check that current prices show their date and stale/missing states where applicable.
6. Switch to Arabic and confirm that the interface changes language and direction. Reload the page and confirm that the selected language is remembered.

## Automated tests and build

Run the backend tests:

```bash
cd meal-generator/backend
npm test
```

The database integration tests use `MONGO_URI_TEST` and must point to a disposable test database because the tests clear their test data. Never point `MONGO_URI_TEST` at a production, shared, or personal Atlas database. Without a test database, only tests that do not require MongoDB can run; CI runs the database-backed tests using a temporary database.

Check the frontend production build:

```bash
cd meal-generator/frontend
npm run build
```

There is no frontend `npm test` script in this part; the frontend verification command is `npm run build`.

A manual browser smoke test is still required in addition to the automated checks. In particular, verify the language switch and the layout at a narrow viewport (375 px).

## API and database changes

The new and extended API endpoints are declared directly in `backend/server.js`:

- `GET /api/meals` — retains the Meals Catalog response and adds available shop costs, nutrition, and diet information for prepared meals.
- `GET /api/meta` — returns products/staples, shops, diets, settings, and summary counts.
- `GET /api/prices` — returns the latest available price for each product at each shop, including its date and freshness status.
- `GET /api/prices/:staple` — returns non-retracted price-history rows and chart data for one product.

The existing `POST /api/meals` and `DELETE /api/meals/:id` operations remain available.

The existing Meals model is extended. This part also adds the `Staples`, `Shops`, `Prices`, `Retractions`, `NutritionTargets`, and `Settings` collections. Model definitions remain in `backend/schemas.js`.

## Architecture and shared translations

The existing project structure is preserved:

- Express endpoints and their database operations remain in `backend/server.js`.
- Mongoose models remain in `backend/schemas.js`.
- Each React feature component keeps its own `fetch()` calls.
- Shared English/Arabic text helpers are in `frontend/src/text.js`; the selected language is passed from `Dashboard.jsx` to the screens.

Use the shared translation helpers rather than creating a second translation dictionary. The helpers include `text()`, `nameOf()`, `money()`, `fixed()`, `dateText()`, and `messageText()`.

## Main files changed by Part 1

- `meal-generator/backend/mock-data.json`
- `meal-generator/backend/package.json`
- `meal-generator/backend/schemas.js`
- `meal-generator/backend/seed.js`
- `meal-generator/backend/server.js`
- `meal-generator/backend/tests/meals.test.js`
- `meal-generator/frontend/index.html`
- `meal-generator/frontend/src/text.js`
- `meal-generator/frontend/src/pages/Dashboard.jsx`
- `meal-generator/frontend/src/components/MealsCatalog/`