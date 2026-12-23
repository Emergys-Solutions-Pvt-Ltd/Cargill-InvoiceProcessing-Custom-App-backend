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

## 2026-12-23 — Schema `latam_final` renamed to `latam`: wording repointed (Feature: latam-final-switch)
**Agent:** backend-agent · **Status:** Partial (env.ts / procedures.ts comments wait for the user's approval) · **Handoffs:** H-PO-PB-PF-022

### What changed
- `.env.example`, `src/core/docs/openapi.ts`, `src/modules/gpp/ccpp/ccpp.schemas.ts`, `test/unit/procedures.test.ts` — text only: `latam_final` -> `latam`. No behaviour change.
- Entries below that say `latam_final` are history: that schema is now called `latam`; `DB_SCHEMA` (default `latam`) stays as an optional override.

## 2026-12-22 — fieldErrorCodes next to fieldErrors in 400 responses (Feature: latam-final-switch)
**Agent:** backend-agent (B2) · **Status:** Done, live check pending (uncommitted) · **Handoffs:** H-OR-BE-013, H-DB-BE-018

### What changed
- `src/core/http/field-errors.ts` (new) — `parseDbFieldErrors` / `dbErrorToFieldHttpError`: a CA400 DETAIL `{fieldErrors, fieldErrorCodes}` becomes 400 `details { formErrors, fieldErrors, fieldErrorCodes }`, same camelCase keys; no `fieldErrorCodes` key when the DB sent none (schema `latam`). `zodFieldErrorCodes`: codes for zod errors (required, invalid_type, too_long, too_short, too_small, too_big, invalid_uuid, invalid_email, invalid_date, invalid_format, invalid_value, not_integer, unknown_field, invalid).
- `src/core/http/validate.ts` — `parse` adds `details.fieldErrorCodes`.
- `invoices.dal.ts` (`updateInvoiceFields`, `insertInvoices` create / bulk), `ccpp.dal.ts` (`saveCcpp`) use the helper; `invoices.gp-fields.ts` `parseFieldErrors` is now a wrapper.
- `openapi.ts` — `Error.details` documented, new schema `FieldErrorCode`; `shared/api-contract.json` re-exported.
- `test/unit/field-errors.test.ts` (new, 14 tests).
### Why
So the screens can translate the reason (EN / ES): the English `fieldErrors` text is unchanged, the code + params is added.

## 2026-12-22 — CCPP save: too-long values answer 400 with fieldErrors (Feature: latam-final-switch)
**Agent:** backend-agent (B2) · **Status:** Done (uncommitted) · **Handoffs:** H-OR-BE-012, H-DB-BE-017

### What changed
- `src/modules/gpp/ccpp/ccpp.dal.ts` — `saveCcpp` catches a CA400 with a JSON DETAIL and rethrows it as 400 `{ message, details: { formErrors: [], fieldErrors } }` with camelCase keys (same as the invoice details save). Before, the 400 had only the message.
- `test/unit/ccpp.test.ts` — 2 tests for it. No contract change (the 400 body shape was already documented).
### Why
On the typed `latam_final` the CCPP save raises CA400 `{"fieldErrors": {"name": "Too long (max 80 characters)"}}` for over-long values; the screen needs the field key.

## 2026-12-22 — CCPP product / status optional (Feature: latam-final-switch)
**Agent:** backend-agent · **Status:** Done (live check waits for D2's H-DB-BE-016) · **Handoffs:** H-OR-BE-011, H-FE-BE-003

### What changed
- `src/modules/gpp/ccpp/ccpp.schemas.ts` — `product` / `status` are optional and nullable (trimmed, blank -> null, same max lengths).
- `ccpp.models.ts`, `ccpp.dal.ts` — `product` / `status` typed `string | null` (input and result row).
- `src/core/docs/openapi.ts` — `CcppInput` has no required fields; `product` / `status` nullable in `CcppInput` and `CcppDetail`.
- `test/unit/ccpp.test.ts` (new); `shared/api-contract.json` re-exported.
### Why
On `latam_final` the two fields have no column, so they read back null and the screen's whole-row PUT was rejected with 400. The DB function decides: `latam` still requires them, `latam_final` does not.

## 2026-12-22 — DB_SCHEMA setting + per-app lookups (Feature: latam-final-switch)
**Agent:** backend-agent (B2) · **Status:** Done (uncommitted) · **Handoffs:** H-OR-BE-009, H-DB-BE-013

### What changed
- `src/core/config/env.ts` — new `DB_SCHEMA` (lower-case identifier, default `latam`).
- `src/core/db/procedures.ts` — `SCHEMA = env.DB_SCHEMA` (was the constant `latam`); hosted behaviour unchanged when the variable is not set.
- `.env.example` — `DB_SCHEMA` name (commented).
- `src/modules/common/lookups/*` — `GET /api/lookups?app=gpp|sjo|rospbu` (`gp` accepted); `usp_lookup_get_all` gets `p_app` only when `app` is sent.
- `src/core/docs/openapi.ts` — `app` query parameter + 400 on `/lookups`; `README.md` route row.
- `test/unit/procedures.test.ts` follows `DB_SCHEMA`; new `test/unit/lookups.test.ts`.

### Why
Run LOCAL on schema `latam_final` (Salesforce-sheet layout, D2) without changing hosted. Vendors are now per app.

### Cross-repo impact
- Frontend: optional `app` on `GET /lookups` (H-BE-FE-007). Database: `usp_lookup_get_all(p_app text DEFAULT NULL)` must exist in the target schema if `app` is sent.

### New env vars / dependencies / commands for the user
- `DB_SCHEMA` (optional, default `latam`; local: `latam_final`).

## 2026-12-18 — API points at schema `latam`; legacy mode removed (Feature: latam-rename)
**Agent:** backend-agent · **Status:** Done (code + tests; hosted restart pending) · **Handoffs:** H-PO-PB-021, H-PO-ALL-016

### What changed
- `src/core/config/env.ts` (protected; change approved by the user) — the `DB_SCHEMA` variable is removed (there is one schema, so nothing to configure). A leftover `DB_SCHEMA=...` line in an `.env` is ignored.
- `src/core/db/procedures.ts` (protected; approved) — every call is `latam.<name>`; the `legacy` mode, `DbSchemaMode`, `qualify` and the name mapping are gone.
- `src/core/db/legacy-routines.ts` — deleted (generated map for the old schemas).
- `src/core/http/error-handler.ts` (protected; approved) — comment only.
- `.env.example` — `DB_SCHEMA` lines removed. `README.md`, `CLAUDE.md`, `docs/email-inbox-plan.md`, `docs/integrations/ARCHITECTURE.md` — `latam_v3` -> `latam`, legacy-mode text removed.
- Tests: `procedures.test.ts` (legacy-mode tests removed; the routine-name scan now checks every routine the code calls passes the whitelist and builds `latam.<name>`), `workflow.test.ts`, `invoice-audit.test.ts`, `invoice-list.test.ts` (`latam_v3` -> `latam`).
- `apps.dal.ts` `db_schema` / `AppSchema` kept: it is the app key (gpp | sjo | rospbu) that builds `usp_<app>_*`, not the legacy switch. API, openapi and `shared/api-contract.json` unchanged. Older entries that say `latam_v3` are history.

### Why
The database schema `latam_v3` is renamed to `latam` (plan H-PO-ALL-016) and the single-schema layout is final; the revert switch is no longer wanted.

### Cross-repo impact
- database: schema renamed to `latam` (data kept; local + hosted). This backend only works against a database that has the `latam` schema: restart it after the database rename, not before.
- frontend: none (API unchanged).

### New env vars / dependencies / commands for the user
- Removed: `DB_SCHEMA`. If `.env` sets it, delete the line (it is ignored, nothing breaks).

### Still to do / known issues
- Hosted restart + smoke test (GP / SJO / ROSPBU lists, detail, `/apps/:appId/processes/options`, reports list) after PD's hosted rename.

---

## 2026-12-18 — GET /api/apps/:appId/processes/options (Feature: gp-list-filters)
**Agent:** backend-agent · **Status:** Done · **Handoffs:** H-PO-PB-019, H-PB-PF-013, H-PB-PO-019 · **Commit:** 7a5f867

### What changed
- `src/modules/common/apps/apps.controller.ts` — new `GET /api/apps/:appId/processes/options` (authenticate + `requireAppAccess`: any user of the app, not admin only).
- `src/modules/common/workflow/workflow.service.ts` — `listProcessOptions` / `toProcessOptions`: active processes (GP) / invoice types (SJO, ROSPBU) linked to the app as `[{ id, name }]`. `id` is `app_processes.id`, what `?processId=` of the invoice list takes. Reuses `usp_application_process_list` (`p_include_inactive = false`); no new SQL.
- `src/core/docs/openapi.ts`, `README.md` — route documented; `shared/api-contract.json` re-exported (outside this repo).
- `test/unit/process-options.test.ts` (new, 2 tests). typecheck + `tsc -p scripts` clean; `npm test` 287 pass.

### Why
The invoice-list Process dropdown showed all 13 master-data processes, 7 of them not linked to GP (0 rows). The linked list `GET /workflow/processes` is admin only.

### Cross-repo impact
- database: no change (function already existed). Hosted `latam_v3` has `p_process_id` on `usp_gpp/sjo/rospbu_invoice_list` since 71db74e, so `?processId=` answers 200 there (the 501 below no longer occurs on hosted).
- frontend: Process dropdown reads this route (cc307fd); detail pickers dcf43c3.

### New env vars / dependencies / commands for the user
- None

### Still to do / known issues
- Live check on hosted `latam_v3` done: GP 6 processes, SJO 3, ROSPBU 3 (same ids as SJO); 403 without app access, 401 without token, 404 unknown app.

---

## 2026-12-18 — DB file paths in comments and docs follow the latam_v3 layout (Feature: db-restructure)
**Agent:** backend-agent · **Status:** Done · **Handoffs:** H-PO-PB-017, H-PD-ALL-001 · **Commit:** 2e33cf4

### What changed
- `src/core/db/procedures.ts`, `src/core/http/error-handler.ts`, `src/modules/common/invoices/invoices.dal.ts` — comments point to `database/postgres/latam_v3/functions` and `database/postgres/tools/templates`.
- `docs/email-inbox-plan.md`, `docs/integrations/ARCHITECTURE.md`, `README.md` — file paths updated (flat `latam_v3/{tables,types,functions}`, `seed/seed.sql`). `deploy_schema.sql`, `reset_schema.sql`, `tests/` did not move.
- No code behaviour change; typecheck clean, `npm test` 285 pass. Old entries below are history and unchanged.

### Why
The database repo was restructured to `postgres/latam_v3/*` (flat), `seed/`, `migrations/`, `tools/` (PD map: `shared/project-details/latam-v3/DB-PATH-MAP.csv`).

### Cross-repo impact
- database: restructure commit 5284bf4; schema and function signatures unchanged, no backend action needed.

### New env vars / dependencies / commands for the user
- None

### Still to do / known issues
- `docs/integrations/OPERATIONS.md` still names `database/postgres/deploy_schema.sql` and `tests/` (paths unchanged, still valid).

---

## 2026-12-15 — API switched to the latam_v3 single schema (Feature: latam-v3)
**Agent:** backend-agent · **Status:** Done · **Handoffs:** H-PO-PB-013, H-PB-PF-012, H-PO-PB-014, H-PO-PB-015 · **Commit:** 0017d07

### What changed
- `src/core/config/env.ts`, `.env.example` — new `DB_SCHEMA` (`latam_v3` default | `legacy` revert switch).
- `src/core/db/procedures.ts` — functions are qualified by `DB_SCHEMA`; `appRoutine(app, 'x')` = `usp_<app>_x` (per-app routines `usp_gpp_*`, `usp_sjo_*`, `usp_rospbu_*`, incl. attachments).
- `src/core/db/legacy-routines.ts` (new, GENERATED from `latam-v3/BACKEND-ROUTINE-MAP.csv`, 152 entries; do not hand-edit) — maps names back to the old schemas when `DB_SCHEMA=legacy`.
- Call sites in 7 dal files (users, attachments, storage-attachment-store, invoice-views, invoices, reports, ccpp) use `appRoutine` / no schema in the name.
- `src/modules/common/invoices/invoices.field-mask.ts` — fix: the masking no longer nulls identity fields (`id`, `invoice_code`, `row_version`, `status`, ...) for GP team users (H-PO-PB-014).
- Tests: `procedures`, `field-mask`, `invoice-audit`, `workflow` updated; 280 pass. API, openapi and `shared/api-contract.json` unchanged.

### Why
LATAM_V3 rebuild: one schema `latam_v3` instead of `app` + per-app schemas.

### Cross-repo impact
- database: schema `latam_v3` and `usp_<app>_*` names (PD); parity checked in both modes on LOCAL (1,444 keys, 19 explained differences, H-PB-PO-007).
- frontend: none (API unchanged).
- ops: set `DB_SCHEMA` only to revert (`legacy`).

### New env vars / dependencies / commands for the user
- `DB_SCHEMA` (`latam_v3` default | `legacy`). Added to `.env.example` and `env.ts`.

### Still to do / known issues
- Worker, sync dry run, mailbox poll, SJO bulk and transitions were not covered by the parity run.
- `docs/integrations/ARCHITECTURE.md` was updated to the new names.

---

## 2026-12-16 — Invoice list: processId filter (Feature: gp-list-filters)
**Agent:** backend-agent · **Status:** Done · **Handoffs:** H-DB-V3-001 (latam_v3 needs p_process_id)

### What changed
- `invoices.schemas.ts`: `GET /api/apps/:appId/invoices` takes `processId` (uuid, optional; empty = every process).
- `invoices.models.ts`, `invoices.dal.ts`: `listInvoices` sends `p_process_id` only when `processId` is given; if the database function has no such parameter (SQLSTATE 42883) it answers `501 { message, details: { feature: 'processFilter' } }` instead of 500. Without `processId` the call is unchanged.
- `invoices.mapper.ts`: list items carry `process: { id, name } | null`.
- `core/docs/openapi.ts`: `processId` parameter, 501 response, `InvoiceListItem.process`.
- `test/unit/invoice-list.test.ts` (new, 5 tests). typecheck clean; `npm test` 285 pass.

### Why
GP Invoices page filters (Process, Status, search) replacing the View filter.

### Cross-repo impact
- frontend: GP list uses this endpoint; hides the Process dropdown on 501 `processFilter`.
- database: legacy `<app>.usp_invoice_list` has `p_process_id`; latam_v3 does not yet (H-DB-V3-001).

### New env vars / dependencies / commands for the user
- None

### Still to do / known issues
- Process filter answers 501 on DB_SCHEMA=latam_v3 until H-DB-V3-001 is done.

---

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
