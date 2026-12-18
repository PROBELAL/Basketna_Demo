# F-11: User login and personal data isolation

## Scope and setup

This extends the existing User model, bcrypt login and JWT cookie session. It does not add a second authentication system or a registration endpoint. Use the existing backend/frontend npm scripts and environment setup. No new dependencies or changes to the deployed API URL/CORS configuration are required.

Both `user` and `admin` accounts can use `POST /api/auth/login`. Email is normalized, passwords are compared to bcrypt hashes, and invalid credentials use the same generic error. The safe response contains only `_id`, `name`, `email` and `role`. `GET /api/auth/me` restores the session and `POST /api/auth/logout` clears the cookie.

Existing 12-hour HS256 JWTs, HttpOnly cookies, production Secure/SameSite=None cross-origin compatibility, development SameSite=Strict, allowed frontend origins, and per-email/IP failed-login throttling are preserved. No JWT or password is stored in browser storage. The throttle is still per-process memory and resets on restart; logout clears the cookie without a server-side token revocation list.

## Roles and middleware

`Users` remains the only account collection. The role enum is exactly `admin` / `user`, with `user` the default. `ensureAdmin()` explicitly sets the admin role and preserves existing admin credentials.

All middleware stays in `backend/server.js`:
- `currentUser()` verifies the existing cookie and reloads the account from MongoDB.
- `requireAuth` attaches that database user to `req.user` or returns 401.
- `requireRole(role)` returns 403 for the wrong role.
- `adminOnly` composes authentication and the admin role check.
- `optionalAuth` enables public catalog/day-plan reads with this account's custom meals only.
- `startSession(res, user)` creates the existing cookie and returns the public user fields, ready for reuse by F-12.

Roles and owners supplied in request bodies or query strings are never used for authorization. Private responses and session discovery use Cache-Control: no-store.

## Private records

The existing Meal, SavedPlan, WeeklyPlan, HealthCalculation and ShoppingList schemas have an indexed `userId` ObjectId reference. Fields are optional at the schema level to retain legacy records; authenticated API creates always assign `req.user._id`.

| Resource | Protected endpoints |
|---|---|
| Daily saved plans | GET/POST /api/plans; DELETE /api/plans/:id |
| Saved weeks | GET/POST /api/weekly-plans; GET/DELETE /api/weekly-plans/:id |
| BMI history | GET/POST /api/calculations |
| Personal shopping lists | GET/POST /api/shopping-lists; PATCH/DELETE /api/shopping-lists/:listId/items/:itemId |
| Custom meals | POST /api/meals; DELETE /api/meals/:id |

List queries include the session owner. Reads/updates/deletes by ID include both the owner and record ID and return 404 for foreign or missing records. Saved daily plans may reference shared catalog meals or the current user's own custom meals only.

GET /api/meals stays public: visitors see keyed shared catalog meals; authenticated accounts additionally see their own unkeyed custom meals. POST /api/generate-plan uses the same visibility filter so it cannot disclose someone else's meals through generation. Public custom-meal creation ignores supplied keys and assigns the owner on the server.

Shared reference data (keyed seeded/admin catalog meals, Staples, Shops, Prices, NutritionTargets and Settings) remains global. Metadata, price history, weekly analysis/optimization, stateless nutrition targets and POST /api/shopping-lists/week remain accessible without owning a saved record. Only admin endpoints can edit/delete shared meals. Admin-created catalog meals always receive a key, even without ingredients; admin routes do not expose or modify another account's custom meals.

## Frontend

The shared Login form uses apiFetch, English/Arabic text, loading/error states and the existing styling. Dashboard restores the cookie session before showing account screens, displays the user's name and logout action, and shows Admin navigation only for admins. Meals Catalog allows signed-in users to add/delete their own meals; catalog management remains in Admin.

Dashboard remounts its account-specific content whenever the user ID changes or logout succeeds. That clears generated plans, forms, BMI results, loaded private lists, errors and shopping tick state from memory. Nutrition preferences use `nutrition:<userId>` and shopping ticks use `week-ticks:<userId>`. Guest preferences stay in memory. Language remains a general browser preference. Old unscoped nutrition/checklist values are not imported into any account.

## Legacy data

No old records are deleted or assigned automatically. Private records without userId, including unkeyed legacy custom meals, stay stored but are not visible to new accounts. A separate, explicitly reviewed migration would need to identify each record's verified owner. Any verified old admin-created meal lacking a catalog key also needs a reviewed catalog-key migration; it is not silently declared public.

This changes the old visitor write/shared-personal-list behavior intentionally. Existing feature tests now authenticate for protected actions while preserving their validation, totals, price-history and business-logic assertions. Anonymous access is tested separately to require 401.

## F-12 handoff

Farah's Sign Up task is issue #57. It must use the existing User model, normalize email, enforce registration validation/uniqueness, hash passwords with bcryptjs, and force role=user regardless of submitted role/userId. Return publicUser(newUser) only; never serialize passwordHash. If registration should sign the user in automatically, reuse startSession(res, newUser) inside server.js, then update Dashboard through the same user state. No separate collection, JWT format, cookie name or auth helper layer is needed.

Regular accounts must already exist until F-12 is merged; no registration, reset, verification, OAuth or 2FA UI is introduced here.

The original supplied issue #54 was deleted. The current matching F-11 issue is #56, assigned to Jana.

## Validation

Run `npm test` in backend and `npm ci --no-audit --no-fund && npm run build` in frontend. Database tests use disposable MONGO_URI_TEST and the existing CI MongoDB service. Never use the production database because the test helper drops it.

New tests exercise two real user sessions, regular/admin login separation, generic errors, invalid/expired sessions, server-assigned owners, ID-based cross-account attacks, private meal leakage through day generation, legacy visibility, and per-account browser preferences. F-06 cookie/JWT/throttle/admin tests remain in the suite.
