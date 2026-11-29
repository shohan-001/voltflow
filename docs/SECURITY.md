# VoltFlow security review

Status: pre-merge source review of the isolated ui/polish checkout based on 45733cd. Production sign-in succeeded and the browser console showed no outlet-fetch or WebSocket connection failures during that check. Deployed database grants, broker ACLs, API settings and full route reachability remain unverified. This document is an initial review, not a security sign-off.

## Threat model and exposure

Assets include user sessions, membership and owner permissions, meter telemetry and switch commands, MQTT credentials, claim codes, and elevated database credentials. Entry points are browser authentication and API traffic, device registration, WebSocket upgrades, Supabase RPCs, broker topics and spreadsheet downloads. Consider unauthenticated visitors, authenticated non-members, compromised member accounts, and loss of a meter or backend credential.

| Exposure | Treatment |
|---|---|
| Frontend assets, public endpoint URLs and Supabase publishable client key | Designed for browser delivery. Access assurance comes from backend authorization and RLS. |
| Account profile, membership, telemetry and command history | Restrict to authorized accounts and devices. Verify with isolated users and fixture devices. |
| Access and refresh tokens, claim codes, backend service keys, MQTT and email credentials | Keep private. Avoid screenshots, logs, source, builds and public reports. |

## Findings

| Finding | Severity | Status |
|---|---|---|
| npm workspace scan returned 57 entries, including 3 critical and 23 high | Critical advisory count | Open. Critical entries are vitest, tinypool through test tooling and tar through the Expo tree. Production request-handler reachability is unverified. npm proposes major upgrades for these. |
| Notification settings intentionally grant authenticated users own-row INSERT and UPDATE | Policy decision | Needs owner decision. The stated profile-only rule would change the current product behavior. |
| Secret-pattern scan returned 34 candidate lines in tracked non-firmware text files | Unclassified | Open. Candidate paths below require triage. This scan does not establish that a live credential was committed. History, binary assets, CI and provider settings require separate checks. |
| Preview outlet API preflight was rejected in the prior preview review | Release readiness | Open. Verify the exact preview origin with HTTP and WebSocket. Preserve the origin allowlist. |
| Deployed RLS, RPC grants, MQTT ACLs and captured runtime log redaction | Verification gap | Open. Source inspection alone cannot verify deployed state. |

## Controls reviewed

- API attachment points are in apps/api/src/app.ts. They include Helmet, a 10 KiB default body limit, proxy hop configuration, a WebSocket payload cap, a shared origin list and a centralized error handler. Production wildcard and empty CORS configuration are rejected in apps/api/src/config/env.ts. Register, device and WebSocket limits require per-path verification.
- Structured redaction paths for authorization, passwords, claim codes, and tokens are in apps/api/src/utils/logger.ts. Existing logger coverage is in apps/api/tests/logger.test.ts. The API regression captures actual Fastify logs for a registration with an incorrect claim code, an unauthorized switch request, and an unknown route. The test checks that fixture passwords, claim codes, authorization values, cookies, and query values stay out of logs. Direct Supabase Auth log verification remains pending. Verify failed login at the Supabase Auth boundary because browser login is not processed by the VoltFlow API.
- Browser configuration is in apps/web/src/lib/config.ts. The inspected web source had no dangerouslySetInnerHTML or service_role match. Browser storage use includes UI state and Supabase session handling. apps/web/vercel.json contains the CSP and requires a deployed header and asset compatibility review. History CSV uses sanitizeCsvCell in apps/web/src/lib/historyService.ts with unit tests. Other export paths and all user-rendering paths still require review.
- Migrations inspected include the initial schema, RLS hardening, service-only rollup, alert events and email notifications. The last one intentionally permits a signed-in user to write their own notification preferences. Review effective grants on the deployed schema, including role inheritance, PUBLIC function grants, and intentional client RPC entry points.
- The intended MQTT authorization is described in contract/mqtt.md. A stolen meter credential is scoped to its assigned meter under the documented ACL, potentially affecting its telemetry and status and exposing its command traffic. A stolen backend credential has wider impact across the allowed fleet telemetry subscriptions and command publishes. Live EMQX ACL order, cross-device denials and credential lifecycle still need verification. Rotate the affected broker credential and validate scope before resuming operation.

## Read-only database inventory

Run these catalog queries through the SQL editor for a privileged administrator review. Compare the results with the migrations. They do not invoke application RPCs or modify rows.

```sql
select n.nspname as schema_name, c.relname as table_name, c.relrowsecurity
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public', 'private') and c.relkind in ('r', 'p')
order by 1, 2;

select schemaname, tablename, policyname, roles, cmd
from pg_policies where schemaname in ('public', 'private')
order by 1, 2, 3;

select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) as arguments,
       p.proconfig as function_settings,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public', 'private') and p.prosecdef
order by 1, 2, 3;
```

## Rotation and pre-demo checks

1. Rotate the shared testing account password through the account owner's recovery flow and invalidate existing sessions using the provider controls.
2. When a backend credential is suspected exposed, contain the affected integration, issue its replacement in the provider, update the server-side deployment secret, verify service health, then revoke the old credential. Revoke immediately if there is evidence of active misuse.
3. Rotate compromised device credentials per meter in EMQX and during device reprovisioning. Verify each device reconnects with its intended ACL. Use the established claim-code rotation flow for affected devices and replace the printed label.
4. Before merge or demo, compare preview and production browser/network behavior, verify no deployed secrets in web assets, review dependency reachability, confirm effective database and broker permissions with isolated fixtures, and verify switch state updates only from meter confirmation.

## Dependency advisory inventory

npm audit --workspaces --include-workspace-root exited 1. Reachability remains under review.

| Package | Severity | Dependency | Reviewed reachability |
|---|---|---|---|
| @expo/bunyan | moderate | Transitive | Unverified |
| @expo/cli | high | Transitive | Unverified |
| @expo/config | moderate | Transitive | Unverified |
| @expo/config-plugins | moderate | Transitive | Unverified |
| @expo/metro-config | moderate | Transitive | Unverified |
| @expo/plist | moderate | Transitive | Unverified |
| @expo/prebuild-config | moderate | Transitive | Unverified |
| @expo/rudder-sdk-node | moderate | Transitive | Unverified |
| @react-native-community/cli | low | Transitive | Unverified |
| @react-native-community/cli-doctor | low | Transitive | Unverified |
| @react-native-community/cli-hermes | low | Transitive | Unverified |
| @react-native-community/cli-platform-android | low | Transitive | Unverified |
| @react-native-community/cli-platform-apple | low | Transitive | Unverified |
| @react-native-community/cli-platform-ios | low | Transitive | Unverified |
| @react-navigation/bottom-tabs | high | Transitive | Unverified |
| @react-navigation/core | high | Transitive | Unverified |
| @react-navigation/elements | high | Transitive | Unverified |
| @react-navigation/native | high | Transitive | Unverified |
| @react-navigation/native-stack | high | Transitive | Unverified |
| @remix-run/node | high | Transitive | Unverified |
| @remix-run/server-runtime | high | Transitive | Unverified |
| @vitest/mocker | moderate | Transitive | Unverified |
| @xmldom/xmldom | high | Transitive | Unverified |
| babel-plugin-react-compiler | high | Transitive | Unverified |
| babel-preset-expo | high | Transitive | Unverified |
| cacache | high | Transitive | Unverified |
| decode-uri-component | high | Transitive | Unverified |
| esbuild | moderate | Direct | Development, test or build tooling |
| expo | high | Direct | Unverified |
| expo-asset | moderate | Transitive | Unverified |
| expo-constants | moderate | Direct | Unverified |
| expo-linking | moderate | Direct | Unverified |
| expo-notifications | moderate | Direct | Unverified |
| expo-router | high | Direct | Unverified |
| expo-splash-screen | moderate | Transitive | Unverified |
| fast-xml-parser | low | Transitive | Unverified |
| glob | moderate | Transitive | Unverified |
| image-size | high | Transitive | Unverified |
| joi | high | Transitive | Unverified |
| minimatch | moderate | Transitive | Unverified |
| node-forge | moderate | Transitive | Unverified |
| postcss | high | Transitive | Unverified |
| query-string | high | Transitive | Unverified |
| react-native | low | Direct | Unverified |
| react-router | moderate | Transitive | Unverified |
| react-router-dom | moderate | Direct | Unverified |
| send | low | Transitive | Unverified |
| tar | critical | Transitive | Unverified |
| tinypool | critical | Transitive | Development, test or build tooling |
| turbo-stream | high | Transitive | Unverified |
| uuid | moderate | Transitive | Unverified |
| vite | high | Direct | Development, test or build tooling |
| vite-node | moderate | Transitive | Unverified |
| vitest | critical | Direct | Development, test or build tooling |
| xcode | moderate | Transitive | Unverified |
| zod | high | Direct | Unverified |
| zod-validation-error | high | Transitive | Unverified |

## Tracked text scan candidate locations

- .agents/skills/impeccable/scripts/engine-checksums.txt:5
- .agents/skills/impeccable/scripts/engine-checksums.txt:6
- .agents/skills/impeccable/scripts/engine-checksums.txt:7
- .agents/skills/impeccable/scripts/engine-checksums.txt:8
- .agents/skills/impeccable/scripts/engine-checksums.txt:9
- apps/api/src/app.ts:51
- apps/api/tests/admin.test.ts:22
- apps/api/tests/alerts.test.ts:24
- apps/api/tests/auth.test.ts:19
- apps/api/tests/contract.test.ts:106
- apps/api/tests/devices.test.ts:27
- apps/api/tests/email.test.ts:25
- apps/api/tests/mqttIngest.test.ts:665
- apps/api/tests/mqttIngest.test.ts:673
- apps/api/tests/mqttIngest.test.ts:740
- apps/api/tests/mqttIngest.test.ts:748
- apps/api/tests/mqttIngest.test.ts:1211
- apps/api/tests/mqttIngest.test.ts:1230
- apps/api/tests/mqttIngest.test.ts:1256
- apps/api/tests/mqttIngest.test.ts:1276
- apps/api/tests/mqttIngest.test.ts:1293
- apps/api/tests/mqttIngest.test.ts:1315
- apps/api/tests/registerDevice.test.ts:12
- apps/api/tests/relayCommands.test.ts:103
- apps/api/tests/security.test.ts:20
- apps/api/tests/security.test.ts:296
- apps/api/tests/security.test.ts:308
- apps/api/tests/shutdown.test.ts:45
- apps/api/tests/shutdown.test.ts:148
- apps/api/tests/signupRules.test.ts:17
- apps/api/tests/supabaseSendEmailHook.test.ts:23
- apps/api/tests/websocketFeed.test.ts:85
- apps/api/tests/websocketFeed.test.ts:592
- skills-lock.json:9

Git ignore probes passed for .env, .env.local, .env.production, apps/api/.env.local, firmware/secrets.h, certs/demo.pem, a root node_modules path, and an apps/web/dist path.

The local browser spinner fix exempts Tailwind's spin utility from the default motion suppression. The later reduced-motion rule still disables spinning. The build includes the spinner animation and the narrowed reset. The History CSV encoder was hardened to detect formula prefixes after whitespace and leading tab or line break characters. These edits are in the isolated checkout.

The dedicated API security suite passed 10 tests. Full API suite results and final browser build results are recorded below.

The full API suite passed 252 tests across 18 files. Workspace typecheck passed. After the CSV change the web suite passed 156 tests across 23 files and the production build passed in 8.32 s with fixture settings.

The production-dependency audit for web, API and shared (mobile excluded, dev dependencies omitted) returned three entries: zod (high), react-router (moderate) and react-router-dom (moderate). These packages are used by application code. Reachability of the specific advisory paths remains unverified. npm proposes major upgrades for all three, so none was applied in the polish checkout.

## Follow-up hardening

| Finding | Severity | Status |
|---|---|---|
| Raw request headers and query strings were retained in request logs | Medium | Fixed. Keep request method, path, and metadata. Strip query strings and omit headers from the request serializer. Redact cookie and Set-Cookie fields on structured header objects. |
| Unknown-route error reflected the full request URL | Low | Fixed. Return a generic 404 message. |
| CSV formula guard did not account for leading whitespace | Low | Fixed. Extend the guard and verify leading spaces and tabs in the existing test. |
| Loading spinner was disabled by the motion reset | UI regression | Fixed separately. Reduced motion still disables the spinner. |

## Owner actions before merge

1. Rotate the password previously shared for the production account and revoke its existing sessions using the available account or Supabase controls. Review login activity for unexpected sessions.
2. Verify the Vercel branch preview using the authorized test account. If the preview origin still fails API requests, add the exact preview URL to the existing Northflank CORS_ORIGINS allowlist and redeploy the API. Preserve the existing production origin and avoid wildcards.
3. In Supabase, run the read-only catalog queries above and review intentional client RPC grants, RLS coverage, and whether users should retain own-row notification preference writes. Verify access with isolated accounts and test devices.
4. In EMQX, inspect effective per-device and backend ACLs and confirm the documented topic scope. Rotate affected credentials only if there is a real exposure or as part of the planned credential rollout.
5. Review the supported major dependency upgrade paths separately. Verify CI and the Vercel preview before approving a production merge.

Final follow-up checks passed. Workspace typecheck returned zero, the API suite passed 253 tests across 18 files, the web suite passed 156 tests across 23 files, and the production build completed in 23.71 s with fixture settings. No deployed setting or credential was exercised by these tests.
