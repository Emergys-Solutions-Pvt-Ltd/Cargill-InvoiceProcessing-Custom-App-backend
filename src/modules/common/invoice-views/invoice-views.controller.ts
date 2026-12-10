import { Router } from 'express';
import { parse } from '../../../core/http/validate.js';
import type { AppModule } from '../apps/apps.models.js';
import { toReportRunDto } from '../reports/reports.mapper.js';
import { toInvoiceViewDto } from './invoice-views.mapper.js';
import { viewBody, viewIdParam, viewRunBody } from './invoice-views.schemas.js';
import {
  createAppInvoiceView, deleteAppInvoiceView, listAppInvoiceViews, runAppInvoiceView, updateAppInvoiceView,
} from './invoice-views.service.js';

// REST controller - mounted at /api/apps/:appId/invoice-views (requireAppAccess has resolved res.locals.appModule).
// The invoice list "View" filter: any user of the app sees the built-in "All Invoices", their own views and the
// app's public views; only the creator changes / deletes a view. The fields come from GET /reports/fields?type=invoices.
const router = Router();

/** GET /api/apps/:appId/invoice-views - the View filter's options (built-in "All Invoices" first, id null) */
router.get('/', async (req, res) => {
  const appModule = res.locals.appModule as AppModule;
  res.json({ data: (await listAppInvoiceViews(appModule, req.user!.id)).map(toInvoiceViewDto) });
});

/** POST /api/apps/:appId/invoice-views/run  { viewId?, search?, sortBy?, sortDir?, page?, limit? } - one page of the invoice list */
router.post('/run', async (req, res) => {
  const appModule = res.locals.appModule as AppModule;
  res.json(toReportRunDto(await runAppInvoiceView(appModule, req.user!.id, parse(viewRunBody, req.body ?? {}))));
});

/** POST /api/apps/:appId/invoice-views  { name, isPublic?, definition } - New View */
router.post('/', async (req, res) => {
  const appModule = res.locals.appModule as AppModule;
  const view = await createAppInvoiceView(appModule, req.user!.id, parse(viewBody, req.body));
  res.status(201).json({ message: 'View created', data: toInvoiceViewDto(view) });
});

/** PUT /api/apps/:appId/invoice-views/:viewId  { name, isPublic?, definition } - Edit View (creator only) */
router.put('/:viewId', async (req, res) => {
  const appModule = res.locals.appModule as AppModule;
  const { viewId } = parse(viewIdParam, req.params);
  const view = await updateAppInvoiceView(appModule, viewId, req.user!.id, parse(viewBody, req.body));
  res.json({ message: 'View saved', data: toInvoiceViewDto(view) });
});

/** DELETE /api/apps/:appId/invoice-views/:viewId - Delete View (creator only) */
router.delete('/:viewId', async (req, res) => {
  const appModule = res.locals.appModule as AppModule;
  const { viewId } = parse(viewIdParam, req.params);
  await deleteAppInvoiceView(appModule, viewId, req.user!.id);
  res.json({ message: 'View deleted', data: { id: viewId } });
});

export default router;
