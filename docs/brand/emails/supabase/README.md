# VoltFlow Supabase Auth Email Templates

VoltFlow supports **two ways** to brand Supabase Auth emails (`Reset Password`, `Reauthentication`, `Password Changed`, `Email Changed`, etc.):

1. **Option 2 — Supabase Send Email Hook (`apps/api`, Recommended):** Route all Supabase Auth emails through `POST /api/v1/webhooks/supabase/send-email` on your Fastify API (`Northflank`). One codebase (`apps/api/src/services/emailTemplates.ts`) renders and delivers both app notifications and Supabase Auth emails automatically via Resend.
2. **Option 1 — Manual Static HTML Paste:** Static HTML files under `docs/brand/emails/supabase/` formatted to match `emailTemplates.ts`, ready to paste into the **Supabase Dashboard** under **Authentication → Emails → Templates**.

All templates load the production badge logo at `https://voltflow.isharaka.tech/brand/email/logo-badge.png` (`48 × 48`), include the live-text wordmark, one bulletproof CTA button (`>= 44 px` height), plain-text link fallback, expiry hint, ignore notice, and the VoltFlow footer (`https://voltflow.isharaka.tech/settings/notifications`).

---

## 0. Setup: Supabase Send Email Hook (`apps/api`, Recommended)

### Northflank (`apps/api`) Environment Variables
Ensure these environment variables are set in your Northflank `apps/api` service (as secrets where sensitive):

- `SUPABASE_URL=https://<your-project-ref>.supabase.co`
- `APP_BASE_URL=https://voltflow.isharaka.tech` *(must be `https://` in production so reset links target the live web app)*
- `RESEND_API_KEY=<your Resend API key>`
- `EMAIL_FROM=VoltFlow <no-reply@mail.isharaka.tech>` *(or your verified Resend sender address)*
- `SUPABASE_SEND_EMAIL_HOOK_SECRET=v1,whsec_<base64-secret>` *(generated in Step 2 below)*

### Configure the Hook in Supabase Dashboard
1. Redeploy `apps/api` on **Northflank** so `POST /api/v1/webhooks/supabase/send-email` is live.
2. Open your **Supabase Dashboard → Authentication → Hooks** (`Add hook` → **Send Email**).
3. Select **HTTPS** and enter your Northflank API webhook URL:
   ```text
   https://<your-northflank-api-host>/api/v1/webhooks/supabase/send-email
   ```
4. Click **Generate secret**, copy the `v1,whsec_...` secret string, and save it in **Northflank** as `SUPABASE_SEND_EMAIL_HOOK_SECRET`.
5. Click **Create hook** in Supabase.

> **Verify URL Configuration too:** Still ensure **Authentication → URL Configuration → Site URL** is `https://voltflow.isharaka.tech` and **Redirect URLs** includes `https://voltflow.isharaka.tech/**` and `https://voltflow.isharaka.tech/reset-password`.

---

## 1. Template Inventory, Subject Lines & Variables

| Template File | Supabase Dashboard Slot | Status in VoltFlow | Subject Heading | Go Template Variables |
|---|---|---|---|---|
| `reset-password.html` | **Reset Password** | **Active** (`ForgotPasswordPage` + `ResetPasswordPage` `verifyOtp`) | `VoltFlow: Reset your password` | `{{ .SiteURL }}`, `{{ .TokenHash }}` |
| `confirm-signup.html` | **Confirm Signup** | *Currently unused in this project* | `VoltFlow: Confirm your email address` | `{{ .ConfirmationURL }}` |
| `invite-user.html` | **Invite User** | *Currently unused in this project* | `VoltFlow: You have been invited` | `{{ .ConfirmationURL }}` |
| `magic-link.html` | **Magic Link** | *Currently unused in this project* | `VoltFlow: Your sign-in link` | `{{ .ConfirmationURL }}` |
| `change-email.html` | **Change Email Address** | *Currently unused in this project* | `VoltFlow: Confirm your new email address` | `{{ .ConfirmationURL }}` |
| `reauthentication.html` | **Reauthentication** | Available in Supabase Auth | `VoltFlow: Your verification code` | `{{ .Token }}`, `{{ .SiteURL }}` |
| `password-changed.html` | **Security Notifications → Password Changed** | Optional (enable in Supabase Dashboard if offered on your plan) | `VoltFlow: Your password was changed` | `{{ .Email }}`, `{{ .SiteURL }}` |
| `email-changed.html` | **Security Notifications → Email Address Changed** | Optional (enable in Supabase Dashboard if offered on your plan) | `VoltFlow: Your email address was changed` | `{{ .OldEmail }}`, `{{ .NewEmail }}`, `{{ .SiteURL }}` |

> **Why four templates are marked unused:** VoltFlow user registration is handled by the backend API claim-code endpoint (`POST /api/v1/auth/register`) rather than self-service Supabase signup confirmation, invites, magic links, or in-app email changes. Keep them styled on brand in case any of those flows are enabled later.

---

## 2. Supabase URL Configuration (Required)

Before testing or deploying **Reset Password**, verify in **Supabase Dashboard → Authentication → URL Configuration**:

1. **Site URL** must be set to the production web origin:
   `https://voltflow.isharaka.tech`
   (Because the Reset Password template constructs `{{ .SiteURL }}/reset-password?token_hash={{ .TokenHash }}&type=recovery`, leaving `Site URL` at `http://localhost:3000` or an old preview URL breaks production recovery links.)
2. **Redirect URLs** allowlist must include the production reset callback and root:
   - `https://voltflow.isharaka.tech/**`
   - `https://voltflow.isharaka.tech/reset-password`
   - (Optional for local testing only: `http://localhost:5173/reset-password`)

---

## 3. Where to Paste Each Template

1. Open your Supabase project → **Authentication → Emails → Templates**.
2. For each slot listed in Section 1:
   - Copy the **Subject Heading** into the **Subject heading** field.
   - Copy the entire contents of the corresponding `.html` file in `docs/brand/emails/supabase/` into the **Message body (HTML)** editor.
   - Click **Save**.
3. Under **Authentication → Emails → Security Notifications** (if enabled in your Supabase project), toggle on **Password Changed** and **Email Address Changed** and paste `password-changed.html` and `email-changed.html` with their subject lines.

---

## 4. Local Preview Mechanism

Render every template with realistic sample Go-template values into `docs/brand/emails/preview/supabase/`:

```bash
node docs/brand/emails/supabase/render-preview.mjs
```

Then open `docs/brand/emails/preview/supabase/index.html` in a browser to inspect Desktop (`600 px`), Mobile (`375 px`), and Dark-simulation viewports alongside subject length and HTML byte size.

---

## 5. End-to-End Reset Password Test Procedure

After pasting `reset-password.html` and confirming `Site URL = https://voltflow.isharaka.tech`:

1. **Request a reset for your own address:**
   - Open `https://voltflow.isharaka.tech/forgot-password`, enter an existing test/your own VoltFlow account email, and click **Send reset link**.
2. **Inspect the delivered email:**
   - Confirm the sender, subject (`VoltFlow: Reset your password`), logo badge (`logo-badge.png`), bulletproof CTA button, and fallback link are intact.
   - Confirm the target URL matches `https://voltflow.isharaka.tech/reset-password?token_hash=...&type=recovery`.
3. **Verify `/reset-password` works once:**
   - Open the link; the page calls `supabase.auth.verifyOtp({ token_hash, type: 'recovery' })` and displays **Set new password**.
   - Enter a valid new password (`>= 8` characters, `<= 72` UTF-8 bytes) and submit. Confirm you see **Password updated** and are redirected to `/`.
4. **Verify expired / reused link handling:**
   - Re-open the **same** reset link a second time (or open an expired link).
   - Confirm `/reset-password` displays the friendly error banner (**Reset link unavailable** — *"This password reset link is invalid, expired, or has already been used."* or *"This password reset link has expired. Please request a new reset link."*) with buttons to **Request a new reset link** and **Back to sign in**.
