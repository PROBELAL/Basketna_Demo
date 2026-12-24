# Basketna

Basketna is a meal-planning and grocery-cost comparison web app built around Egyptian meals and recorded prices from Egyptian shops. It helps users build meal plans around a budget, review estimated costs, and organize what they plan to buy.

**Live site:** [https://probelal.github.io/Basketna_Demo/](https://probelal.github.io/Basketna_Demo/)

## What the app currently includes

- **Meals Catalog:** browse prepared meals, review nutrition and ingredient-based allergen tags, filter by meal type, diet, or allergens, and sort by estimated cost, protein, calories, or name.
- **Shop price comparison:** view recorded product prices by shop, their observation dates, and available price history.
- **Daily planner:** generate a breakfast, lunch, and dinner plan using a budget, diet preference, and allergen exclusions.
- **Weekly planner:** build and analyze a weekly plan for a household size, review estimated totals across shops, and compare supported split-shopping suggestions.
- **Saved plans:** signed-in users can save and reopen their daily and weekly plans.
- **BMI & Calories:** calculate BMI and estimated daily calorie needs from a nutrition profile. Signed-in users can view their calculation history.
- **Shopping List:** maintain a personal list with estimated prices, mark items as purchased, and create a list from a saved plan or weekly plan.
- **Accounts and admin tools:** register and sign in; administrators can manage shared meals and products.
- **Arabic and English:** switch the interface language; Arabic uses right-to-left layout.

Some features require an account. Saved plans, calculation history, and personal shopping lists are tied to the signed-in account.

## Data and pricing notes

The checked-in seed dataset currently contains:

| Data | Records |
| --- | ---: |
| Prepared meals | 250 |
| Staples / ingredients | 72 |
| Shops and price-reference sources | 12 |
| Nutrition targets | 5 |
| Dated price observations | 1,000 |

The price records are **dated observations**, not live connections to shop inventory or continuously refreshed prices. A displayed comparison can be out of date; check the observation date and source before using it to make a purchase decision. Some sources are reference or wholesale prices and are not included as retail shops in every comparison.

Meal nutrition is calculated from the ingredient quantities and the nutrition values stored in the dataset. The current allergen filters cover eggs, fish, gluten, milk, peanuts, and soy. Tags are derived from listed ingredient keys; hidden ingredients, product labels, and cross-contact are not verified. People with severe allergies should always check the original recipe and packaging. BMI and calorie results are estimates and should not be treated as medical advice.

## Technology

- **Frontend:** React 18 and Vite 6
- **Backend:** Node.js 20+ and Express 4
- **Database:** MongoDB with Mongoose
- **Weekly optimization:** HiGHS
- **Authentication:** signed session tokens in HttpOnly cookies
- **Hosting:** GitHub Pages for the frontend, Vercel for the API, and MongoDB Atlas for the database

## Repository layout

~~~text
.
├── .github/
│   └── workflows/
│       ├── ci.yml
│       └── seed-production-catalog.yml
├── DEPLOYMENT.md
└── meal-generator/
    ├── backend/
    │   ├── server.js
    │   ├── schemas.js
    │   ├── seed.js
    │   ├── mock-data.json
    │   └── tests/
    └── frontend/
        └── src/
~~~

Most API endpoints are kept in meal-generator/backend/server.js, and Mongoose models are defined in meal-generator/backend/schemas.js.

## Run locally

### Requirements

- Node.js 20 or newer
- npm
- A MongoDB database (local MongoDB or MongoDB Atlas)

### 1. Configure the backend

Copy the example environment file:

**macOS / Linux**
~~~bash
cp meal-generator/backend/.env.example meal-generator/backend/.env
~~~

**Windows PowerShell**
~~~powershell
Copy-Item meal-generator/backend/.env.example meal-generator/backend/.env
~~~

Edit meal-generator/backend/.env and set at least:

~~~dotenv
MONGO_URI=mongodb://127.0.0.1:27017/meal-generator
PORT=5000
FRONTEND_ORIGINS=http://localhost:5173
JWT_SECRET=replace-with-a-local-secret
~~~

Use your own MongoDB connection string if you use Atlas. For production, JWT_SECRET must be at least 32 characters. Never commit .env files, passwords, database connection strings, or other secrets.

ADMIN_EMAIL and ADMIN_PASSWORD are optional. Set them together when configuring the initial administrator account; use a strong password.

### 2. Install and start the backend

~~~bash
cd meal-generator/backend
npm install
npm run dev
~~~

The API normally listens on http://localhost:5000. Use npm start instead of npm run dev when you do not need Node's watch mode.

### 3. Install and start the frontend

In a second terminal:

~~~bash
cd meal-generator/frontend
npm install
npm run dev
~~~

Open http://localhost:5173. In local development, Vite proxies /api requests to the backend on port 5000.

### 4. Load the prepared catalogue (optional)

To load or synchronize the shared catalogue in the database configured by MONGO_URI:

~~~bash
cd meal-generator/backend
npm run seed
~~~

The normal seed reads mock-data.json, synchronizes shared records by key, and inserts price observations that are not already present. It does not remove old shared records. A separate `npm run seed:replace` mode replaces the shared meals, staples, shops, nutrition targets, and seed-owned price observations that are no longer in the file. It preserves key-less user-created dishes, accounts, saved-plan records, shopping lists, settings, and manually recorded prices. A saved weekly plan that refers to a shared meal removed by the replacement may reopen with that slot missing. **Replacement is destructive to the shared catalogue and must only target the intended database.** Production replacement is available through a separate manual GitHub Actions workflow. Review saved weekly plans first: records remain, but references to removed shared meal keys cannot be resolved.

## Tests and build

### Backend

The backend integration tests require a disposable MongoDB database supplied through MONGO_URI_TEST. The test setup clears that database between tests. **Never point MONGO_URI_TEST at production, a shared database, or a database containing data you need.**

For a local MongoDB instance, run this from meal-generator/backend:

**macOS / Linux**
~~~bash
MONGO_URI_TEST=mongodb://127.0.0.1:27017/meal-generator-test npm test
~~~

**Windows PowerShell**
~~~powershell
$env:MONGO_URI_TEST = "mongodb://127.0.0.1:27017/meal-generator-test"
npm test
~~~

### Frontend

Run the frontend tests and production build from meal-generator/frontend:

~~~bash
npm test
npm run build
~~~

GitHub Actions runs the backend tests with a temporary MongoDB service, runs the frontend tests, and builds the frontend.

## Deployment

Deployment configuration and the required environment variables are documented in [DEPLOYMENT.md](DEPLOYMENT.md).

In the current setup:

- The React frontend is built and deployed to GitHub Pages.
- The Express API runs as a Vercel project rooted at meal-generator/backend.
- MongoDB Atlas stores application data.
- The GitHub Actions workflow CI checks pushes and pull requests. A successful push to main also deploys the GitHub Pages frontend when the repository variable VITE_API_BASE_URL is configured.
- The Replace production catalog data workflow is **manual**. It requires the repository secret PRODUCTION_MONGO_URI and an explicit confirmation. It replaces the shared catalogue and seed-owned prices while preserving user-created dishes and personal account data; it does not run automatically on merge.

GitHub Pages and a default Vercel hostname are different sites. Browser third-party-cookie restrictions may affect sign-in or admin sessions in some browsers; see the cookie note in [DEPLOYMENT.md](DEPLOYMENT.md).

## Contributing

1. Create a feature branch from main.
2. Make the change and run the relevant backend tests, frontend tests, and build.
3. Open a pull request into main.
4. Check the GitHub Actions results before merging.

Please keep credentials and production database connection strings out of commits and pull request descriptions.
