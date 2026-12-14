# Backend repo rules (Node.js · TypeScript · Express 5)

Also follow the workspace rules in `../CLAUDE.md`. Owner agent: backend-agent (`BE`).

## What this repo is
REST API (`src/server.ts`) + background sync worker (`src/worker.ts`). TypeScript, ESM (NodeNext, ES2022, strict).
Node >=20 (Docker uses 22). Raw `pg`, no ORM. zod validation. JWT auth. Swagger at `/api/docs`.

## Layout
- `src/core/` — `config` (env, zod), `db` (pool, `callFunction`), `http` (error handler, `HttpError`, validate, pagination), `docs` (OpenAPI), `utils`, `types`
- `src/modules/auth/` (login, JWT middleware, `users/`)
- `src/modules/common/` — `apps`, `app-config`, `invoices`, `attachments` (+`storage/`), `lookups`, `master-data`, `reports`, `invoice-views` (invoice list View filter; reuses the report run),
  `integrations` (+`engine/` SAP OData, OnBase, sync jobs), `mailbox` (email poller; `mailboxes.*` = `/api/mailboxes` registration API)
- `src/modules/gpp/` (`ccpp/`, `sf-fields/`), `sjo/` (`sjo-fields/`), `rospbu/`
- `test/` — `unit/`, `integration/`, `e2e/`, `support/` (hand-written fakes)
- `docs/` — `STORAGE.md`, `email-inbox-plan.md`, `integrations/*`

## Layers (every module)
`<name>.controller.ts` → `<name>.service.ts` → `<name>.dal.ts`; `<name>.mapper.ts` (API DTOs);
`<name>.models.ts`; `<name>.schemas.ts` (zod); app extensions `<app>.extension.ts`.

## Naming
- Files kebab-case + layer suffix: `users.controller.ts`, `sjo-fields.schemas.ts`, tests `test/unit/<name>.test.ts`.
- camelCase functions/variables; PascalCase classes/types; UPPER_SNAKE constants.

## Data access
- Only `callFunction` / `callFunctionSingle` (`src/core/db/procedures.ts`) calling `usp_*` with named parameters. No schema in the name:
  `DB_SCHEMA` (default `latam_v3`, the single schema) qualifies it; per-app routines use `appRoutine(appKey, 'invoice_list')` = `usp_gpp_invoice_list`.
  `DB_SCHEMA=legacy` maps back to the old schemas (`legacy-routines.ts`, generated; revert switch).
  No inline SQL. Business rules live in the DB functions.
- In each `*.dal.ts`: private `*Result` interfaces (snake_case) + `toX` mappers → camelCase.
- After a DB function/type change: update the `*Result` interface and mapper.
- Need a function that doesn't exist → handoff `H-BE-DB-nnn`.

## API conventions
- `/api/<resource>`, no versioning, kebab-case, plural; app-scoped `/api/apps/:appId/...` (`:appId` = module slug, e.g. `gp-tool`).
- JSON camelCase. Paged: `{ data, totalItems, totalPages, page, limit }`. Writes: `{ message, data }`.
- Errors: `HttpError` → `{ message, details }`; zod → `{ message: "Validation failed", details: { formErrors, fieldErrors } }`;
  DB `CA400/404/409` → 400/404/409; `23505` → 409; 500 → `{ message: "Internal server error" }`.
- Middlewares: `authenticate`, `requireAdmin`, `requireAppAccess`.
- **Every route change updates `src/core/docs/openapi.ts` / `openapi.integrations.ts` in the same task** (the frontend's contract),
  and the README if the route is listed there.

## Protected
- Never read/edit: `.env`, `storage/attachments/` (real invoice PDFs), `AzuriteConfig`, `__azurite_db_table__.json`, `certs/`.
- Propose explicitly before editing: `src/core/config/env.ts`, `src/core/db/procedures.ts` (whitelist),
  `src/core/http/error-handler.ts`, `src/modules/auth/auth.middleware.ts`, `src/modules/auth/entra-token.ts`,
  `.../integrations/engine/core/secrets/secret-store.ts`, `.../integrations/engine/core/url-policy.ts`.
- New env variable → add the NAME to `.env.example` and the zod schema in `env.ts`; list it in the changelog.

## Do not run without approval
`npm run dev`, `npm start`, `npm run worker`, `docker compose …` (connect to shared Supabase, can start SAP/mailbox jobs);
`npm run test:db`; e2e with `E2E_API_URL`; `npm run storage:migrate-to-s3` (use `--dry-run` first);
`scripts/run-mailbox-poll.ts`, `try-*.ts`, `check-graph-access.ts` (live Graph / Supabase / storage).
Never enable `MAILBOX_POLLING_ENABLED` or `SYNC_WORKER_ENABLED`. Prefer `npm run mock:sap|mock:onbase|mock:s3`.

## Checks before "done"
`npm run typecheck` · `npx tsc --noEmit -p scripts` · `npm test` (212 tests passing as of 2026-12-10; no network, no DB).

## Known issues (don't "fix" without a task)
README: error handler path wrong. (The attachment upload route
`POST /api/apps/:appId/invoices/:invoiceId/attachments` does exist: `invoices.controller.ts`, mounted via `apps.controller.ts`
- H-FE-BE-002 was rejected.) `docker-compose.yml` and `test:db` use `../database/...` but the folder is
`../Cargill-InvoiceProcessing-Custom-App-database`. CCPP has no DELETE. `scripts/try-graph-token.ts` prints the full token.
Mailbox registration API exists (`/api/mailboxes`, `mailbox/mailboxes.*.ts`); the Graph connection settings API is parked (D-011). Graph `Mail.Read` revoked (gap G1). Sessions (`auth/session-store.ts`) are in memory: one API replica only.
Don't commit `storage/`, Azurite files or `Feature documents/`.
