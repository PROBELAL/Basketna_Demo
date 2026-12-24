# Basketna application

This directory contains the React frontend and Express API for Basketna.

Basketna helps users plan meals around a budget and compare estimated meal and grocery costs using dated price observations from Egyptian shops.

## Current application features

- Prepared meal catalogue with nutrition details, ingredient-based allergen tags and filters, diet filters, and shop-cost comparisons.
- Daily meal generation using a budget, diet preference, and allergen exclusions.
- Weekly planning and cost analysis for a selected household size, including available shop and split-shopping comparisons.
- User accounts, private saved daily and weekly plans, and personal shopping lists.
- BMI and daily-calorie estimates with saved calculation history for signed-in users.
- Admin screens for managing shared meals and products.
- English and Arabic interface support.

The prepared data is a snapshot. Shop prices have observation dates and are not live inventory or price feeds. Allergen filters currently support eggs, fish, gluten, milk, peanuts, and soy; tags are based on listed ingredients only and do not verify hidden ingredients or cross-contact.

## Project structure

~~~text
backend/
  server.js       Express API endpoints
  schemas.js      Mongoose models
  seed.js         Catalogue synchronization and controlled replacement
  mock-data.json  Prepared meals, staples, shops, targets, and price observations
  tests/          Backend tests

frontend/
  src/            React pages and feature components
  vite.config.js  Local API proxy and GitHub Pages base path
~~~

## Local setup

Requirements: Node.js 20+, npm, and a MongoDB database.

1. Copy backend/.env.example to backend/.env.
2. Set MONGO_URI to a local or Atlas database, and set a local JWT_SECRET.
3. Start the backend:

   ~~~bash
   cd backend
   npm install
   npm run dev
   ~~~

   The backend normally listens on http://localhost:5000.

4. In a second terminal, start the frontend:

   ~~~bash
   cd frontend
   npm install
   npm run dev
   ~~~

   Open http://localhost:5173. Vite proxies /api requests to the local backend.

To add or synchronize the prepared catalogue in the database configured by MONGO_URI, run npm run seed from backend/. This updates shared records by key and adds missing price observations without deleting old shared records. For an intentional full replacement of the shared catalogue, run npm run seed:replace. Replacement removes shared meals, staples, shops, and nutrition targets not present in mock-data.json, replaces seed-owned price observations, and preserves key-less user-created dishes, manually recorded prices, accounts, saved-plan records, shopping lists, and settings. A saved weekly plan that points to a removed shared meal may reopen with that slot missing. Check the target database before running either command; never use a production connection string for local development.

## Tests

Backend tests use MONGO_URI_TEST and clear the configured test database. Use a dedicated disposable database only; never use production or shared application data.

From backend/:

~~~bash
npm test
~~~

The test suite needs a reachable MongoDB at MONGO_URI_TEST for database-backed tests. GitHub Actions provides a temporary MongoDB service.

From frontend/:

~~~bash
npm test
npm run build
~~~

## Deployment

The deployment target and required settings are maintained in the repository-root [DEPLOYMENT.md](../DEPLOYMENT.md). The frontend is deployed to GitHub Pages, the API runs on Vercel, and the database is MongoDB Atlas.

Production catalogue replacement is a separate manual GitHub Actions workflow. It requires PRODUCTION_MONGO_URI and an explicit confirmation; it is not run automatically by a normal code merge.

For the complete project overview, current seed-data counts, and contribution steps, see the repository-root [README](../README.md).
