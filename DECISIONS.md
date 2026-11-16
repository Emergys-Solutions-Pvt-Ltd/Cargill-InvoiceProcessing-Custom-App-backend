# Decisions — Cargill-InvoiceProcessing-Custom-App-backend

Decisions that affect only this repo. Cross-repo decisions: `../DECISIONS.md`.
Newest on top. Never delete; mark replaced ones `Superseded by D-BE-xxx`.

## Template
```markdown
### D-BE-000 — YYYY-MM-DD — Short title
- Decided by: user | inferred from code (confirm)
- Decision:
- Why:
- Rejected alternatives:
```

---

### D-BE-005 — 2026-11-05 — Inbox API implementation details
- Decided by: backend-agent within the approved D-023 (confirm)
- Decision:
  - Files: `src/modules/common/mailbox/mailbox-emails.*.ts`; poller and `mailboxes.*` files untouched. OpenAPI tag `Inbox` (not `Mailboxes`, which is the admin registration tag).
  - Signed mailbox links: HMAC input `mailbox|<id>|<expires>`; invoice input unchanged `<appSchema>:<id>:<expires>`. The mailbox input has no ':' so the two can never collide, even for an app named `mailbox`.
  - Attachment `size` is the display string ('245 KB'), same as invoice attachments (`formatSize`), not raw bytes.
  - An empty `status` / `mailboxId` query value means "all" (same as omitted).
  - PATCH note is trimmed; empty → null.
- Why: consistency with the invoice attachment DTO and the existing UI (`SourceEmailPreview.jsx` renders `size` as text); separation of link kinds is structural, not just a check.
- Rejected alternatives: `mailbox:<id>:<expires>` (same shape as an invoice input with appSchema 'mailbox'); `size` in bytes.

### D-BE-004 — 2026-11-04 — Mailbox settings API lives next to the poller, in separate files
- Decided by: user (approved backend proposal, email-configuration; parent D-011, D-012, D-015, D-016)
- Decision: `/api/mailboxes` is `src/modules/common/mailbox/mailboxes.{controller,service,dal,mapper,models,schemas}.ts`.
  The poller files (`mailbox.dal.ts`, `mailbox.models.ts`, `mailbox-poller.ts`, `mailbox/index.ts`, `graph/*`) are not shared
  with it, so the settings types never carry `deltaLink`. `/api/app-modules` is `apps/app-modules.controller.ts`.
  The `moduleSlug` pre-check uses `findModuleBySlug` and is skipped on update when the slug is unchanged (D-016).
- Why: keeps the Graph cursor out of every API type and leaves the tested poller untouched.
- Rejected alternatives: extending the poller's `Mailbox` / `mailbox.dal.ts` (would expose or couple `delta_link`).

### D-BE-003 — existing — OpenAPI spec is hand-maintained
- Decided by: inferred from README (confirm)
- Decision: `src/core/docs/openapi.ts` is updated in the same change as any route; it is the frontend's contract.

### D-BE-002 — existing — Tests use hand-written fakes
- Decided by: inferred from code (confirm)
- Decision: `node:test` + `node:assert/strict`, fakes in `test/support/`; unit/integration tests use no network and no DB.

### D-BE-001 — existing — Module layers
- Decided by: inferred from README (confirm)
- Decision: controller → service → dal, plus mapper (DTO), models, schemas (zod) in every module.
