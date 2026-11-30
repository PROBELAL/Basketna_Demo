# Part 1 of 5: Project setup + Meals Catalog (FR-01)

The project skeleton (backend + frontend) and the Meals Catalog: add, list and delete meals.

## Before you start

This is the first part. Start with an empty repo folder (or the folder you will push from).

You need Node.js and a MongoDB Atlas cluster.

1. Copy `backend/.env.example` to `backend/.env`.
2. Put your Atlas connection string in `MONGO_URI` (keep `/meal-generator` before the `?`).
3. In Atlas → Network Access, allow your IP address.
4. Import `mock-meals.json` into the `Meals` collection to get sample meals.

`.env` contains your password and is git-ignored. **Never commit it.**

## How to apply

1. Extract this zip into your repo folder. It contains a `meal-generator/` folder.
2. Allow it to **overwrite** existing files.
3. Install the packages (only needed once):

   ```
   cd meal-generator/backend
   npm install
   cd ../frontend
   npm install
   ```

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

Open the Meals Catalog tab, add a few breakfast, lunch and dinner meals, then delete one.

Automatic tests for this part are in `backend/tests/meals.test.js`:

```
cd meal-generator/backend
npm test
```

Without `MONGO_URI_TEST` only the input-validation tests run; the database tests run in CI (GitHub Actions starts a throwaway MongoDB). Never set `MONGO_URI_TEST` to your Atlas URI: the test database is wiped.

## What this part adds

**Endpoints (in `backend/server.js`):**

- `GET /api/meals`
- `POST /api/meals`
- `DELETE /api/meals/:id`

**MongoDB collection:** Meals (name, type, price, calories, allergens)

**Files in this zip:**

- `.gitignore`
- `README.md`
- `backend/.env.example`
- `backend/package-lock.json`
- `backend/package.json`
- `backend/schemas.js`
- `backend/server.js`
- `frontend/index.html`
- `frontend/package-lock.json`
- `frontend/package.json`
- `frontend/src/App.jsx`
- `frontend/src/components/MealsCatalog/MealsCatalog.jsx`
- `frontend/src/components/MealsCatalog/MealsCatalog.module.css`
- `frontend/src/main.jsx`
- `frontend/src/pages/Dashboard.jsx`
- `frontend/vite.config.js`
- `mock-meals.json`
- `backend/tests/helpers.js`
- `backend/tests/meals.test.js`
- `Dockerfile`
- `.dockerignore`
- `../.github/` (repo root: CI/CD workflows, issue forms, PR template, `create-issues.sh`)
- `PART-1-README.md` (this file)

## CI/CD and issues (new in Part 1)

This zip also has a `.github/` folder **next to** `meal-generator/`. It must end up in the
root of your repo (the folder you run `git push` from), because GitHub only reads it there.

- **CI** runs on every push and pull request: backend tests (with a throwaway MongoDB),
  frontend build, and a Docker build check.
- **CD** runs after CI passes on `main`: builds one Docker image (API + React app) and
  pushes it to GitHub Packages (`ghcr.io/<owner>/<repo>`).

After you push Part 1, create the labels and one issue per part (needs the GitHub CLI,
`gh auth login` once). Run this **once**, from the repo root:

```
bash .github/create-issues.sh
```

Then assign each FR issue to the teammate doing that part.

## Commit and push

```
git add meal-generator .github
git commit -m "Part 1: Project setup + Meals Catalog (FR-01)"
git push
```

If you created the starter issues, add `Closes #<number>` (the FR-01 issue) to the commit message so GitHub closes it. After pushing, open the **Actions** tab: the CI run must be green.

Next: extract `part2-plan-generator.zip` and follow its `PART-2-README.md`.
