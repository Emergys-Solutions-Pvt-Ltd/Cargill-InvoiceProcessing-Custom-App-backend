import { Router } from 'express';
import { parse } from '../../../core/http/validate.js';
import type { AppModule } from '../apps/apps.models.js';
import { toReportDto, toReportRunDto } from './reports.mapper.js';
import {
  exportBody, fieldListQuery, newReportBody, previewBody, reportChangesBody, reportIdParam, reportListQuery, runBody, subscriptionBody,
} from './reports.schemas.js';
import {
  createAppReport, deleteAppReport, exportAppReport, listAppReportFields, listAppReports, openAppReport, previewAppReport,
  runAppReport, subscribeToAppReport, updateAppReport,
} from './reports.service.js';

// REST controller - mounted at /api/apps/:appId/reports (requireAppAccess has resolved res.locals.appModule).
// Any user of the app; each user sees the app's public reports and their own; only the creator changes / deletes one.
const router = Router();

/** GET /api/apps/:appId/reports?search=&ownership=&type=&page=&limit= - Reports list */
router.get('/', async (req, res) => {
  const appModule = res.locals.appModule as AppModule;
  const { rows, ...meta } = await listAppReports(appModule, req.user!.id, parse(reportListQuery, req.query));
  res.json({ data: rows.map(toReportDto), ...meta });
});

/** GET /api/apps/:appId/reports/fields?type=invoices|invoice-history - report builder Fields panel */
router.get('/fields', async (req, res) => {
  const appModule = res.locals.appModule as AppModule;
  const { type } = parse(fieldListQuery, req.query);
  res.json({ data: await listAppReportFields(appModule, type) });
});

/** POST /api/apps/:appId/reports/preview  { reportType, definition, page?, limit? } - builder Preview (not saved) */
router.post('/preview', async (req, res) => {
  const appModule = res.locals.appModule as AppModule;
  const { reportType, definition, page, limit } = parse(previewBody, req.body);
  res.json(toReportRunDto(await previewAppReport(appModule, req.user!.id, reportType, definition, page, limit)));
});

/** POST /api/apps/:appId/reports  { name, description?, isPublic?, reportType, definition } - builder Save / Save As */
router.post('/', async (req, res) => {
  const appModule = res.locals.appModule as AppModule;
  const report = await createAppReport(appModule, req.user!.id, parse(newReportBody, req.body));
  res.status(201).json({ message: 'Report created', data: toReportDto(report) });
});

/** GET /api/apps/:appId/reports/:reportId - Report details (records the view) */
router.get('/:reportId', async (req, res) => {
  const appModule = res.locals.appModule as AppModule;
  const { reportId } = parse(reportIdParam, req.params);
  res.json(toReportDto(await openAppReport(appModule, reportId, req.user!.id)));
});

/** PUT /api/apps/:appId/reports/:reportId  { name, description?, isPublic?, definition } - Save (creator only) */
router.put('/:reportId', async (req, res) => {
  const appModule = res.locals.appModule as AppModule;
  const { reportId } = parse(reportIdParam, req.params);
  const report = await updateAppReport(appModule, reportId, req.user!.id, parse(reportChangesBody, req.body));
  res.json({ message: 'Report saved', data: toReportDto(report) });
});

/** DELETE /api/apps/:appId/reports/:reportId - Delete (creator only) */
router.delete('/:reportId', async (req, res) => {
  const appModule = res.locals.appModule as AppModule;
  const { reportId } = parse(reportIdParam, req.params);
  await deleteAppReport(appModule, reportId, req.user!.id);
  res.json({ message: 'Report deleted', data: { id: reportId } });
});

/** POST /api/apps/:appId/reports/:reportId/run  { definition?, page?, limit? } - results (definition = unsaved option changes) */
router.post('/:reportId/run', async (req, res) => {
  const appModule = res.locals.appModule as AppModule;
  const { reportId } = parse(reportIdParam, req.params);
  const { definition, page, limit } = parse(runBody, req.body ?? {});
  res.json(toReportRunDto(await runAppReport(appModule, reportId, req.user!.id, definition, page, limit)));
});

/** POST /api/apps/:appId/reports/:reportId/export  { definition? } - Export Details: CSV of the whole result */
router.post('/:reportId/export', async (req, res) => {
  const appModule = res.locals.appModule as AppModule;
  const { reportId } = parse(reportIdParam, req.params);
  const { definition } = parse(exportBody, req.body ?? {});
  const { name, csv, truncated } = await exportAppReport(appModule, reportId, req.user!.id, definition);
  const fileName = `${name.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'report'}.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  res.setHeader('X-Report-Truncated', String(truncated));
  res.send(csv);
});

/** PUT /api/apps/:appId/reports/:reportId/subscription  { subscribed } - Subscribe / Unsubscribe */
router.put('/:reportId/subscription', async (req, res) => {
  const appModule = res.locals.appModule as AppModule;
  const { reportId } = parse(reportIdParam, req.params);
  const { subscribed } = parse(subscriptionBody, req.body);
  const report = await subscribeToAppReport(appModule, reportId, req.user!.id, subscribed);
  res.json({ message: subscribed ? 'Subscribed to the report' : 'Unsubscribed from the report', data: toReportDto(report) });
});

export default router;
