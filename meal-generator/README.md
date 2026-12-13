# Basic Daily Budget Meal Generator

React (Vite) frontend + Node/Express backend + MongoDB, built per the architecture blueprint v3.

```
backend/   server.js (all endpoints) + schemas.js (all models)
frontend/  React: pages/Dashboard.jsx + feature components; API requests are routed through src/api.js
```

## Implemented in Part 1: Meals Catalog, Shop Prices and Arabic

Part 1 preserves the Meals Catalog add/list/delete operations and adds prepared Egyptian meals, shop-price comparison, dated price history, diet and meal-type filters, sorting, and English/Arabic support. See [PART-1-README.md](PART-1-README.md) for setup, seed, API, testing, and verification instructions.

Run `npm run seed` from `backend/` to load the prepared meals, staples, shops, and price observations from `backend/mock-data.json`. The seed is idempotent and does not replace user-created meals.

The weekly planner and the remaining feature upgrades are not part of Part 1. Their implementation should be documented with their respective parts rather than described as completed here.

## Run

The database is MongoDB Atlas. Copy `backend/.env.example` to `backend/.env` and put the
Atlas connection string in `MONGO_URI` (keep `/meal-generator` before the `?`).
`.env` holds the password, so it is git-ignored: never commit it.
Your IP must be allowed in Atlas → Network Access.

```bash
cd backend
npm install
npm run seed
npm start          # API on http://localhost:5000
```

In a second terminal:

```bash
cd frontend
npm install
npm run dev        # app on http://localhost:5173 (proxies /api to the backend)
```

## Tests

Run backend tests:

```bash
cd backend
npm test
```

Validation tests run without a database. The full API tests need a **throwaway** MongoDB
(never the Atlas production or shared database, because the test database is cleared):

```bash
MONGO_URI_TEST=mongodb://localhost:27017/meal-generator-test npm test
```

Check the frontend build separately:

```bash
cd frontend
npm run build
```

There is no `npm test` script in `frontend/package.json` at this stage.

## CI/CD (GitHub Actions + GitHub Pages)

The `.github/workflows/ci.yml` workflow runs backend tests against a temporary MongoDB
service and builds the Vite frontend on pushes and pull requests. A push to `main` (or a
manual run on `main`) also uploads the frontend build and deploys it to GitHub Pages,
but only after both checks pass.

See the repository-root `DEPLOYMENT.md` for the one-time GitHub Pages, Vercel, MongoDB
Atlas, and `VITE_API_BASE_URL` configuration steps.

## Issues

Issue forms (bug, feature, task) and a PR checklist are in the repo-root `.github/`.
To create the labels and one starter issue per part (FR-01 to FR-05 + CI/CD),
install the GitHub CLI, run `gh auth login`, then once, from the repo root:

```bash
bash .github/create-issues.sh
```

## Agreed assumptions (SRS gaps)

- **TDEE**: Mifflin-St Jeor using the average of the male/female constants
  (`10·kg + 6.25·cm − 5·age − 78`) × 1.2 (sedentary). No extra input fields.
- **Shopping list**: one active list (the latest). Items are entered by name and
  estimated price, or added from a saved plan's three meals.
- **Allergen match** is case-insensitive.
- One currency unit is used for all prices.