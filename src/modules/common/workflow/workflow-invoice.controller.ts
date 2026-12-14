import { Router } from 'express';
import { parse } from '../../../core/http/validate.js';
import { loadInvoice } from '../invoices/invoices.controller.js';
import { toFieldAccessDto, toHistoryDto, toOptionsDto, toTransitionDto } from './workflow.mapper.js';
import { assigneeBody, fieldAccessQuery, roleCodeParam, transitionBody } from './workflow.schemas.js';
import * as service from './workflow.service.js';

// REST controller - mounted at /api/apps/:appId/invoices (routes /:invoiceId/...; requireAppAccess has resolved the app).
// The invoice is addressed by its code; the acting user is always the signed-in user (JWT), never a body field.
// Every rule (role, team, status, guards, version) is enforced by the database engine, not here.
const router = Router();

/** GET /:invoiceId/workflow-options - what the signed-in user may do with the invoice now; rowVersion is what a move must quote */
router.get('/:invoiceId/workflow-options', async (req, res) => {
  const { appModule, invoice } = await loadInvoice(req, res);
  const { status, rowVersion, options } = await service.getInvoiceOptions(appModule, invoice, req.user!.id);
  res.json(toOptionsDto(status, rowVersion, options));
});

/**
 * POST /:invoiceId/transitions  { transitionId | toStatus, expectedVersion, payload? }
 * 400 = not allowed for this user / guard or assignee missing, 404 = not found, 409 = the invoice changed (reload).
 */
router.post('/:invoiceId/transitions', async (req, res) => {
  const { appModule, invoice } = await loadInvoice(req, res);
  const body = parse(transitionBody, req.body);
  const result = await service.moveInvoice(appModule, invoice, req.user!.id, body);
  res.json({ message: 'Invoice status updated', data: toTransitionDto(result) });
});

/**
 * GET /:invoiceId/field-access?screen=invoice_details - `{ screen, admin, fields: [{ fieldKey, access, isDefault }] }`
 * access = EDITABLE | READ_ONLY | HIDDEN | REQUIRED per field for the signed-in user. GP invoice_details lists every catalog field (108);
 * a row with isDefault true got the screen default HIDDEN (do not draw it). Other screens default to READ_ONLY (a field not listed = READ_ONLY).
 * The app role Admin passes everything: every listed field is EDITABLE and `admin` is true.
 */
router.get('/:invoiceId/field-access', async (req, res) => {
  const { appModule, invoice } = await loadInvoice(req, res);
  const { screen } = parse(fieldAccessQuery, req.query);
  const isAdmin = req.user!.role === 'Admin';
  res.json(toFieldAccessDto(screen, await service.getInvoiceFieldAccess(appModule, invoice, req.user!.id, screen), isAdmin));
});

/** GET /:invoiceId/status-history - every status / stage / team move, oldest first */
router.get('/:invoiceId/status-history', async (req, res) => {
  const { appModule, invoice } = await loadInvoice(req, res);
  res.json({ data: (await service.getInvoiceStatusHistory(appModule, invoice)).map(toHistoryDto) });
});

/**
 * PUT /:invoiceId/assignees/:roleCode  { userId | null } - sets or clears Coding User / Approval User / BU User / assigned user.
 * Any app user may call it; the database checks the actor (an admin, or a non-ANY_USER role that holds the invoice now)
 * and refuses others with CA400 (returned as 400 unchanged).
 */
router.put('/:invoiceId/assignees/:roleCode', async (req, res) => {
  const { appModule, invoice } = await loadInvoice(req, res);
  const { roleCode } = parse(roleCodeParam, req.params);
  const { userId } = parse(assigneeBody, req.body);
  await service.setInvoiceAssignee(appModule, invoice, roleCode, userId, req.user!.id);
  res.json({ message: userId === null ? 'Assignee cleared' : 'Assignee saved' });
});

export default router;
