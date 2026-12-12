# Part 3: Saved Daily Plans (F-05) and Saved Weeks / Admin (F-06)

The existing daily-plan endpoints, server-calculated totals and translated UI remain intact. Apply changes by merging, not by overwriting shared files with old ZIP snapshots.

## Setup

Use Node 20+ and MongoDB. In `backend/`, run `npm ci`. Configure a private `.env` (never commit it):

| Variable | Purpose |
|---|---|
| `MONGO_URI` | Application MongoDB connection |
| `JWT_SECRET` | Stable random signing secret, at least 32 characters in production |
| `ADMIN_EMAIL` | Valid email for the first admin |
| `ADMIN_PASSWORD` | First admin password: 10+ characters, at most 72 UTF-8 bytes |
| `NODE_ENV` | Set to `production` on an HTTPS deployment |

`npm start` creates the first admin after connecting to MongoDB. Existing admin credentials are never overwritten on restart. Passwords are hashed with bcryptjs (cost 12), and the hash is excluded from ordinary queries. To change credentials later, use an authorized database maintenance procedure; changing bootstrap environment variables alone does not rotate an existing password.

Production refuses a missing/short JWT secret. Development can generate an ephemeral secret; those sessions end on restart. Use a stable configured secret for reproducible sessions. Bootstrap/setup errors are logged generically without credentials.

## Saved weekly plans (FR-03.3)

- `GET /api/weekly-plans`: shared saved weeks, newest first, with today's shop costs.
- `POST /api/weekly-plans`: `{ title, people, plan }`, where `plan` maps slots such as `d0_breakfast` to planner meal keys. Saturday is day 0. Up to 21 slots; a nonempty partial week is allowed by the supplied design.
- `GET /api/weekly-plans/:id`: resolves one saved week using current meals/prices (explicit reopen endpoint).
- `DELETE /api/weekly-plans/:id`: deletes the week.

Title is optional (defaults to the current Cairo date), at most 120 characters. Household size is an integer 1-20; omission/empty selection uses the existing default. Invalid slots, unknown meals and wrong meal types are rejected on save. Unknown/deleted meal keys become empty slots when reopened. Keys, not snapshots or personal body profiles, are stored in `WeeklyPlans` (`title`, `people`, `plan`, `createdAt`). Daily snapshots remain in `SavedPlans` and are not mixed with weeks.

Plan a week in Plan Generator, then use Save this week under Saved Plans. Open returns the saved week to the weekly planner and recalculates analysis.

## Admin authentication (FR-03.4-03.5, NFR-04)

- `POST /api/auth/login`: `{ email, password }`; returns only the public user and sets an HTTP-only `session` cookie.
- `GET /api/auth/me`: `{ user }` or `{ user: null }`.
- `POST /api/auth/logout`: clears the cookie with the same path/security settings.

JWTs use HS256 and expire after 12 hours. Cookie lifetime is 12 hours, `Path=/api`, `SameSite=Strict`, `HttpOnly`, and `Secure` in production. Tokens stay out of JavaScript storage and JSON responses. Invalid, expired and deleted-user sessions cannot authorize admin operations; non-admin users get 403.

Ten failed passwords for one normalized email/IP in a rolling 15-minute window produce a 15-minute lock starting at the tenth failure. The first ten failures return 401; further attempts during the lock return 429 with Retry-After. A successful login clears previous failures. Parallel failures share the same counter. Unknown emails use the same generic error and bcrypt comparison. The in-memory throttle resets on restart and is independent per server process; multi-instance deployments need a shared throttle store. Client IP is Express's socket address by default; configure trusted proxies only for a verified deployment topology.

Logout removes the browser cookie. There is no token revocation list: a separately copied token remains valid until expiration unless its account is deleted. Use HTTPS in production.

## Admin management (FR-03.6-03.9)

All `/api/admin/*` write endpoints require an authenticated admin:

| Method | Path | Behavior |
|---|---|---|
| POST | `/api/admin/meals` | Add a dish |
| POST | `/api/admin/meals/:id` | Edit a dish |
| DELETE | `/api/admin/meals/:id` | Delete a dish (protected Admin UI path) |
| POST | `/api/admin/products` | Add a product with per-shop unit prices |
| POST | `/api/admin/products/:key` | Edit name/group/prices; unit is immutable |
| DELETE | `/api/admin/products/:key` | Delete unused product; 409 naming dependent dishes otherwise |

Dishes accept `name`, `nameAr`, `type`, `price`, `calories`, `allergens`, `ingredients: [{ staple, qty }]`. Ingredients must reference known products with positive quantities; duplicates are rejected. Dishes with ingredients join the weekly planner and their daily price follows shop prices.

Products accept `name` (stored as `nameEn`), `nameAr`, `unit` (`kg`, `liter`, `piece`), `foodGroup`, and `prices: { shopKey: unitPriceOrNull }`. Valid comparison shops only; prices range from 0.01 to 100000. New records use generated keys and a 14-day freshness default, matching the supplied upgrade. Blank price fields retract earlier observations at that shop. Repricing appends a dated Price record; it never overwrites observations. Retraction records preserve cancelled observations; removed products' historic Price rows remain for audit. Existing public price-history endpoints continue to exclude retracted rows.

Compatibility: the SRS explicitly retains visitor `POST /api/meals` and `DELETE /api/meals/:id` (FR-01 and Known limitations). They remain public. The Admin UI uses the protected deletion endpoint; this feature does not turn the legacy public catalog into an admin-only catalog. All logic stays in `server.js`, models in `schemas.js`, and each React component retains its own fetch calls.

Collections added: `Users` (`email`, `name`, `passwordHash`, `role`, `createdAt`) and `WeeklyPlans`. No real secrets are included. Price/product writes span multiple documents on standalone MongoDB, without a transaction; deployments requiring atomic cross-document changes should use replica-set transactions.

## Verification

Run `npm test` in `backend/` and `npm ci && npm run build` in `frontend/`. Existing tests are preserved. New `backend/tests/f06.test.js` covers weekly CRUD/reopening/current prices/deleted meals, credential validation, bootstrap hashing, login/logout cookies, token expiry, authorization, throttling, dish/product CRUD, input validation, dependency conflicts and price history.

Database tests require a disposable `MONGO_URI_TEST`. The existing CI starts MongoDB 7 and runs the full suite and React build. Never use a production database: the existing test helper drops the test database. Without that variable, DB tests are explicitly skipped. Test passwords are synthetic; test JWT secrets are generated at runtime. No tokens are printed.
