# Deploying VoltFlow Web Dashboard to Vercel (`docs/DEPLOY_VERCEL.md`)

This guide provides step-by-step instructions for deploying the **VoltFlow React + Vite web dashboard** (`apps/web`) to [Vercel](https://vercel.com).

---

## 1. Monorepo Architecture on Vercel

Because VoltFlow is structured as an npm monorepo with workspace packages (`packages/shared`), the build process requires access to parent directories. Vercel supports this natively via the **"Include source files outside the Root Directory"** configuration.

---

## 2. Step-by-Step Vercel Dashboard Configuration

1. **Import Project**:
   - In the [Vercel Dashboard](https://vercel.com/dashboard), click **Add New...** > **Project**.
   - Select your private GitHub repository (`voltflow`).

2. **Project Settings**:
   - **Project Name**: `voltflow` (or your chosen project slug).
   - **Framework Preset**: `Vite`.
   - **Root Directory**: Click **Edit** and select **`apps/web`**.
   - **Include source files outside of the Root Directory**: Ensure this checkbox is **ENABLED** (checked).

3. **Build & Development Settings**:
   Toggle the **Override** switch for both Install and Build commands:
   - **Install Command**:
     ```bash
     cd ../.. && npm install
     ```
   - **Build Command**:
     ```bash
     cd ../.. && npm --workspace=@smartmeter/web run build
     ```
   - **Output Directory**:
     ```text
     dist
     ```

---

## 3. Environment Variables Table

Configure the following environment variables in Vercel (**Project Settings** > **Environment Variables**).

| Variable Name | Environment | Example Value (Non-Secret) | Purpose |
|---|---|---|---|
| `VITE_SUPABASE_URL` | Production, Preview | `https://your-project.supabase.co` | Supabase project REST & Auth endpoint |
| `VITE_SUPABASE_ANON_KEY` | Production, Preview | `eyJhbGciOiJIUzI1NiIsInR5cCI...` | Public Supabase anonymous key (safe in browser) |
| `VITE_API_URL` | Production, Preview | `https://voltflow-api.code.run` | Fastify backend API URL (must begin with `https://`) |
| `VITE_WS_URL` | Production, Preview | `wss://voltflow-api.code.run/api/v1/ws` | Live WebSocket gateway URL (must begin with `wss://`) |
| `VITE_USE_MOCK` | Production, Preview | `false` | Disables mock mode (must be `false` in production) |
| `VITE_GIT_COMMIT` | Production, Preview *(optional)* | *(auto-filled by Vercel)* | Optional commit override; when unset, `vite.config.ts` reads Vercel's built-in `VERCEL_GIT_COMMIT_SHA` (`System Environment Variables`) for the app footer (`unknown` otherwise) |

> [!CAUTION]
> **Production Safety Guards**  
> The build process automatically validates all variables during `npm run build`:
> - The build will **FAIL** if `VITE_USE_MOCK` is `'true'`.
> - The build will **FAIL** if `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_API_URL`, or `VITE_WS_URL` are missing.
> - The build will **FAIL** if `VITE_API_URL` does not start with `https://` or `VITE_WS_URL` does not start with `wss://` (localhost exceptions only apply outside production mode).
> - Never add `SUPABASE_SERVICE_ROLE_KEY` to Vercel. The service key belongs exclusively to `apps/api`.

---

## 4. Preview vs. Production Behaviour & CORS

### Production Deployments
- Pushes to `main` deploy to your primary canonical domain (e.g. `https://voltflow.vercel.app` or a custom domain).
- Configure your Fastify API (`apps/api`) environment variable `CORS_ORIGINS` to include this production URL:
  ```env
  CORS_ORIGINS=https://voltflow.vercel.app
  ```

### Preview Deployments (Pull Requests / Branches)
- Vercel generates unique preview subdomains for each pull request (e.g. `https://voltflow-git-feature-org.vercel.app`).
- Because Fastify in production mode restricts CORS origins strictly (no `*`), preview URLs will be rejected by the API unless authorized.
- To support preview environments, set `CORS_ORIGINS` on the API to a comma-separated list or wildcard pattern:
  ```env
  CORS_ORIGINS=https://voltflow.vercel.app,https://voltflow-*.vercel.app
  ```
- Alternatively, assign a dedicated staging domain (e.g. `https://staging.voltflow.lk`) to a staging branch in Vercel.

---

## 5. Content Security Policy (CSP) & Custom Domains

The web dashboard is protected by strict HTTP headers configured in [apps/web/vercel.json](file:///d:/Projects/Creative%20Design/apps/web/vercel.json):
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- `X-Frame-Options: DENY`
- `Content-Security-Policy`:
  ```http
  default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.code.run wss://*.code.run; frame-ancestors 'none'; base-uri 'self'; form-action 'self'
  ```

### How to Add a Custom API Domain
By default, `connect-src` authorizes `https://*.code.run` (Northflank) and `https://*.supabase.co` / `wss://*.supabase.co`. If you map your backend API to a custom domain (such as `api.smartmeter.ceb.lk`), you must update `connect-src` in `apps/web/vercel.json`:

```json
"key": "Content-Security-Policy",
"value": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.code.run wss://*.code.run https://api.smartmeter.ceb.lk wss://api.smartmeter.ceb.lk; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
```

### Self-Hosted Typography
Google Fonts CDN requests are intentionally blocked by `font-src 'self' data:`. Typography is self-hosted:
- Inter (`/fonts/inter-latin.woff2`)
- JetBrains Mono (`/fonts/jetbrains-mono-latin.woff2`)
These files are served directly from the deployment origin (`'self'`).

---

## 6. Supabase Authentication Configuration

In the [Supabase Dashboard](https://supabase.com/dashboard):

1. **URL Configuration**:
   - Navigate to **Authentication** > **URL Configuration**.
   - **Site URL**: Set to your production Vercel domain (`https://voltflow.vercel.app`).
   - **Redirect URLs**: Add both production and development patterns:
     ```text
     https://voltflow.vercel.app/**
     https://voltflow-*.vercel.app/**
     http://localhost:5173/**
     ```

2. **Disable Public Signups**:
   - Navigate to **Authentication** > **Providers** > **Email**.
   - Ensure **Allow new users to sign up** is **DISABLED**.
   - *Reason*: In VoltFlow, all user registrations must be validated against a physical hardware device claim code via the Fastify API (`POST /api/v1/auth/register`).

---

## 7. Post-Deploy Verification Checklist

After deploying to Vercel, verify these operations in production:

- [ ] **Clean Console**: Open Chrome DevTools (`F12` > **Console**). Confirm zero CSP violation warnings or blocked asset errors.
- [ ] **Typography**: Inspect text rendering to confirm Inter and JetBrains Mono load from `/fonts/*.woff2` (network status 200).
- [ ] **Authentication**: Sign in using an existing approved user account (`user` or `owner`).
- [ ] **Live Telemetry Stream**: Verify the Dashboard displays the green `Live 1Hz` pulse and updates instantaneously as the physical meter publishes.
- [ ] **Relay Actuation**: Trigger a relay switch command (`ON` / `OFF`) from the Relay Control Card. Confirm the safety modal displays, dispatches the command, and receives a confirmed response with round-trip latency.
- [ ] **Route Code Splitting**: Navigate to **Devices**, **History**, **Energy**, **Alerts**, and **Reports**. Verify secondary chunks load smoothly and direct deep links (`/devices`, `/alerts`) resolve to `index.html` without 404 errors.
