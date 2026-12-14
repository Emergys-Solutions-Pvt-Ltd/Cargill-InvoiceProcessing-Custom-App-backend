import express, { Router, type Request, type Response } from 'express';
import { parse } from '../../../core/http/validate.js';
import { HttpError } from '../../../core/http/http-error.js';
import { signedAttachmentUrl } from '../../../core/utils/file-url.js';
import { toIsoDateTime } from '../../../core/utils/format.js';
import type { AppModule } from '../apps/apps.models.js';
import { toAttachment } from '../attachments/attachments.mapper.js';
import { toInvoiceAuditEvent, toInvoiceDetail } from './invoices.mapper.js';
import { getInvoiceFieldAccess, legacySendToPreviousTeam, legacyChangeStatus } from '../workflow/workflow.service.js';
import { hiddenFieldKeys, maskHiddenFields } from './invoices.field-mask.js';
import { legacyStatusBody } from '../workflow/workflow.schemas.js';
import { attachmentUploadQuery, invoiceCodeParam } from './invoices.schemas.js';
import {
  getAppInvoice,
  getInvoiceAuditHistory,
  invoiceDetailsSchema,
  saveInvoiceDetails,
  uploadInvoicePdf,
} from './invoices.service.js';

// REST controller - one invoice of an app, mounted at /api/apps/:appId/invoices (routes /:invoiceId...;
// requireAppAccess has resolved res.locals.appModule). App modules add their own sub-routes (GPP /:invoiceId/ccpp).
const router = Router();

/** The route's app module and the invoice (in that app's tables). */
export const loadInvoice = async (req: Request, res: Response) => {
  const appModule = res.locals.appModule as AppModule;
  const detail = await getAppInvoice(appModule, parse(invoiceCodeParam, req.params).invoiceId);
  return { appModule, ...detail };
};

/** GET /api/apps/:appId/invoices/:invoiceId/pdf-attachment - primary PDF metadata */
router.get('/:invoiceId/pdf-attachment', async (req, res) => {
  const { invoice, attachments } = await loadInvoice(req, res);
  const pdf = attachments.find((a) => a.id === invoice.pdfAttachmentId);
  if (!pdf) throw HttpError.notFound('Invoice has no PDF attachment');
  res.json({
    invoiceId: invoice.invoiceCode,
    appId: invoice.moduleSlug,
    pdfFileName: pdf.fileName,
    pdfUrl: signedAttachmentUrl(pdf.appSchema, pdf.id),
    pdfTitle: pdf.title,
    mimetype: pdf.mimeType,
    uploadedAt: toIsoDateTime(pdf.uploadedAt),
  });
});

/** GET /api/apps/:appId/invoices/:invoiceId/attachments */
router.get('/:invoiceId/attachments', async (req, res) => {
  const { attachments } = await loadInvoice(req, res);
  res.json(attachments.map(toAttachment));
});

/** GET /api/apps/:appId/invoices/:invoiceId/audit-history - Audit History tab: created / updated / deleted events, newest first */
router.get('/:invoiceId/audit-history', async (req, res) => {
  const appModule = res.locals.appModule as AppModule;
  const { invoiceId } = parse(invoiceCodeParam, req.params);
  const events = await getInvoiceAuditHistory(appModule.appSchema, invoiceId);
  res.json({ data: events.map(toInvoiceAuditEvent) });
});

/**
 * PATCH /api/apps/:appId/invoices/:invoiceId/status  { status, expectedVersion? }
 * DEPRECATED - use POST .../transitions. A shim over the workflow engine: the move is checked like any other
 * (role, team, status, guards); without expectedVersion the current version is quoted (no lost-update check).
 */
router.patch('/:invoiceId/status', async (req, res) => {
  const { appModule, invoice } = await loadInvoice(req, res);
  const { status, expectedVersion } = parse(legacyStatusBody, req.body);
  const result = await legacyChangeStatus(appModule, invoice, req.user!.id, status, expectedVersion);
  res.set('Deprecation', 'true');
  res.json({ message: 'Invoice status updated', data: { id: invoice.invoiceCode, status: result.status, rowVersion: result.rowVersion } });
});

/**
 * The invoice detail as the signed-in user may see it: values of catalog fields the database resolves to HIDDEN for this user
 * (same call as GET .../field-access, screen invoice_details) are null; Admin and apps without a field-access catalog are unchanged.
 */
const detailFor = async (req: Request, appModule: AppModule, detail: Awaited<ReturnType<typeof getAppInvoice>>) => {
  const dto = toInvoiceDetail(detail);
  if (req.user!.role === 'Admin' || !['gpp', 'sjo', 'rospbu'].includes(appModule.appSchema)) return dto;
  const entries = await getInvoiceFieldAccess(appModule, detail.invoice, req.user!.id, 'invoice_details');
  return maskHiddenFields(dto, hiddenFieldKeys(entries));
};

/** PUT /api/apps/:appId/invoices/:invoiceId/details - Invoice Details "Save" (GP / SJO / ROSPBU: a field-access patch, checked in the database) */
router.put('/:invoiceId/details', async (req, res) => {
  const { appModule, invoice } = await loadInvoice(req, res);
  const body = parse(invoiceDetailsSchema(appModule.appSchema), req.body);
  const updated = await saveInvoiceDetails(appModule, invoice.invoiceCode, req.user!.id, body);
  res.json({ message: 'Invoice details saved', data: await detailFor(req, appModule, updated) });
});

/**
 * POST /api/apps/:appId/invoices/:invoiceId/send-to-previous-team - DEPRECATED, use POST .../transitions.
 * A shim over the workflow engine: runs the user's "previous team" option, or answers 400 when there is none.
 */
router.post('/:invoiceId/send-to-previous-team', async (req, res) => {
  const { appModule, invoice } = await loadInvoice(req, res);
  const { result, team } = await legacySendToPreviousTeam(appModule, invoice, req.user!.id);
  res.set('Deprecation', 'true');
  res.json({ message: `Invoice sent back to ${team?.name ?? 'the previous team'}`, data: { id: invoice.invoiceCode, stage: team, status: result.status, rowVersion: result.rowVersion } });
});

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

/**
 * POST /api/apps/:appId/invoices/:invoiceId/attachments?fileName=scan.pdf[&title=&primary=true]
 * Body: the raw PDF (Content-Type: application/pdf, max 20 MB). Stored by the attachment storage
 * service (S3 or local) under <App>/<YYYY>/<Mon>/<file name> and registered as an attachment.
 */
router.post(
  '/:invoiceId/attachments',
  express.raw({ type: 'application/pdf', limit: MAX_UPLOAD_BYTES }),
  async (req, res) => {
    const { appModule, invoice } = await loadInvoice(req, res);
    const query = parse(attachmentUploadQuery, req.query);
    const attachment = await uploadInvoicePdf(appModule.appSchema, invoice.invoiceCode, { ...query, content: req.body });
    res.status(201).json({ message: `${attachment.fileName} uploaded`, data: toAttachment(attachment) });
  },
);

/** GET /api/apps/:appId/invoices/:invoiceId - Invoice Detail screen (overview, attachments, line items, app fields) */
router.get('/:invoiceId', async (req, res) => {
  const { appModule, ...detail } = await loadInvoice(req, res);
  res.json(await detailFor(req, appModule, detail));
});

export default router;
