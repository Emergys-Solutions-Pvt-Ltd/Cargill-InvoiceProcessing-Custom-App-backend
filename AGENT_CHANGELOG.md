# Agent changelog — Cargill-InvoiceProcessing-Custom-App-backend

What each agent changed in this repo, and why. Newest entry on top. Never delete or rewrite old entries.
Written for a future developer who has no context.

## Entry format
```markdown
## YYYY-MM-DD — <short title> (Feature: <feature-name>)
**Agent:** backend-agent · **Status:** Done | Partial | Blocked · **Handoffs:** H-xx-yy-nnn

### What changed
- `path/to/file` — what changed

### Why
<the reason / the request it answers>

### Cross-repo impact
- <repo>: <what they must know or do> (handoff ID)

### New env vars / dependencies / commands for the user
- None

### Still to do / known issues
- None
```

---

## 2026-12-14 — Password sign-in uses the app_auth accounts again (Feature: latam-v2-migration)
**Agent:** backend-agent · **Status:** Done · **Handoffs:** —

### What changed
- `src/modules/auth/users/users.dal.ts`: login lookup, last-login touch, the per-request session user check and the signed-in user's own preferences call `app_auth.usp_user_*`. The Users admin screen and everything else stay on LATAM_V2.
- `src/core/db/procedures.ts`: `APP_AUTH_FUNCTIONS` whitelists exactly those 5 app_auth functions; any other app_auth name is still rejected.
- `src/modules/auth/auth.service.ts`: the 501 "Password sign-in is not implemented yet" is removed (original bcrypt check restored).
- `openapi.ts` note; `test/unit/procedures.test.ts` (+1 test, 217 total).

### Why
The user asked to keep logging in with the existing hard-coded accounts in app_auth while the rest runs on LATAM_V2.

### Cross-repo impact
- Users signed in this way have app_auth ids. LATAM_V2 rows they create carry that id in app_created_by; they are not in application_user (assignable-user lists, "created by" names).

## 2026-12-10 — App moved to the single database schema "LATAM_V2" (Feature: latam-v2-migration)
**Agent:** backend-agent · **Status:** Partial (no API regression run yet: LATAM_V2 has no users / invoices) · **Handoffs:** —

### What changed
- `src/core/db/procedures.ts` — every function is called as `"LATAM_V2".<fn>`; names are `usp_*` or `LATAM_V2.usp_*` (old schemas rejected).
- `src/modules/common/apps/app-functions.ts` (new) — `appFunction(appSchema, name)` → `LATAM_V2.usp_<gp|sjo|rospbu>_<name>`; used by invoices / ccpp / sjo-fields DALs.
- `src/core/http/not-implemented.ts` (new) — 501 "<feature> is not implemented yet." for features with no LATAM_V2 table:
  attachments / PDFs, audit history, `/api/mailboxes`, app mailboxes, `/api/files`, `/api/integrations`, password login,
  master-data states / cities / processes.
- `src/core/db/record-id.ts` (new) — Salesforce-style ids (CCPP id).
- Invoices schemas: status up to 255 chars and no default (each BU function chooses: GP / ROSPBU Pending, SJO Indexing); invoice code up to 255.
- Lookups: `GET /api/lookups?appId=` passes the app (statuses / teams / vendors are per app now).
- Master data: `currencies`, `applications` added; code / name up to 255.
- `openapi.ts` updated (501s, lookups appId, status length, entity list). Unit tests 216 (added `latam-v2-names.test.ts`).

### Why
The DB team moved all tables to "LATAM_V2" (Salesforce mirror). See the database repo `postgres/latam_v2/README.md` and `mapping/*.md`.

### Cross-repo impact
- database: functions in `postgres/latam_v2/**`, deployed with `node postgres/tools/deploy-latam-v2.cjs`.
- frontend: labels from the DB team's Excel; statuses loaded per app.

### New env vars / dependencies / commands for the user
None.

## 2026-12-10 — Report and view functions called in schema "LATAM_V2" (Feature: invoice-views)
**Agent:** backend-agent · **Status:** Done · **Handoffs:** None

### What changed
- `src/core/db/procedures.ts` (protected; change approved by the user) — the whitelist accepts `LATAM_V2.usp_*`; `functionCall` quotes an upper-case schema (`"LATAM_V2".usp_x`) and is exported for tests.
- `src/modules/common/reports/*`, `src/modules/common/invoice-views/*` — calls `LATAM_V2.usp_report_*` / `LATAM_V2.usp_invoice_view_*`; comments name the new schema.
- `test/unit/procedures.test.ts` — new (default schema, quoting, rejected names); 212 tests pass.

### Why
User request: "shift all tables of reports and view to LATAM_v2 on supabase". Decisions: the existing upper-case schema "LATAM_V2" on Supabase (not a new lower-case one); tables, types and functions all move; existing rows move and nothing is left in app.

### Cross-repo impact
- database: the functions moved to "LATAM_V2" (applied to Supabase DEV 2026-12-10). Deploy this backend together with that change.

### New env vars / dependencies / commands for the user
- None

### Still to do / known issues
- None

## 2026-12-10 — Invoice list views + user preferences API (Feature: invoice-views)
**Agent:** backend-agent · **Status:** Done · **Handoffs:** None

### What changed
- `src/modules/common/invoice-views/*` — new module (models, schemas, dal, service, mapper, controller): `GET/POST /api/apps/:appId/invoice-views`, `PUT/DELETE .../:viewId` (creator only), `POST .../run` `{ viewId?, search?, sortBy?, sortDir?, page?, limit≤200 }` → the report run DTO.
- `src/modules/common/apps/apps.controller.ts` — mounts it with `requireAppAccess`.
- `src/modules/common/reports/reports.dal.ts` / `reports.schemas.ts` — `toReportRun` and the definition schema parts exported for reuse.
- `src/modules/auth/auth.controller.ts` — `GET` / `PUT /api/auth/me/preferences` (`preferencesSchema`, strict: language en|es, defaultViews { appId: uuid|null }); `users/users.dal.ts` + `users.models.ts` — get / update.
- `src/core/docs/openapi.ts`, `openapi.json`, `README.md` — new routes and schemas.
- `test/unit/invoice-views.test.ts` — new (mapper, view / run / preferences validation); 209 tests pass.

### Why
User request: "On Invoice List page, 1. instead of Status filter, add View filter where user can create own view based on own preferences. 2. View contains columns selection and filter conditions 3. User table should have column default_view storing last selected view, along with preferred_language storing language selected for localization". The user chose one preferences JSON column in the users table (instead of two columns), private or public views, and all three apps.

### Cross-repo impact
- database: needs the new invoice view and preference functions deployed.
- frontend: the invoice list uses these routes.

### New env vars / dependencies / commands for the user
- None

### Still to do / known issues
- None

## 2026-12-08 — Report builder API (Feature: reports)
**Agent:** backend-agent · **Status:** Done (typecheck; `npm test` 202/202; OpenAPI regenerated) · **Handoffs:** none (DB + frontend in the same change)

### What changed
- `src/modules/common/reports/*` — reports now carry `reportType` (`invoices` | `invoice-history`) and a `definition` (columns, filters, show, dateField / range / from / to, groupBy, sortBy / sortDir). New routes: `GET /fields?type=`, `POST /preview`, `PUT /:reportId`, `DELETE /:reportId`, `POST /:reportId/run` (saved definition + optional override, page / limit ≤ 200), `POST /:reportId/export` (CSV with BOM, formula-injection guard, max 20,000 rows, `X-Report-Truncated`). The old `status` filter of a report is gone from the API.
- `test/unit/reports.test.ts` — rewritten for the new shapes.
- `src/core/docs/openapi.ts`, `openapi.json`, `README.md` — paths and schemas (ReportKind, ReportDefinition, ReportField, ReportColumn, ReportRun).

### Why
User request: Salesforce-style report builder (types, columns, filters on any field, grouping, column chooser on details).

### Cross-repo impact
- database: calls the changed `app.usp_report_create` (new signature: `p_report_type`, `p_definition`, no `p_status_code`) and the new `usp_report_update / _delete / _field_list / _run`.
- frontend: consumes the routes above.

### New env vars / dependencies / commands for the user
- None

### Still to do / known issues
- Needs the DB objects redeployed to Supabase (not done yet) before deploying this backend.

---

## 2026-12-08 — Reports API (Feature: reports)
**Agent:** backend-agent · **Status:** Done (typecheck; `npm test` 197/197) · **Handoffs:** none (DB + frontend in the same change)

### What changed
- `src/modules/common/reports/` (new) — models, schemas (zod), dal, mapper, service, controller:
  `GET /api/apps/{appId}/reports` (search, ownership all|mine|public, type all|recently-viewed|recently-created|subscribed, page, limit ≤ 100),
  `POST /api/apps/{appId}/reports` (201), `GET /api/apps/{appId}/reports/{reportId}` (records the view), `PUT .../{reportId}/subscription` `{ subscribed }`.
  Every route behind `requireAppAccess`; only public reports and the caller's own are visible (enforced in the DB).
- `src/modules/common/apps/apps.controller.ts` — mounts the router. `src/core/docs/openapi.ts` + `openapi.json` — Reports tag, 3 paths, `Report` schema. `README.md` — 4 route rows.
- `test/unit/reports.test.ts` (new) — 5 tests.

### Why
Reports tab of every app (frontend request): list, filters, details, subscribe.

### Cross-repo impact
- database: needs `usp_report_list|get|create|subscribe` (module `common/reports`) deployed.

### Still to do / known issues
- None

---

## 2026-11-25 — User team assignment (Feature: users-team)
**Agent:** backend-agent · **Status:** Done · **Handoffs:** none

### What changed
- `src/modules/auth/users/*` — users carry `teamId` / `teamName`; `POST /api/users` accepts `teamId` (uuid or null); `PUT /api/users/:id` accepts `teamId` (uuid moves, null removes, omitted keeps)
- `src/core/docs/openapi.ts`, `openapi.json` — User, CreateUserRequest, UpdateUserRequest

### Why
Team dropdown on the Add / Edit User form. Teams are read from the existing `GET /api/master-data/teams/options`; no new team endpoints.

### Cross-repo impact
- database: needs the new `usp_user_create` / `usp_user_update` signatures deployed first.

### New env vars / dependencies / commands for the user
- None

### Still to do / known issues
- No new unit tests (users module has none); typecheck + 183 tests pass.

---

## 2026-11-24 — Date/time localization: timestamps as UTC ISO 8601 (Feature: localization)
**Agent:** backend-agent · **Status:** Done (typecheck, 192 tests) · **Handoffs:** none

### What changed
- `src/core/utils/format.ts` — `toIsoDateTime` (UTC ISO 8601) replaces `toDisplayDateTime` / `toDayFirstDateTime`, which formatted
  timestamps as UTC wall-clock text ("2026-07-09 09:30 AM", "21/09/2026 12:09") so users saw UTC, not their own time.
- Invoices (`emailReceptionDate`, `emailReceptionDateTime`, `invoiceExpiryDate`, source email `receivedAt`) and attachments
  (`uploadedAt`, PDF metadata) now return ISO 8601 UTC; date-only fields stay `YYYY-MM-DD`. OpenAPI + `openapi.json` updated.
- `parseDateTime` documented: the UI sends ISO with Z / offset; values without a zone are still taken as UTC (CSV / API clients).
- `test/unit/format.test.ts` (new, 4 tests).

### Why
Localization: store in UTC (the database already uses timestamptz everywhere), show in the user's time zone as MM/DD/YYYY.
The frontend formats; this changes the response format of the fields above (frontend updated in the same task).

---

## 2026-11-24 — Invoice Audit History API + acting user on invoice writes (Feature: invoice-audit-history)
**Agent:** backend-agent · **Status:** Done (typecheck, 188 tests) · **Handoffs:** none (DB objects added in the same task)

### What changed
- `src/core/db/procedures.ts` — `callFunctionAs` / `callFunctionSingleAs(actorId, ...)`: one transaction with
  `set_config('app.user_id', actorId, true)` before the function, so the database audit trigger records who made the change
  (transaction-local: pooled connections never keep it). `queryAsActor` is the testable core (uuid check, ROLLBACK on error).
- Invoice writes now run as the signed-in user: create / bulk create, status change, Details save, send to previous team,
  SJO fields save (`invoices.dal.ts`, `sjo-fields.dal.ts`; `updateInvoiceStatus` / `sendToPreviousTeam` take the user id).
- `GET /api/apps/:appId/invoices/:invoiceId/audit-history` -> `{ data: [{ id, action, changedAt, user, changes }] }`
  (`<app>.usp_invoice_audit_list`; user null = system). OpenAPI + `openapi.json` updated.
- `test/unit/invoice-audit.test.ts` (new, 5 tests).

### Why
Invoice Details "Audit History" tab.

---

## 2026-11-23 — Microsoft Entra ID sign-in, server-side sessions, 30-minute idle timeout (Feature: sso-entra-id)
**Agent:** backend-agent · **Status:** Done (unit-tested; not tried against a real tenant) · **Handoffs:** none

### What changed
- `src/modules/auth/entra-token.ts` (new) — validates Entra ID tokens with `jose`: signature against the tenant JWKS
  (cached), RS256 only, issuer (v2.0 / v1.0) of the configured tenant, audience, expiry, `tid`, `oid`, required `scp`.
- `src/modules/auth/session-store.ts` (new) — in-memory sessions: sign-out revokes, idle > `SESSION_IDLE_TIMEOUT_MINUTES` expires.
- `auth.service.ts` — `ssoLogin` (Entra token -> Active `AD` user by email -> app JWT), `logout`, `authOptions`;
  app JWTs are HS256 with a `sid` claim; `isAD: true` on `/login` is now 400 (was 501); password login can be turned off.
- `auth.middleware.ts` — HS256 only; the token's session must exist and is touched on every request (sliding idle timeout);
  suspended users' sessions are revoked.
- `auth.controller.ts` — `GET /api/auth/options`, `POST /api/auth/sso`, `POST /api/auth/logout`.
- `core/config/env.ts`, `.env.example`, `Dockerfile` (+ `.DEV` / `.STG`, safe defaults: SSO off) — new settings below.
- `core/docs/openapi.ts`, `README.md` — new routes, "Microsoft Entra ID sign-in (SSO) and sessions" setup section.
- `test/unit/entra-sso.test.ts` (new, 19 tests) — 183 tests pass.

### Why
Request: Login with SSO (Azure Entra ID), backend token validation, 30-minute inactivity logout, tokens invalid after logout.

### Cross-repo impact
- frontend: MSAL sign-in calls `POST /auth/sso`; logout calls `POST /auth/logout`; idle timeout from the login response.
- database: none (users matched by email through `app_auth.usp_user_get_for_login`; SSO users need authProvider `AD`).

### New env vars / dependencies / commands for the user
- `AZURE_AD_ENABLED`, `AZURE_AD_TENANT_ID`, `AZURE_AD_CLIENT_ID`, `AZURE_AD_AUDIENCE`, `AZURE_AD_REQUIRED_SCOPE`,
  `SESSION_IDLE_TIMEOUT_MINUTES` (30), `AUTH_PASSWORD_LOGIN_ENABLED` (true).
- Dependency `jose` 6.
- Existing tokens (no `sid`) are rejected after deploy: everyone signs in again once.

### Still to do / known issues
- Sessions are in memory: a restart signs everyone out; more than one API replica needs sticky sessions or a shared
  store (DB table / Redis) - handoff to database-agent if that is wanted.
- Entra app registrations (API scope `access_as_user`, SPA redirect URIs) must be created by a tenant admin.

---

## 2026-11-23 — Per-environment Dockerfiles (Feature: container-security)
**Agent:** backend-agent · **Status:** Done in source; not built (Docker unavailable) · **Handoffs:** none

### What changed
- `Dockerfile.DEV`, `Dockerfile.STG` (new) — same hardened image as `Dockerfile` (Node 22.23.5 / Alpine 3.24 pinned, patched
  zlib / brotli enforced, no curl, no npm / yarn at runtime, no invoice files, non-root), matching the frontend's
  `Dockerfile` / `.DEV` / `.STG` layout. Environment settings stay runtime-only (`--env-file` / secrets). Keep the three in sync.
- `.dockerignore` — `Dockerfile*` (all variants kept out of the build context).

---

## 2026-11-23 — API image hardened against the container-scan findings (Feature: container-security)
**Agent:** backend-agent · **Status:** Done in source; image not rebuilt / rescanned yet (Docker unavailable) · **Handoffs:** none

### What changed
- `Dockerfile` — all stages on `node:22.23.5-alpine3.24` (Node 22 LTS security release 2026-11-11, pinned by digest).
  Runtime stage: `apk upgrade`; the build fails unless zlib >= 1.4-r0 (CVE-2026-4738) and, when present,
  brotli-libs >= 1.2.1-r0 (CVE-2026-111497); curl / libcurl must not be installed (curl CVE-2026-86411 … -94265);
  npm, npx, corepack and yarn removed from the runtime image. Still runs as `node`; health check unchanged (node fetch).
- `Dockerfile` / `.dockerignore` — invoice files are no longer baked into the image (`COPY storage` removed,
  `storage/attachments` excluded from the build context); the image has an empty writable `storage/attachments` mount point.
- `docker-compose.yml` — comment: the `attachments` volume now starts empty (no seeding from the image).
- `package-lock.json` — body-parser 2.3.0 -> 2.4.0 (GHSA-27r3-jxmh-p828, DoS via trailing bytes after a compressed body;
  transitive via express 5.3.0). `npm audit --omit=dev`: 0 vulnerabilities.

### Why
Same Alpine findings as the frontend image scan (zlib, brotli-libs, curl/libcurl), plus real invoice PDFs from
`storage/attachments` being copied into every image.

### Checks
`npm run typecheck`, `npx tsc --noEmit -p scripts`, `npm test` (164 passing).

### Cross-repo impact
- Workspace `../docker-compose.yml` already bind-mounts `./backend/storage/attachments` (no change needed).

---

## 2026-11-16 — Mailbox registration and Inbox API: numeric ids → uuid strings (Feature: email-configuration + email-inbox)
**Agent:** backend-agent · **Status:** Done (works against Supabase only after the DB uuid script for the mailbox / Inbox functions is deployed) · **Handoffs:** none (built against parent D-024, D-025; working mode D-022)

### Context
Ashish Shende's commit "GUID changes" (71d81b0) moved the rest of the backend to uuid ids; it was merged locally on top of
our integer-id mailbox / Inbox work (0a54f10) in merge commit 4d9026f. During that merge the main session resolved 3 conflicts:
- `src/core/utils/file-url.ts` — every attachment id (invoice AND mailbox) is now `string`.
- `src/modules/common/attachments/files.controller.ts` — both signed file routes validate `:id` with `z.uuid()`.
- `src/core/docs/openapi.ts` — the `EmailId` and `UserId` path parameters are uuid.
After the merge the typecheck failed with 4 errors because our mailbox code still used numbers. This entry finishes the conversion.

### What changed
- `src/modules/common/mailbox/mailboxes.schemas.ts` — `idParam` = `z.object({ id: z.uuid() })` (was a positive int).
- `src/modules/common/mailbox/mailboxes.models.ts` — `MailboxSettings.id`, `.moduleId`, `MailboxWrite.id` → `string` (`string | null` for create).
- `src/modules/common/mailbox/mailboxes.dal.ts` — `MailboxDetailResult.id` / `module_id` → `string`; `getMailbox(id: string)`, `deleteMailbox(id: string)`.
- `src/modules/common/mailbox/mailboxes.service.ts` — `update(id: string, …)`, `remove(id: string)`. (Controller / mapper unchanged: they pass the value through.)
- `src/modules/common/mailbox/mailbox-emails.schemas.ts` — `emailIdParam` → `z.uuid()`; `mailboxId` query → `z.uuid().optional()`, still preprocessed so an empty value means "not filtered".
- `src/modules/common/mailbox/mailbox-emails.models.ts` — `MailboxEmailListItem.id`, `.mailboxId` → `string`, `.invoiceId` → `string | null`; `MailboxEmailListFilters.mailboxId` → `string | null`; `MailboxOption.id` → `string`. `attachmentCount`, `page`, `limit` stay numbers.
- `src/modules/common/mailbox/mailbox-emails.dal.ts` — `*Result` ids (`id`, `mailbox_id`, `invoice_id`, `mailbox_email_id`) → `string`; `getEmail` / `setEmailStatus` / `listAttachments` take `emailId: string`, `getAttachment` takes `attachmentId: string`. `attachment_count`, `size_bytes` stay numbers.
- `src/modules/common/mailbox/mailbox-emails.service.ts` — `get` / `setStatus` / `openSignedAttachment` take string ids (fixes the files.controller / service / dal typecheck errors).
- `src/modules/common/apps/app-modules.controller.ts`, `apps.dal.ts` — checked, no change needed: Ashish's `AppModule` already uses string ids and `GET /api/app-modules` returns only `{ slug, name, applicationCode }`.
- `src/core/docs/openapi.ts` — `{ type: 'string', format: 'uuid' }` for: `mailboxId` query of `GET /apps/{appId}/mailbox-emails`, `id` path of `/files/mailbox-attachments/{id}` and `/mailboxes/{id}`, the `DELETE /mailboxes/{id}` response `data.id`, `Mailbox.id`, `MailboxEmailListItem.id` / `.mailboxId` / `.invoiceId` (nullable), `MailboxAttachmentLink.id`, `MailboxOption.id`.
- `openapi.json` — regenerated with `npm run openapi:export` (also picks up the merge's `EmailId` uuid change).
- `test/integration/mailboxes.api.test.ts`, `test/integration/mailbox-emails.api.test.ts`, `test/unit/file-url.test.ts` — fakes, requests and assertions use uuids (`uid(n)` from `test/support/fakes.ts`, Ashish's helper). New checks: a numeric path id (`/mailboxes/123`, `/mailbox-emails/123`, `.../123/status`) → 400 with `details.fieldErrors.id` / `.emailId` and no DB call; `mailboxId=123` → 400; created mailbox ids are uuid strings. One new test case (163 → 164).

### Contract (unchanged except id types)
Same routes, auth, messages, status codes and response shapes. In every response below the ids are now uuid strings:
- `GET/POST /api/mailboxes`, `PUT/DELETE /api/mailboxes/:id` (`:id` uuid, else 400) — `Mailbox.id`; `DELETE` → `{ message, data: { id } }`.
- `GET /api/apps/:appId/mailbox-emails?status=&mailboxId=<uuid>&search=&page=&limit=` — items `id`, `mailboxId`, `invoiceId` (uuid | null).
- `GET /api/apps/:appId/mailbox-emails/:emailId`, `PATCH …/:emailId/status` (`:emailId` uuid, else 400) — detail ids + `attachments[].id`; `attachments[].url` = `/api/files/mailbox-attachments/<uuid>?expires=&sig=`.
- `GET /api/apps/:appId/mailboxes` — `[{ id: uuid, address, folder, moduleSlug, moduleName }]`.
- `GET /api/files/mailbox-attachments/:id` (`:id` uuid).

### Why
Parent D-024 (all entity ids become GUIDs after DAST / pen testing) and D-025 (convert this month's mailbox / Inbox code the same way).

### Cross-repo impact
- DB: the 15 mailbox / Inbox functions and types must take / return `uuid` (database-agent, same task, D-025). Until that is deployed on Supabase, these routes fail (DB type mismatch).
- FE: must treat mailbox / email / attachment ids as strings (no `Number()` / `parseInt`), frontend-agent, same task (D-025). The contract is in `openapi.ts` / `openapi.json`.

### New env vars / dependencies / commands for the user
- None. Checks: `npm run typecheck` OK, `npx tsc --noEmit -p scripts` OK, `npm test` 164 / 164 passing.

### Still to do / known issues
- Not run against a database (D-019): column / parameter types were taken from D-025, not from the deployed functions.
- Out of scope, noticed: `openapi.ts` still documents `parentId` of the master-data list / options queries as `integer` (Ashish's commit made master-data ids uuid).

---

## 2026-11-12 — .gitignore: keep mailbox PDFs and Azurite files out of git (Feature: email-inbox)
**Agent:** main session (user approved) · **Status:** Done · **Handoffs:** none

### What changed
- `.gitignore`: added `storage/attachments/inbox/` (PDFs the mailbox poller downloads from real mailboxes),
  `AzuriteConfig` and `__azurite_db_table__.json` (local Azure Storage emulator files), and `Feature documents/`
  (local feature write-ups; CLAUDE.md says not to commit them). The existing
  `storage/attachments/uploads/` rule and the 8 tracked sample PDFs under `storage/attachments/` are unchanged.

### Why
A pre-push check on 2026-11-12 found these items untracked but NOT ignored, so `git add -A` would have pushed 8 real
email attachments and the local emulator files to GitHub. This repo's CLAUDE.md already says not to commit them.

### Cross-repo impact
- None.

### New env vars / dependencies / commands for the user
- None.

### Still to do / known issues
- None.

---

## 2026-11-05 — Application Inbox API and signed mailbox-attachment file route (Feature: email-inbox)
**Agent:** backend-agent · **Status:** Done (routes return 500 until the DB functions are deployed) · **Handoffs:** none (built against parent D-023; D-020, D-021, D-022)

### What changed
- `src/modules/common/mailbox/mailbox-emails.models.ts` (new) — `MailboxEmailListItem`, `MailboxEmailDetail`, `MailboxEmailListFilters`, `MailboxEmailStatusWrite`, `MailboxOption`. Separate from the poller's `mailbox.models.ts` (only the `MailboxEmailStatus` / `MailboxAttachment` types are imported from it).
- `src/modules/common/mailbox/mailbox-emails.schemas.ts` (new) — zod: `emailIdParam`, `emailListQuery` (status enum New|Processed|Ignored|Failed optional, mailboxId positive int optional, an empty value = omitted; search trim ≤ 255; limit default 10, max 100), `emailStatusBody` (`status` New|Ignored; `note` trimmed, ≤ 1000, empty → null).
- `src/modules/common/mailbox/mailbox-emails.dal.ts` (new) — the only snake→camel place: `listEmails` (`usp_mailbox_email_list` + `toPageMeta`), `getEmail` (`usp_mailbox_email_get_by_id`), `setEmailStatus` (`usp_mailbox_email_set_status`), `listAttachments` (`usp_mailbox_attachment_list`), `getAttachment` (`usp_mailbox_attachment_get_by_id`), `listMailboxesForApplication` (`usp_mailbox_list_for_application`). Every email call passes `p_application_code` = `res.locals.appModule.applicationCode`.
- `src/modules/common/mailbox/mailbox-emails.mapper.ts` (new) — DTOs: list item, detail (`to` / `cc` split on commas, trimmed, empties dropped; `body` '' when null; ISO dates), `MailboxAttachmentLink` `{ id, fileName, size, url }`, `MailboxOption`. No storage path, bucket or Graph id leaves the API.
- `src/modules/common/mailbox/mailbox-emails.service.ts` (new) — `MailboxEmailService` (repo + `openFile` injected) and default `mailboxEmailService`; `get` → 404 'Email not found.'; `openSignedAttachment` → 403 'Link is invalid or has expired' / 404 'Attachment not found' / `attachmentStorage.open(row, range)`.
- `src/modules/common/mailbox/mailbox-emails.controller.ts` (new) — `createMailboxEmailsRouter`, `createApplicationMailboxesRouter` (+ default instances `mailboxEmailsRoutes`, `applicationMailboxesRoutes`).
- `src/modules/common/apps/apps.controller.ts` — mounts `/:appId/mailbox-emails` and `/:appId/mailboxes` with `requireAppAccess` (behind `authenticate` on `/api/apps`).
- `src/modules/common/attachments/files.controller.ts` — new `GET /mailbox-attachments/:id`; the response-writing code of `/attachments/:app/:id` moved unchanged into a shared `sendFile` helper (same status / type / Accept-Ranges / Cache-Control / Content-Length / Content-Range / Content-Disposition / pipeline behaviour).
- `src/core/utils/file-url.ts` — `signedMailboxAttachmentUrl(id)`, `verifyMailboxAttachmentSignature(id, expires, sig)`. HMAC input `mailbox|<id>|<expires>` (invoice input stays `<appSchema>:<id>:<expires>`, so existing links keep working). The two inputs can never be equal (no ':' in the mailbox one), so neither link opens the other kind of file. See D-BE-005.
- `src/modules/common/attachments/attachments.mapper.ts` — `formatSize` exported (no behaviour change) for the Inbox attachment `size`.
- `src/core/docs/openapi.ts` — tag `Inbox` (new, not under `Mailboxes`, which stays the admin registration tag); paths `/apps/{appId}/mailbox-emails`, `/apps/{appId}/mailbox-emails/{emailId}`, `/apps/{appId}/mailbox-emails/{emailId}/status`, `/apps/{appId}/mailboxes` (tag Inbox), `/files/mailbox-attachments/{id}` (tag Files); parameter `EmailId`; schemas `MailboxEmailListItem`, `MailboxEmailDetail`, `MailboxEmailStatusUpdate`, `MailboxOption`, `MailboxAttachmentLink`. `openapi.json` regenerated (`npm run openapi:export`).
- `test/integration/mailbox-emails.api.test.ts` (new, 13 tests) — in-memory repo copying the DB rules; stand-in `requireAppAccess` using the real `hasAppAccess` (the real one looks the module up in the DB).
- `test/unit/file-url.test.ts` (new, 3 tests) — mailbox signature valid / expired / tampered; invoice ↔ mailbox links never cross-verify.
- `README.md` — API table rows for the five routes.
- Unchanged on purpose: poller files, `mailboxes.*` files, `core/db/procedures.ts`, `auth.middleware.ts`.

### Why
Feature email-inbox: an Inbox page inside each application (D-020) with list, detail, Ignore / back to New (D-021), contract D-023, built in parallel with DB and FE (D-022).

### Contract
- `GET /api/apps/:appId/mailbox-emails?status=&mailboxId=&search=&page=1&limit=10` (authenticate + requireAppAccess) → 200 `{ data: MailboxEmailListItem[], totalItems, totalPages, page, limit }`; 400 (bad status, mailboxId, page, limit > 100); 401; 403; 404 unknown appId.
  `MailboxEmailListItem` = `{ id, mailboxId, mailboxAddress, moduleSlug, moduleName, fromName, fromAddress, subject, receivedAt (ISO), attachmentCount, status, statusNote, invoiceId }`.
- `GET /api/apps/:appId/mailbox-emails/:emailId` → 200 `MailboxEmailDetail` = list item + `{ to: string[], cc: string[], body: string, createdAt, updatedAt, attachments: [{ id, fileName, size ('245 KB'), url ('/api/files/mailbox-attachments/:id?expires=&sig=') }] }`; 404 'Email not found.' (unknown or another application); 400 bad id.
- `PATCH /api/apps/:appId/mailbox-emails/:emailId/status` body `{ status: 'New'|'Ignored', note?: string ≤ 1000 }` → 200 `{ message: 'Email ignored' | 'Email moved back to New', data: MailboxEmailDetail }`; 400 (`fieldErrors.status|note`, or DB CA400); 404 'Email not found.'; 409 "This email is linked to an invoice and can't be changed." / 'A failed email can only be ignored.'
- `GET /api/apps/:appId/mailboxes` → 200 `[{ id, address, folder, moduleSlug, moduleName }]`.
- `GET /api/files/mailbox-attachments/:id?expires=&sig=[&download=1]` (no Bearer; signed link) → 200 / 206 file stream; 400 bad params; 403 invalid / expired / invoice link; 404 'Attachment not found'.

### Cross-repo impact
- DB: needs `app.usp_mailbox_email_list`, `usp_mailbox_email_get_by_id`, `usp_mailbox_email_set_status`, `usp_mailbox_attachment_list`, `usp_mailbox_attachment_get_by_id`, `usp_mailbox_list_for_application` and types `udt_mailbox_email_list_result` / `udt_mailbox_email_detail_result` exactly as in D-023 (database-agent, in parallel). The user deploys them on Supabase via the main session (D-019). Until then the routes return 500.
- FE: uses these routes per `openapi.ts` (frontend-agent, in parallel).

### New env vars / dependencies / commands for the user
- None (uses existing `FILE_URL_SECRET`, `FILE_URL_TTL_SECONDS`, storage settings).

### Still to do / known issues
- Not run against a real DB: column names / types of the new DB functions are assumed from D-023 (`attachment_count` may arrive as bigint; mapped with `Number()`).
- `CLAUDE.md` still says "147 tests passing"; now 163 (left for the main session / user to update).

## 2026-11-04 — Mailbox registration API and app module list (Feature: email-configuration)
**Agent:** backend-agent · **Status:** Done (routes return 500 until the DB is deployed) · **Handoffs:** H-FE-BE-001 (Done), H-FE-BE-002 (Rejected), H-BE-DB-001, H-BE-DB-002, H-DB-USR-002

### What changed
- `src/modules/common/mailbox/mailboxes.models.ts` (new) — `MailboxSettings`, `MailboxListFilters`, `MailboxWrite`. Separate from the poller's `mailbox.models.ts`; no `deltaLink` anywhere.
- `src/modules/common/mailbox/mailboxes.dal.ts` (new) — `listMailboxes` (`usp_mailbox_list` + `toPageMeta`), `getMailbox` (`usp_mailbox_get_by_id`), `saveMailbox` (`usp_mailbox_save`), `deleteMailbox` (`usp_mailbox_delete`). `MailboxDetailResult` matches `app.udt_mailbox_detail_result` column for column (incl. `module_id`).
- `src/modules/common/mailbox/mailboxes.mapper.ts` (new) — `toMailboxDto`: exactly `id, address, folder, moduleSlug, moduleName, isActive, lastPolledAt, lastError, createdAt, updatedAt` (ISO dates). `moduleId` stays internal.
- `src/modules/common/mailbox/mailboxes.schemas.ts` (new) — zod: `idParam`, `listQuery` (limit default 10, max 100), `mailboxBody` (POST; folder default `inbox`, isActive default true), `mailboxUpdateBody` (PUT; all 4 required). Address trimmed + lowercased (D-018f); folder `^[A-Za-z0-9=_+\-.]+$` (D-018e).
- `src/modules/common/mailbox/mailboxes.service.ts` (new) — `MailboxService` (repo + `resolveModule` injected) and the default `mailboxService`. `moduleSlug` pre-check → 400 `details.fieldErrors.moduleSlug` (D-018d); on update the pre-check is skipped when the slug equals the row's current slug (D-016), unknown id → 404.
- `src/modules/common/mailbox/mailboxes.controller.ts` (new) — `createMailboxesRouter(service)` + default router.
- `src/modules/common/apps/apps.dal.ts` — `listAppModules()` (`usp_app_module_list`, no args); shared `toAppModule` mapper (`findModuleBySlug` unchanged in behaviour).
- `src/modules/common/apps/apps.service.ts` — `listAppModuleOptions()` → `[{ slug, name, applicationCode }]`.
- `src/modules/common/apps/app-modules.controller.ts` (new) — `createAppModulesRouter()` + default router.
- `src/modules/common/index.ts`, `src/app.ts` — mount `/api/mailboxes` and `/api/app-modules`, both `authenticate, requireAdmin`.
- `src/core/docs/openapi.ts` — tag `Mailboxes`; paths `/app-modules`, `/mailboxes`, `/mailboxes/{id}`; schemas `AppModuleOption`, `Mailbox`, `MailboxInput`, `MailboxUpdate`, `MailboxEnvelope`. `openapi.json` regenerated with `npm run openapi:export` (D-018h).
- `test/integration/mailboxes.api.test.ts` (new, 11 tests) — in-memory repo copying the DB rules (CA400/404/409, D-013, D-016, D-017).
- `README.md` — API table rows for `/app-modules` and `/mailboxes`; upload row corrected ("stored in `STORAGE_DIR/uploads`" → attachment storage service, S3 or local, `<App>/<YYYY>/<Mon>/<file name>`) (D-018k).
- `CLAUDE.md` — known issues: removed the wrong "upload route doesn't exist" claim and "Email inbox has no HTTP API yet"; test count 147; layout note for `mailboxes.*`.
- Unchanged on purpose: poller files (`mailbox.dal.ts`, `mailbox.models.ts`, `mailbox-poller.ts`, `mailbox/index.ts`, `graph/*`), `core/db/procedures.ts`.

### Why
H-FE-BE-001: the Email Registration tab had no API. Decisions D-011 to D-018 (parent `DECISIONS.md`).
H-FE-BE-002 rejected: the upload route exists (`invoices.controller.ts:82-91`, mounted via `apps.controller.ts:23`, documented in `openapi.ts`).

### Contract
- `GET /api/app-modules` (admin) → 200 `[{ slug, name, applicationCode }]`; 401/403.
- `GET /api/mailboxes?search=&page=1&limit=10` (admin) → 200 `{ data: Mailbox[], totalItems, totalPages, page, limit }`; 400 (limit > 100, page < 1).
- `POST /api/mailboxes` (admin) body `{ address, folder?='inbox', moduleSlug, isActive?=true }` → 201 `{ message, data: Mailbox }`; 400 (`fieldErrors.address|folder|moduleSlug`), 409 duplicate address + folder.
- `PUT /api/mailboxes/:id` (admin) body `{ address, folder, moduleSlug, isActive }` (all required) → 200 `{ message, data: Mailbox }`; 400, 404 `Mailbox not found.`, 409. Address / folder change → `lastPolledAt`, `lastError` null (D-017).
- `DELETE /api/mailboxes/:id` (admin) → 200 `{ message: 'Mailbox deleted', data: { id } }`; 404; 409 "This mailbox has received emails and can't be deleted. Set it to Inactive instead."
- `Mailbox` = `{ id, address, folder, moduleSlug, moduleName, isActive, lastPolledAt, lastError, createdAt, updatedAt }`.

### Cross-repo impact
- database: needs `usp_mailbox_list/_get_by_id/_save/_delete`, `udt_mailbox_detail_result`, `udt_mailbox_list_result`, `usp_app_module_list` deployed. Until the user runs H-DB-USR-002 (and H-DB-USR-001), these routes return 500 (function does not exist).
- frontend: contract in `openapi.ts` (H-FE-BE-001 Response). Rename `emailAddress` → `address`, `folderToRead` → `folder`; dropdown from `GET /api/app-modules`; keep the current slug selectable on edit (D-016).

### New env vars / dependencies / commands for the user
- None. Deploy the DB (H-DB-USR-002) before or together with this backend.

### Still to do / known issues
- Graph connection settings API (`EmailConnectionTab.jsx`) is parked (D-011: credentials storage undecided).
- No `GET /api/mailboxes/:id` route (not in D-011); the service uses `usp_mailbox_get_by_id` internally only.
- Not run against a real DB: `npm run test:db` / `test_mailboxes.sql` are the user's to run.

---

## 2026-11-04 — Baseline: state before agents (Feature: baseline)
**Agent:** setup (from repo analysis) · **Status:** Done · **Handoffs:** H-FE-BE-001, H-FE-BE-002

### What exists (9 commits on main)
- Base: auth (JWT, bcrypt), users, apps, invoices, lookups, master data (`1265960`); invoice source email (`3baa4df`)
- Integrations: SAP OData (`7f7c0cd`), OnBase (`614465b`), sync worker and jobs
- Storage: S3 or local (`0085681`)
- App features: GPP CCPP CRUD (`7ccb485`), SJO fields (`84652e9`, `68db5b6`)
- Email inbox: Graph mailbox poller, scheduler, local/S3 storage, unit tests (`d626a7d`)
- 15 test files, 136 tests passing.

### Why
Recorded as the starting point so later entries have context. Reasons per commit: needs confirmation from the user.

### Cross-repo impact
- frontend: endpoints documented in `src/core/docs/openapi.ts`.
- database: depends on all `usp_*` functions in 5 schemas.

### Still to do / known issues
- Email inbox has no HTTP endpoints (H-FE-BE-001). Polling off by default; Graph `Mail.Read` revoked (gap G1).
- README lists an attachment upload route that doesn't exist (H-FE-BE-002).
- `docker-compose.yml` and `test:db` point to `../database/...` (folder is named differently).
- Azure AD login returns 501. ROSPBU uses the common model. CCPP has no DELETE.
- Untracked local files: `AzuriteConfig`, `__azurite_db_table__.json`, `storage/attachments/inbox/`, `Feature documents/`.
