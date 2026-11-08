# VoltFlow Supabase Database Architecture

This directory contains the schema migrations, development seed data, automated test scripts, and operational guides for the VoltFlow smart energy meter cloud backend on Supabase.

---

## 1. Directory Structure

```text
supabase/
├── migrations/
│   ├── 20261107000000_init_schema.sql         # Base schema: tables, initial RLS, functions & triggers
│   └── 20261108000000_security_hardening.sql   # Hardening: de-recursion via private schema, table revokes, RPC guards, electrical check constraints
├── tests/
│   └── rls_tests.sql                          # Comprehensive automated RLS & RPC verification test transaction
├── seed.sql                                   # DEV-only fake bench device record
└── README.md                                  # Operational & deployment documentation
```

---

## 2. Table Specifications & Security Matrix

| Table | Purpose | Client Role Access (`anon`) | Client Role Access (`authenticated`) | Service Role Access (`service_role`) |
|---|---|:---:|:---:|:---:|
| `public.profiles` | User profile metadata | **REVOKED (No access)** | SELECT own profile (`id = auth.uid()`); UPDATE `full_name` only (`is_admin` protected) | Full access |
| `public.devices` | Registered smart meters (12-hex MAC ID) | **REVOKED (No access)** | SELECT only for approved members/owner via `private.is_approved_member(id)`. Writes REVOKED. | Full access |
| `public.device_secrets` | Claim code hashes (`claim_code_hash`) | **REVOKED (No access)** | **REVOKED (Zero access)** | Read/Write (Backend verifies claims) |
| `public.device_members` | Device memberships & pending requests | **REVOKED (No access)** | SELECT own membership OR all rows for owned devices. Writes REVOKED. | Full access |
| `public.readings_raw` | Telemetry buffer (downsampled 5s) | **REVOKED (No access)** | SELECT only for approved members. Writes REVOKED. | Ingests from Fastify MQTT worker |
| `public.readings_1m` | 1-minute rollup history for analytics | **REVOKED (No access)** | SELECT only for approved members. Writes REVOKED. | Writes rollups via cron worker |
| `public.relay_commands` | Actuation audit trail | **REVOKED (No access)** | SELECT only for approved members. Writes REVOKED. | Full access |

### Non-Recursive RLS Architecture
To prevent circular subquery evaluation between `devices` and `device_members`, RLS policies evaluate access using `private.is_approved_member(p_device)` and `private.is_device_owner(p_device)` in a dedicated `private` schema. These helper functions execute as `SECURITY DEFINER`, breaking recursion while enforcing strict row ownership.

---

## 3. Telemetry Volume & Ingestion Strategy

- **Database Ingestion (5-Second Downsampling)**: The Fastify backend service downsamples incoming 1 Hz MQTT telemetry and inserts **ONE row per device every 5 seconds** into `readings_raw`.
- **Live Dashboard Streaming (1 Hz WebSocket)**: The full **1 Hz stream** is delivered directly to browser and mobile clients over the dedicated **Fastify WebSocket gateway** ([`contract/ws.md`](../contract/ws.md)), **NOT through Supabase Realtime**.
- **Rationale**: 
  - Standard 1 Hz database writes create **86,400 rows/day per device**, quickly exhausting free-tier PostgreSQL disk space, IOPS limits, and Supabase Realtime quota limits.
  - Downsampling to 5-second intervals reduces database volume by 80% to **17,280 rows/day per device**, while the Fastify WebSocket preserves smooth, sub-second live gauge updates and oscilloscope animations for active viewers.

---

## 4. Supabase Auth Dashboard Configuration

### A. Disable Public Signups
VoltFlow user registrations must be paired with physical meter claims. Public signups must be disabled:
1. In the Supabase Dashboard, go to **Authentication** $\rightarrow$ **Providers** $\rightarrow$ **Email**.
2. Uncheck **"Allow new users to sign up"** (or toggle off **"Enable Email Signup"** in Authentication Settings).
3. All new users register through the backend endpoint `POST /api/v1/auth/register`, which validates the physical claim code hash before provisioning the account via `supabase.auth.admin.createUser()`.

### B. Email Confirmation Policy
- Under **Authentication** $\rightarrow$ **Providers** $\rightarrow$ **Email**, choose whether **"Confirm email"** is required:
  - In development/staging, disable "Confirm email" for immediate login upon registration.
  - In production, enable "Confirm email" to verify user authenticity before granting session tokens.

### C. Creating the First Administrator
Since users cannot self-escalate `is_admin`, configure the initial CEB Grid Administrator via a one-time SQL command:
1. Open the Supabase **SQL Editor**.
2. Run the following query replacing the email address with your administrator account:

```sql
UPDATE public.profiles
SET is_admin = true
WHERE id = (SELECT id FROM auth.users WHERE email = 'admin@smartmeter.ceb.lk');
```

---

## 5. API Key Distribution & Hygiene

| Key Type | Target Application | Environment Variable | Permissions & Purpose |
|---|---|---|---|
| **`anon` Key** (Public) | Web Dashboard (`apps/web`), Mobile App (`apps/mobile`) | `VITE_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Subject to RLS and schema revokes. Can only read authorized device metadata and historical charts. Cannot read secrets, mutate telemetry, or invoke admin RPCs. |
| **`service_role` Key** (Secret) | Fastify Backend Service (`apps/api`) ONLY | `SUPABASE_SERVICE_ROLE_KEY` | Bypasses RLS. Ingests telemetry, executes `join_device()`, `approve_member()`, `reject_member()`, `remove_member()`, and verifies device claim codes. **NEVER expose in web or mobile client bundles.** |

---

## 6. Retention & Rollup Scheduler (`pg_cron`)

VoltFlow retains raw readings for 72 hours before purging, rolling them into permanent 1-minute aggregates in `readings_1m`.

1. In Supabase Dashboard, navigate to **Database** $\rightarrow$ **Extensions**.
2. Search for `pg_cron` and toggle it **ON**.
3. In the **SQL Editor**, schedule the automated rollup worker:

```sql
SELECT cron.schedule(
  'voltflow-rollup-and-purge',
  '* * * * *',
  'SELECT public.rollup_and_purge_readings();'
);
```

To verify the active cron job:
```sql
SELECT * FROM cron.job;
```

---

## 7. Migration & Testing Procedure (Supabase Dashboard SQL Editor)

Follow this exact step-by-step procedure to deploy the database schema and verify all security constraints:

### Step 1: Apply Base Migration
1. Open the Supabase Dashboard and go to **SQL Editor**.
2. Click **New Query**, paste the full contents of `supabase/migrations/20261107000000_init_schema.sql`, and click **Run**.
3. Verify output: Success (tables, base functions, and triggers created).

### Step 2: Apply Security Hardening Migration
1. In the **SQL Editor**, open a **New Query**.
2. Paste the full contents of `supabase/migrations/20261108000000_security_hardening.sql` and click **Run**.
3. Verify output: Success (RLS recursion fixed via `private` schema, table write revokes applied, check constraints added).

### Step 3: Run the Verification Test Suite
1. In the **SQL Editor**, open a **New Query**.
2. Paste the full contents of `supabase/tests/rls_tests.sql` and click **Run**.
3. Inspect the **Results tab** (the test queries `test_results` as a table before issuing `ROLLBACK`):
   - You will see a 20-row result table (`test_no`, `name`, `passed`, `detail`) detailing every RLS regression check, applicant isolation, table privilege revoke, RPC guard, `join_device` path, cap enforcement, moderation action, rollup worker execution, and `get_history` range bounds.
   - You will also see a one-row summary table showing `total` (20), `passed` (20), and `failed` (0).
   - In the **Messages tab**, `RAISE NOTICE` outputs will display each test status line.
4. The test suite issues `ROLLBACK` as its final statement, leaving test users and mock devices completely wiped from your project.

### Step 4 (Dev Only): Apply Seed Data
If working in a development project, paste and run `supabase/seed.sql` to populate an initial test outlet (`000000000001`).
