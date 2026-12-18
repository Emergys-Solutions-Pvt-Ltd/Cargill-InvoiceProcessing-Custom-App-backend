# Cargill LATAM Invoice Workflow – REST API

Node.js + Express 5 + TypeScript API backing the screens in `../frontend`
(Login, Invoices, Invoice Detail, App Admin Configuration, Settings / User Access Management).
Data lives in PostgreSQL (Supabase), schema `app`. Scripts are in [`../database/postgres`](../database/postgres/README.md).

## API documentation (Swagger)

With the server running:

| URL | What |
|---|---|
| `http://localhost:4000/api/docs` | Swagger UI. Log in with `POST /auth/login` (or `/auth/sso`), then click **Authorize** and paste the token |
| `http://localhost:4000/api/docs/openapi.json` | OpenAPI 3 document (JSON) |
| `http://localhost:4000/api/docs/openapi.json?download=1` | Same document, downloaded as `cargill-custom-apps-openapi.json` |

`npm run openapi:export` writes the document to `openapi.json` (or a path you pass after `--`).
The spec is maintained by hand in [`src/core/docs/openapi.ts`](src/core/docs/openapi.ts); update it when a route changes.

## Setup

1. Create the database objects (see [database/postgres/README.md](../database/postgres/README.md)):
   ```bash
   export PGPASSWORD='<password>'
   psql "host=<host> port=5432 dbname=postgres user=<user> sslmode=require" -f ../database/postgres/reset_schema.sql
   psql "host=<host> port=5432 dbname=postgres user=<user> sslmode=require" -f ../database/postgres/seed/seed.sql
   ```
   Later schema changes are applied with `deploy_schema.sql`, which never drops data.
2. Configure: copy `.env.example` to `.env` and fill in the database connection and secrets.
   `.env` is git-ignored; never commit real credentials. Quote `DB_PASSWORD` if it contains `#`.
   `DB_SSL=require` encrypts the connection without verifying the certificate (Supabase's default).
   Use `verify-full` with `DB_SSL_CA` pointing at Supabase's root certificate for full verification.
3. Run:
   ```bash
   npm install
   npm run dev        # watch mode on http://localhost:4000
   npm run build && npm start
   ```

**Docker**: `docker compose up -d --build` in this folder runs the API on :4000 using `.env`
(`--profile local-db` adds a seeded local PostgreSQL; `--profile worker` adds dedicated SAP sync
workers, see [OPERATIONS.md](docs/integrations/OPERATIONS.md)). See [../README.md](../README.md) for the
full stack with the frontend.

Seeded demo logins (password `password`): `admin@cargill.com` (Admin), `GP.user@cargill.com`,
`sjo.user@cargill.com`, `rospbu.user@cargill.com`, `GP.sjo.user@cargill.com`,
`sjo.rospbu.user@cargill.com`, `user@cargill.com`. The short usernames (`admin`, `GP`, `sjo`, ...) also work,
and logins are case-insensitive.

## Project layout

```
src/
  app.ts, server.ts, worker.ts   Express app + bootstrap, dedicated sync worker (npm run worker)
  core/                     infrastructure shared by every module
    config/env.ts           zod-validated environment
    db/                     pg pool (+ DATE / NUMERIC / BIGINT parsing), callFunction() for usp_* (`usp_x`; the schema comes from DB_SCHEMA, default latam_v3)
    http/                   error handler, HttpError, request validation, pagination
    utils/                  formatting, signed file URLs
    docs/                   OpenAPI document + Swagger UI routes
  modules/                  one folder per app / logical module (index.ts registers the app extensions)
    auth/                   sign-in, JWT middleware (admin / app-access guards), users/ (User Access Management)
    common/                 shared by all apps
      apps/  app-config/    app tiles, assignable users, per-app settings and team members
      invoices/             common invoice model and flow + invoice-extensions.ts (the app plug-in point)
      attachments/          signed downloads, attachments DAL, storage/ (S3 / local, docs/STORAGE.md)
      master-data/ lookups/ Settings > Configuration lists, dropdown sources
      integrations/         Settings > SAP / OnBase API + engine/ (sync framework, see below)
    gpp/                    General Payments: ccpp/ (CCPP tab), sf-fields/ (legacy SF "GP Invoice" fields)
    sjo/                    SJO Invoice Processing: sjo-fields/ (SJO invoice fields)
    rospbu/                 ROSPBU Invoice Processing (common model for now)
scripts/                    hash-password, export-openapi, mock-sap / mock-onbase / mock-s3, S3 migration
test/                       node:test suites: unit/, integration/, e2e/ (npm test)
docs/integrations/          architecture, operations, adding a provider
storage/attachments/        local attachment files (STORAGE_PROVIDER=local, and files from before S3)
```

Every app keeps its invoices in its own tables and schema (`gpp.gpp_invoices`, `sjo.sjo_invoices`,
`rospbu.rospbu_invoices`; `AppModule.appSchema`). Invoice codes are unique per app, so invoice routes are
`/api/apps/:appId/invoices/:invoiceId...` and the invoice DAL calls `<appSchema>.usp_invoice_*`.

Every module uses the same layers (file suffix = layer):

| Layer | File | Responsibility |
|---|---|---|
| REST controller | `*.controller.ts` | routes, request parsing, HTTP status / response |
| Request validation | `*.schemas.ts` | zod schemas for bodies, queries, params |
| Business layer | `*.service.ts` | rules, access checks, orchestration; controllers and middleware call only services |
| Data access (DAL) | `*.dal.ts` | `usp_*` calls in the module's schema (app, app_auth, gpp, sjo, rospbu) and DB result -> model conversion |
| Models | `*.models.ts` | TypeScript types of the module |
| DTO mapper | `*.mapper.ts` | models -> API response shape |

Apps add their own invoice fields without the common module depending on them: each app registers an
`InvoiceAppExtension` (`modules/common/invoices/invoice-extensions.ts`) with its list / detail fields,
Create Invoice schema + columns and Invoice Details save section - see `modules/sjo/sjo.extension.ts`.
App-only routes (GPP CCPP tab) live in the app module and are mounted in `app.ts`.

## Attachment storage (S3)

Invoice files go through one service (`src/modules/common/attachments/storage`): S3 bucket (`STORAGE_PROVIDER=s3`) or local
disk, laid out as `<App>/<YYYY>/<Mon>/<file name>` (e.g. `GPP/2026/Nov/Invoice-123.pdf`), never
overwritten, registered in the app's `<app>.invoice_attachments` with bucket, key and SHA-256. Connection,
credentials (IAM role or keys), timeouts, retries and error handling live in that service.
See [docs/STORAGE.md](docs/STORAGE.md); `npm run mock:s3` for local development,
`npm run storage:migrate-to-s3` to move existing local files.

## Invoice integrations (SAP)

Settings > SAP Configuration synchronizes supplier invoices from SAP (OData V2 / V4) into General
Payments and SJO, on a schedule or on demand, through a background worker that never blocks API
requests. Credentials are encrypted (`INTEGRATION_SECRET_KEY`), every run is recorded with counters
and record-level errors, and re-runs never create duplicates.

* [Architecture & design](docs/integrations/ARCHITECTURE.md) – components, diagrams, data model, API, decisions
* [Operations](docs/integrations/OPERATIONS.md) – configuration, worker deployment, key rotation, monitoring, tests
* [OnBase](docs/integrations/ONBASE.md) – Settings > OnBase Configuration: Hyland OnBase documents + keywords + PDF
* [Adding a provider](docs/integrations/ADDING_A_PROVIDER.md) – plug in another ERP / invoice source
* `npm run mock:sap` – local mock SAP service (OAuth `mock-client` / `mock-secret`) for development
* `npm run mock:onbase` – local mock Hyland OnBase (IdP + API Server) for development

## Data access

All data access goes through the `usp_*` PostgreSQL functions of the single schema `latam_v3` (database repo, branch latam-v3);
the only inline SQL is the `SELECT 1` health check and the actor `set_config`.
`callFunction('usp_user_list', { p_search: 'x', p_page: 1 })` runs
`SELECT * FROM latam_v3.usp_user_list(p_search => $1, p_page => $2)` with bound parameters. Function and
argument names are checked against a whitelist pattern (`^usp_[a-z0-9_]+$`, no schema in the name). Per-app routines carry the app:
`appRoutine('gpp', 'invoice_list')` = `usp_gpp_invoice_list` (app key = `appSchema`: gpp | sjo | rospbu).

**`DB_SCHEMA`** (env, `latam_v3` default | `legacy`): `legacy` is the revert switch to the old schemas (app, app_auth, gpp, sjo, rospbu, "LATAM_V2").
Each routine name is mapped back to its old call through `src/core/db/legacy-routines.ts` (generated from `shared/project-details/latam-v3/BACKEND-ROUTINE-MAP.csv`);
no code change, restart the API. The old schemas stay in the database untouched.

- ID and code lists are passed as PostgreSQL arrays. Bulk invoices go as a JSON array whose keys match
  `app.udt_invoice_input` (`udtInvoiceInput()` in `db/procedures.ts`).
- Each row has the shape of an `app.udt_*_result` type, and the repositories map its snake_case columns
  to camelCase. List functions put the paging columns on every row (`toPageMeta()`).
- Business rules such as duplicate ids, the daily invoice limit, unknown apps or teams, and taken
  emails are enforced once, inside the functions.

Function errors become HTTP responses in `middleware/errorHandler.ts`:

| SQLSTATE | HTTP |
|---|---|
| `CA400` (raised by functions) | 400 Bad Request |
| `CA404` | 404 Not Found |
| `CA409` | 409 Conflict |
| `23505` unique violation | 409 |
| `23502` / `23503` / `23514`, `22P02` … | 400 |

After changing a function or type, re-run `deploy_schema.sql`. If a column changes, update the
matching `*Result` interface in the repository and the OpenAPI schema.

## Access model

- `applications` (`GP`, `sjo`, `rospbu`) carry permissions; users are assigned to them via `user_applications`.
- `app_modules` maps every UI route slug (`/app/:appId`, e.g. `gp-tool`, `sjo-index-processing`) to its application.
- Admins can access every app plus the Settings and Admin Config endpoints.

## Microsoft Entra ID sign-in (SSO) and sessions

1. **Entra ID app registrations** (one tenant):
   - **API** - *Expose an API*: Application ID URI `api://<API client id>`, delegated scope `access_as_user`.
     Manifest `requestedAccessTokenVersion: 2` is recommended (v1 tokens are accepted too).
   - **SPA** (can be the same registration) - platform *Single-page application*, redirect URI `https://<host>/login`
     (and `http://localhost:5173/login` for development); *API permissions*: the API's `access_as_user` (grant admin consent).
2. **Backend `.env`**: `AZURE_AD_ENABLED=true`, `AZURE_AD_TENANT_ID`, `AZURE_AD_CLIENT_ID` (API), `AZURE_AD_REQUIRED_SCOPE=access_as_user`.
   No client secret is needed: tokens are validated with the tenant's public signing keys
   (`https://login.microsoftonline.com/<tenant>/discovery/v2.0/keys`, so the API needs outbound HTTPS to it).
3. **Frontend build** (`VITE_MSAL_*`, see the frontend `.env.example`).
4. **Users**: add each person in Settings > Users with authProvider **AD** and their Entra sign-in email. Unknown,
   LOCAL or suspended accounts get 403. Roles and app access come from this application, not from Entra.

Flow: MSAL signs in -> access token for the API -> `POST /auth/sso` validates it (signature, issuer, tenant,
audience, expiry, `scp`) -> the API issues its own token (HS256, `sid` = server-side session).

Sessions: every app token belongs to a server-side session. `POST /auth/logout` ends it (the token is rejected at once);
a session without API calls for `SESSION_IDLE_TIMEOUT_MINUTES` (default 30) ends too, and `JWT_EXPIRES_IN` caps its lifetime.
Sessions live in the API's memory: a restart signs everyone out, and with more than one API replica use sticky
sessions or move the store to the database / Redis. `AUTH_PASSWORD_LOGIN_ENABLED=false` turns off password sign-in.

## Endpoints (all under `/api`)

The full contract, with request and response schemas, is in Swagger at `/api/docs`. Summary:

| Method | Path | Screen | Notes |
|---|---|---|---|
| GET | `/health` | – | DB connectivity |
| GET | `/docs`, `/docs/openapi.json` | – | Swagger UI / OpenAPI JSON (`?download=1`) |
| GET | `/auth/options` | – (public) | `{ passwordLoginEnabled, ssoEnabled, sessionIdleTimeoutMinutes }` for the login page |
| POST | `/auth/login` | Login | `{ username, password }` → user + `token` (LOCAL users; `isAD: true` → 400, use `/auth/sso`) |
| POST | `/auth/sso` | Microsoft sign-in | `{ accessToken }` (Entra ID token from MSAL) → user + `token`; see "Microsoft Entra ID sign-in" |
| POST | `/auth/logout` | Sign out | Ends the session: the token is rejected from now on |
| GET | `/auth/me` | – | Current user (counts as activity for the idle timeout) |
| GET | `/auth/me/preferences` | – | UI preferences `{ language?, defaultViews?: { <appId>: viewId } }` |
| PUT | `/auth/me/preferences` | `{ language?, defaultViews? }` | Change some preferences (a null view forgets it) |
| GET | `/apps` | Dashboard / menu | Apps the user may open |
| GET | `/app-modules` | "Target application" dropdowns (admin) | Active modules of active applications: `[{ slug, name, applicationCode }]` |
| GET | `/apps/:appId/invoices` | Invoices | `search`, `status` (`ALL`/Pending/…), `page`, `limit` |
| POST | `/apps/:appId/invoices` | Create Invoice modal | Creates missing vendor (by CUIT) / station |
| POST | `/apps/:appId/invoices/bulk` | Bulk Upload modal | `{ invoices: [...] }` (max 500, all or nothing) |
| GET | `/apps/:appId/invoices/:invoiceId` | Invoice Detail | Header, `attachments`, `lineItems` + app fields (GPP `ccpps`, `sfFields`; SJO `sjoFields`) |
| GET | `/apps/:appId/invoices/:invoiceId/attachments` | Invoice Detail | Attachment list |
| GET | `/apps/:appId/invoices/:invoiceId/pdf-attachment` | PDF preview | Primary PDF metadata |
| PATCH | `/apps/:appId/invoices/:invoiceId/status` | – | **Deprecated** shim over the status engine: `{ status, expectedVersion? }`; 400 when the user's role / team / status does not allow it |
| GET | `/apps/:appId/invoices/:invoiceId/audit-history` | Invoice Details "Audit History" | `{ data: [{ id, action, changedAt, user, changes: [{ field, oldValue, newValue }] }] }`, newest first; user null = system |
| PUT | `/apps/:appId/invoices/:invoiceId/details` | Invoice Details "Save" | **GP: a patch** of 46 whitelisted camelCase keys (`invoices.gp-fields.ts`), **SJO: a patch** of 25 (`invoices.sjo-fields.ts`, `sjo.usp_invoice_update_fields`; the old `sjoFields` section is gone), **ROSPBU: a patch** of 48 (`invoices.rospbu-fields.ts`, `rospbu.usp_invoice_update_fields`; the old ROSPBU body `{ processId, originCityId, destinationCityId, claimNumber, additionalInfo }` is gone), only keys sent change, optional `expectedVersion`; the database checks field access (Admin passes), REQUIRED and values: 400 `details.fieldErrors`, 409 stale |
| POST | `/apps/:appId/invoices/:invoiceId/send-to-previous-team` | Invoice Details | **Deprecated** shim over the status engine: runs the user's PREVIOUS_TEAM option; 400 when there is none |
| GET | `/apps/:appId/invoices/:invoiceId/workflow-options` | Status drop-down | `{ status, rowVersion, options: [{ transitionId, actionKind, actingRole, toStatus, toStatusName, toStage, nextTeamId, nextTeamName, guardCodes, requiresAssigneeRole, isCurrent }] }` for the signed-in user |
| POST | `/apps/:appId/invoices/:invoiceId/transitions` | Status change | `{ transitionId \| toStatus, expectedVersion, payload? }`; the only way to move an invoice; 400 not allowed / value missing, 409 stale version |
| GET | `/apps/:appId/invoices/:invoiceId/field-access` | Invoice Details | `screen` → `{ screen, admin, fields: [{ fieldKey (column, snake_case), access, isDefault }] }` (EDITABLE / READ_ONLY / HIDDEN / REQUIRED; GP and SJO invoice_details list every field, default HIDDEN = do not draw; `fieldKey` is the snake_case column for both: the screen camelCases it to get the save key); Admin = all listed EDITABLE, `admin: true` |
| GET | `/apps/:appId/invoices/:invoiceId/status-history` | Invoice Details | `{ data: [...] }` every status / stage / team move, oldest first |
| PUT | `/apps/:appId/invoices/:invoiceId/assignees/:roleCode` | Assign | `{ userId \| null }` (admin, or a non-ANY_USER role that holds the invoice; else 400) |
| GET | `/apps/:appId/workflow/settings` | Workflow admin | `{ accessVersion, alwaysOfferCurrentStatus }` |
| GET/POST/PUT/DELETE | `/apps/:appId/workflow/{teams,roles,states,transitions,field-access}` | Workflow admin (admin) | list / add / update `/:id` / deactivate `/:id`; transitions and field-access are paged; `members` = GET (paged), POST, DELETE `/:id`; `processes` = GET, POST, PUT `/:id` `{ isActive }`, DELETE `/:id`; `audit` = GET (paged). See the OpenAPI document |
| POST | `/apps/:appId/invoices/:invoiceId/attachments?fileName=x.pdf` | PDF viewer upload icon | Raw PDF body (`Content-Type: application/pdf`, max 20 MB), stored by the attachment storage service (S3 or local) under `<App>/<YYYY>/<Mon>/<file name>`; becomes the primary PDF unless `primary=false` |
| GET | `/apps/:appId/users` | Invoice Details "Assigned User" | Active users granted the app, plus admins |
| GET | `/apps/:appId/processes/options` | Invoice list "Process" filter | Active processes / invoice types linked to the app, `[{ id, name }]`; any user of the app |
| GET | `/files/attachments/:app/:id?expires&sig` | PDF preview / download | Signed, short-lived URL (works in `<iframe>`); `&download=1` forces download |
| GET | `/apps/:appId/mailbox-emails` | Inbox | Emails of the application's mailboxes, newest first: `status` (New/Processed/Ignored/Failed, omitted = all), `mailboxId`, `search` (subject, sender), `page`, `limit` (default 10, max 100) |
| GET | `/apps/:appId/mailbox-emails/:emailId` | Inbox email detail | + `to[]`, `cc[]`, plain-text `body`, `attachments[{ id, fileName, size, url }]` (signed URLs); 404 for another application's email |
| PATCH | `/apps/:appId/mailbox-emails/:emailId/status` | Inbox "Ignore" / "Move back to New" | `{ status: 'New' \| 'Ignored', note? }` (note ≤ 1000); 409 when linked to an invoice, or New on a Failed email |
| GET | `/apps/:appId/mailboxes` | Inbox mailbox filter | `[{ id, address, folder, moduleSlug, moduleName }]` of the application |
| GET | `/files/mailbox-attachments/:id?expires&sig` | Inbox PDF preview / download | Signed, short-lived URL for a PDF received by email; invoice links can't open it (and vice versa) |
| GET | `/apps/:appId/config` | Admin Config (admin) | `team`, `search`, `page`, `limit` → settings, teams, members |
| PUT | `/apps/:appId/config/settings` | Admin Config "Save Changes" | `{ enableNotifications, maxInvoicesLimit }` |
| POST | `/apps/:appId/config/members` | Add Member | `{ name, email, alias?, team }` |
| DELETE | `/apps/:appId/config/members` | Remove Selected | `{ ids: [] }` |
| GET | `/apps/:appId/invoice-views` | Invoice list View filter options | → `{ data: [view] }` (built-in "All Invoices" first, id null; own; public) |
| POST | `/apps/:appId/invoice-views` | New View | `{ name, isPublic?, definition (columns, filters, show, time frame, sort) }` |
| PUT | `/apps/:appId/invoice-views/:viewId` | Edit View (creator only) | same body |
| DELETE | `/apps/:appId/invoice-views/:viewId` | Delete View (creator only) | |
| POST | `/apps/:appId/invoice-views/run` | Invoice list page through a view | `{ viewId?, search?, sortBy?, sortDir?, page?, limit? }` → run (`columns`, `data`, paging) |
| GET | `/apps/:appId/reports` | Reports list (own, public, folders) | `search`, `ownership`, `type`, `folderId`, `page`, `limit` → paged reports (`folderId`, `folderName`, `canEdit`) |
| POST | `/apps/:appId/reports` | Builder Save (new) / Save As | `{ name, description?, isPublic?, reportType (invoices\|invoice-history\|gp-po-lines\|gp-po-imputation), definition (v2), folderId? }` |
| GET | `/apps/:appId/reports/entries` | The app's "Report" button choices (Malt rule in the DB) | `{ data: [{ key, label, kind, reportId, reportName, folderId }] }` |
| GET | `/apps/:appId/reports/ranges` | Time frame ranges (`lang` en\|es) (68, fiscal incl.; from / to for the user's week start) | `{ data: [{ key, label, needsN, fixedN, needsDates, group, from, to }] }` |
| GET | `/apps/:appId/reports/options` | Run-page lists of a kind: Date Field, Range, Show, Format, Summarize by, summaries, week start; labels in `lang` (en\|es, default the user's language) | `type`, `lang` → `{ data: { dateFields, ranges, showOptions, groupFields, summaryFields, weekStart, fiscalYearStartMonth } }` |
| GET / PUT | `/apps/:appId/reports/settings[/:key]` | Report settings (fiscal year start, week starts); PUT Admin | `{ value }` |
| GET / POST | `/apps/:appId/reports/folders` | Folders / new folder (Admin) | `{ name, description?, sortOrder?, shares? }` |
| PUT / DELETE | `/apps/:appId/reports/folders/:folderId` | Rename, re-share / delete an empty folder (Admin) | |
| GET | `/apps/:appId/reports/fields` | Builder Fields panel | `type` (4 kinds) → `{ data: [{ key, label, type, group }] }` |
| POST | `/apps/:appId/reports/preview` | Builder Preview (unsaved) | `{ reportType, definition, overrides?, page?, limit? }` → run |
| GET | `/apps/:appId/reports/:reportId` | Report details (records the view) | report |
| PUT | `/apps/:appId/reports/:reportId` | Save (creator, Admin or folder editor); `folderId` moves it | `{ name, description?, isPublic?, definition, folderId? }` |
| DELETE | `/apps/:appId/reports/:reportId` | Delete (same rights) | |
| POST | `/apps/:appId/reports/:reportId/run` | Results, one page, with groups / summaries | `{ overrides? (unsaved run-page changes), definition?, page?, limit? }` → `{ columns, data, groupings, groupHeaders, grandTotal, options, totalItems, ... }` |
| POST | `/apps/:appId/reports/:reportId/export` | Export Details, all rows | `{ format (csv\|xlsx), overrides?, definition? }` → file (≤ 200,000 rows) |
| PUT | `/apps/:appId/reports/:reportId/subscription` | Subscribe / Unsubscribe | `{ subscribed }` |
| GET | `/users` | Settings / UAM (admin) | `search`, `appFilter`, `roleFilter`, `page`, `limit` |
| GET | `/users/:id` | Settings | |
| POST | `/users` | Add User modal | `{ name, email, role, assignedApps, authProvider?, password? }` (AD users by default) |
| PUT | `/users/:id` | Settings | `{ name?, role?, status?, assignedApps? }` |
| PATCH | `/users/:id/status` | Activate / Suspend toggle | `{ status? }`; omitting it flips the current status |
| DELETE | `/users/:id` | Settings > Users "Delete" | Keeps their invoices / team history; you cannot delete yourself |
| GET | `/lookups` | Create / Bulk modals, status filter | vendors, stations, teams, `statuses: [{ code, name, color }]` |
| GET | `/master-data/entities` | Settings > Configuration tabs | Lists and their form rules |
| GET | `/master-data/:entity` | Configuration grid (admin) | `search`, `parentId`, `includeInactive`, `page`, `limit` |
| GET | `/master-data/:entity/options` | Dropdowns (any user) | Active items, optional `parentId` |
| POST / PUT / DELETE | `/master-data/:entity[/:id]` | Configuration add / edit / delete (admin) | 409 when deleting an item still in use |

`:entity` is one of `countries`, `states`, `cities`, `business-units`, `teams`, `statuses`, `processes`.
Invoice `status` values are the codes configured under Statuses.

| GET | `/integrations/providers` | SAP Configuration (admin) | Providers, auth methods, mapping fields, GP / SJO templates |
| GET / POST | `/integrations` | SAP Configuration list / create | Credentials optional on create (encrypted, never returned) |
| GET / PUT / DELETE | `/integrations/:id` | Integration tabs | PUT needs `version` (409 on concurrent edits) |
| PUT | `/integrations/:id/credentials` | Authentication tab | Write-only secret rotation |
| POST | `/integrations/test-connection`, `/integrations/:id/test-connection` | Test connection | Auth, `$metadata`, field check, mapped sample record |
| POST | `/integrations/:id/sync` | Sync now | 202; 409 while a job is queued / running |
| GET | `/integrations/:id/summary`, `/jobs`, `/jobs/:jobId`, `/jobs/:jobId/errors` | Dashboard & History | KPIs, history filters, job details, paged errors |
| POST | `/integrations/:id/jobs/:jobId/retry`, `/cancel` | Dashboard | Retry failed jobs / stop a running one |
| POST | `/integrations/:id/profiles/:profileId/reset-cursor` | Extraction tab | Full re-sync of one profile |
| GET | `/mailboxes` | Settings > Email Configuration > Email Registration (admin) | `search`, `page`, `limit` (default 10, max 100); ordered by address, folder |
| POST | `/mailboxes` | Email Registration "Add" | `{ address, folder?, moduleSlug, isActive? }` (folder `inbox` by default); 409 on a duplicate address + folder |
| PUT | `/mailboxes/:id` | Email Registration edit / Active toggle | Full replace `{ address, folder, moduleSlug, isActive }`; an address / folder change restarts reading from the start |
| DELETE | `/mailboxes/:id` | Email Registration "Delete" | 409 once the mailbox has received emails (set it to Inactive instead) |

`maxInvoicesLimit` is enforced as a per-module daily cap on manual invoice creation (Create / Bulk
Upload); SAP synchronization is not limited by it.

### Loading saved report definitions

`npm run reports:import -- [--dry-run] [--dir <folder>] [--app GP] [--folder "GP Reports"] [--owner admin] [--skip-existing] [--private]` creates / updates saved reports from
`../shared/project-details/report-defs-gp/*.json` through the reports service (same validation and database functions as the UI; no SQL), owned by an Admin user, in the report folder.
Reports are public (visible to every user of the module, like the Salesforce folders shared View with everyone; `--private` opts out). Re-runnable (found by name; updated when the definition or visibility differs; `--skip-existing` keeps definitions but still fixes visibility / folder). A title used twice becomes `<name> (2)`. `--dry-run` validates every file (schema + a 1-row run) and writes nothing.
Reports belong to one app module: `--app` is the module slug the UI uses (default `GP`, "General Payments"; `gp-tool` / `gpp` are other modules with their own reports).
It uses the DB_* variables of the API: run it against a LOCAL database only.

## Frontend

The frontend calls `/api/...` and Vite proxies it to `http://localhost:4000`
(override with `VITE_API_PROXY_TARGET`; see `frontend/vite.config.js`).
