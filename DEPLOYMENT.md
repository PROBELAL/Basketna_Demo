# Basketna deployment

This repository deploys the React/Vite frontend to GitHub Pages and serves the Express API
from Vercel. MongoDB Atlas remains the database.

## 1. Deploy the backend to Vercel

Create or open the Vercel project connected to this repository:

- **Root Directory:** `meal-generator/backend`
- **Framework Preset:** Express (or let Vercel detect Express)
- **Build Command:** leave the override disabled / empty
- **Output Directory:** leave the override disabled / empty
- **Install Command:** use Vercel's default `npm install`

Vercel detects the Express app from `server.js` and serves the exported app as a function.
The backend uses the `start` script for local execution; do not set `npm run dev` as a
production build command. Keep Vercel's system environment variables exposed (Settings →
Environment Variables → Automatically expose System Environment Variables); the runtime
uses Vercel's `VERCEL=1` variable to connect to MongoDB before serving API requests.

Add these Production Environment Variables in Vercel:

| Variable | Value |
| --- | --- |
| `MONGO_URI` | MongoDB Atlas connection string for the `meal-generator` database |
| `JWT_SECRET` | Random secret with at least 32 characters |
| `FRONTEND_ORIGINS` | `https://probelal.github.io` |
| `ADMIN_EMAIL` | Initial admin email (required to bootstrap an admin account) |
| `ADMIN_PASSWORD` | Initial admin password: 10+ characters and no more than 72 UTF-8 bytes |

The two admin variables are optional if the admin panel is not being used. Set them together
to create the first admin account. The application does not overwrite an existing admin.

Generate a JWT secret locally with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Make sure your MongoDB Atlas Network Access settings allow connections from the Vercel
deployment. Prefer a restricted, supported outbound-IP configuration where available; do
not leave the database publicly accessible longer than needed for a temporary test.

Run the idempotent seed command once against the production database when it is empty:

```bash
cd meal-generator/backend
npm install
npm run seed
```

Use the same `MONGO_URI` locally for this one-time command, and never commit the real URI
or any credentials. After adding/changing Vercel variables, redeploy the backend.

Verify the API at:

```text
https://YOUR-VERCEL-BACKEND-DOMAIN/api/health
```

The response should contain `"status":"ok"` and `"db":"connected"`.

## 2. Configure GitHub Pages

In the GitHub repository:

1. Open **Settings → Pages**.
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Open **Settings → Secrets and variables → Actions → Variables**.
4. Create a repository variable named `VITE_API_BASE_URL`.
5. Set its value to the HTTPS origin of the Vercel backend, for example
   `https://YOUR-VERCEL-BACKEND-DOMAIN` (no trailing slash and no `/api` suffix).

This variable is public configuration embedded in the frontend build; it must contain only
the API's public base URL, never a secret.

The Pages workflow validates that the variable exists on production deployments. Pull
requests still run tests and the frontend build, but do not deploy the site.

## 3. Deploy

Merge the deployment PR into `main`. The workflow then:

1. Runs backend tests with a temporary MongoDB service.
2. Builds the frontend using `VITE_API_BASE_URL`.
3. Uploads the `dist` folder as a Pages artifact.
4. Deploys the artifact to GitHub Pages.

The site URL for this repository is:

`https://probelal.github.io/Basketna_Demo/`

Subsequent pushes to `main` automatically repeat the checks and deployment. A manual run
is also available from **Actions → CI → Run workflow**, targeting `main`.

## 4. Local development

For local development, leave `VITE_API_BASE_URL` unset. The frontend helper sends requests
to relative `/api/...` paths and Vite's existing proxy forwards them to
`http://localhost:5000`. Set `FRONTEND_ORIGINS` to include `http://localhost:5173`.

## 5. Admin cookie and browser limitation

The frontend uses credentialed API requests so the backend's HttpOnly admin session cookie
can be sent. In production the cookie is marked `SameSite=None; Secure`, and the backend
allows the exact GitHub Pages origin through credentialed CORS.

GitHub Pages and a default `vercel.app` hostname are different sites. Browser third-party
cookie restrictions can still block the admin session cookie even when CORS and
`credentials: include` are configured correctly. If admin login is blocked in a browser,
the reliable long-term fix is to serve the frontend and API on the same site (for example,
using a custom domain and same-site subdomains), rather than weakening the HttpOnly session
security.
