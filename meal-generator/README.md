# Basic Daily Budget Meal Generator

React (Vite) frontend + Node/Express backend + MongoDB, built per the architecture blueprint v3.

```
backend/   server.js (all endpoints) + schemas.js (all models)
frontend/  React: pages/Dashboard.jsx + 5 feature components, each with its own fetch() calls
```

## Upgrade: shop prices and the weekly planner

Each of the five features was upgraded in place; see `PART-1-README.md` to `PART-5-README.md`.
Run `npm run seed` once in `backend/` to load the meals, shops and prices from `mock-data.json`.
It only adds what is missing, so it is safe to run again.

## Run

The database is MongoDB Atlas. Copy `backend/.env.example` to `backend/.env` and put the
Atlas connection string in `MONGO_URI` (keep `/meal-generator` before the `?`).
`.env` holds the password, so it is git-ignored: never commit it.
Your IP must be allowed in Atlas → Network Access.

Sample meals are in `mock-meals.json` (import them into the `Meals` collection).

```
cd backend
npm install
npm start          # http://localhost:5000
```

```
cd frontend
npm install
npm run dev        # http://localhost:5173 (proxies /api to the backend)
```

## Tests

```
cd backend
npm test
```

Validation tests always run. The full API tests need a **throwaway** MongoDB
(never the Atlas one, because the test database is wiped):

```
MONGO_URI_TEST=mongodb://localhost:27017/meal-generator-test npm test
```

## CI/CD (GitHub Actions)

The workflows are in `.github/` at the **repo root** (next to `meal-generator/`),
because GitHub only reads them there.

- **CI** (`.github/workflows/ci.yml`) runs on every push and pull request:
  backend tests against a temporary MongoDB, frontend build, and a Docker build check.
- **CD** (`.github/workflows/cd.yml`) runs after CI passes on `main` (or on a `v*` tag):
  builds one Docker image (API + React app on port 5000) and pushes it to
  `ghcr.io/<owner>/<repo>`. If the repo secret `RENDER_DEPLOY_HOOK_URL` is set,
  it also triggers a deploy on Render.

Run the image yourself:

```
cd meal-generator
docker build -t meal-generator .
docker run -p 5000:5000 -e MONGO_URI="<atlas uri>" meal-generator   # http://localhost:5000
```

## Issues

Issue forms (bug, feature, task) and a PR checklist are in the repo-root `.github/`.
To create the labels and one starter issue per part (FR-01 to FR-05 + CI/CD),
install the GitHub CLI, run `gh auth login`, then once, from the repo root:

```
bash .github/create-issues.sh
```

## Agreed assumptions (SRS gaps)

- **TDEE**: Mifflin-St Jeor using the average of the male/female constants
  (`10·kg + 6.25·cm − 5·age − 78`) × 1.2 (sedentary). No extra input fields.
- **Shopping list**: one active list (the latest). Items are entered by name and
  estimated price, or added from a saved plan's three meals.
- **Allergen match** is case-insensitive.
- One currency unit is used for all prices.
