# Basketna

Basketna is a budget-aware meal planning application. This repository is being built in five feature parts.

## Current implementation

**Part 1 — Project setup and Meals Catalog (FR-01)** is in `meal-generator/`:

- Express backend with MongoDB persistence
- React + Vite dashboard
- Meals catalog: list, add, and delete meals
- Meal seed data in `meal-generator/mock-meals.json`
- API validation tests

See [Part 1 setup instructions](meal-generator/PART-1-README.md) and the [application README](meal-generator/README.md).

## Run locally

1. Install Node.js 22+ and MongoDB.
2. Copy `meal-generator/backend/.env.example` to `meal-generator/backend/.env` and set `MONGO_URI` to your MongoDB connection string.
3. In one terminal:

   ```bash
   cd meal-generator/backend
   npm install
   npm start
   ```

4. In another terminal:

   ```bash
   cd meal-generator/frontend
   npm install
   npm run dev
   ```

The Vite development server runs at http://localhost:5173 and proxies API calls to the backend on port 5000. Keep real credentials in `.env`; do not commit them.

## Checks and deployment

GitHub Actions workflows in `.github/workflows/` run backend tests, the frontend production build, and a Docker build check on pushes and pull requests. After CI succeeds on `main`, the CD workflow publishes the Docker image to GitHub Container Registry (GHCR). A Render deploy hook is optional and requires the repository secret `RENDER_DEPLOY_HOOK_URL`.

The workflows use the standard, repository-scoped `GITHUB_TOKEN`; no bot accounts or bot integrations are required.
