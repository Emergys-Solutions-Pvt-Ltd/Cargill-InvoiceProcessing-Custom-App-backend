import { Router } from 'express';
import { parse } from '../../../core/http/validate.js';
import type { AppModule } from '../apps/apps.models.js';
import { toReportDto, toReportRunDto } from './reports.mapper.js';
import {
  exportBody, fieldListQuery, folderBody, folderIdParam, newReportBody, optionsQuery, previewBody, rangesQuery, reportChangesBody, reportIdParam, reportListQuery,
  runBody, settingBody, settingKeyParam, subscriptionBody,
} from './reports.schemas.js';
import {
  createAppReport, deleteAppReport, deleteAppReportFolder, exportAppReport, getAppReportOptions, listAppReportEntries, listAppReportFields,
  listAppReportFolders, listAppReportRanges, listAppReports, listAppReportSettings, openAppReport, previewAppReport, runAppReport,
  saveAppReportFolder, saveAppReportSetting, subscribeToAppReport, updateAppReport,
} from './reports.service.js';

// REST controller - mounted at /api/apps/:appId/reports (requireAppAccess has resolved res.locals.appModule).
// Any user of the app. Who sees a report (owner, public, folder share) and who may change it (creator, Admin, folder editor)
// is decided by the database; folders are managed by Admin users.
const router = Router();

/** GET /api/apps/:appId/reports?search=&ownership=&type=&folderId=&page=&limit= - Reports list */
router.get('/', async (req, res) => {
  const appModule = res.locals.appModule as AppModule;
  const { rows, ...meta } = await listAppReports(appModule, req.user!.id, parse(reportListQuery, req.query));
  res.json({ data: rows.map(toReportDto), ...meta });
});

/** GET /api/apps/:appId/reports/entries - what the app's "Report" button offers this user (F13) */
router.get('/entries', async (req, res) => {
  const appModule = res.locals.appModule as AppModule;
  res.json({ data: await listAppReportEntries(appModule, req.user!.id) });
});

/** GET /api/apps/:appId/reports/ranges?lang=en|es - time frame ranges of the builder / run page */
router.get('/ranges', async (req, res) => {
  const { lang } = parse(rangesQuery, req.query);
  res.json({ data: await listAppReportRanges(req.user!.id, lang) });
});

/** GET /api/apps/:appId/reports/options?type=&lang=en|es - run-page lists for a report kind: Date Field, Range, Show, Summarize by, summaries, week start */
router.get('/options', async (req, res) => {
  const appModule = res.locals.appModule as AppModule;
  const { type, lang } = parse(optionsQuery, req.query);
  res.json({ data: await getAppReportOptions(appModule, req.user!.id, type, lang) });
});

/** GET /api/apps/:appId/reports/settings - report settings (fiscal year start, week starts) */
router.get('/settings', async (_req, res) => {
  res.json({ data: await listAppReportSettings() });
});

/** PUT /api/apps/:appId/reports/settings/:key  { value } - change a setting (Admin: the database checks it, 409 otherwise) */
router.put('/settings/:key', async (req, res) => {
  const { key } = parse(settingKeyParam, req.params);
  const { value } = parse(settingBody, req.body);
  res.json({ message: 'Setting saved', data: await saveAppReportSetting(req.user!.id, key, value) });
});

/** GET /api/apps/:appId/reports/folders - report folders the user may open */
router.get('/folders', async (req, res) => {
  const appModule = res.locals.appModule as AppModule;
  res.json({ data: await listAppReportFolders(appModule, req.user!.id) });
});

/** POST /api/apps/:appId/reports/folders - new folder with its sharing rules (Admin) */
router.post('/folders', async (req, res) => {
  const appModule = res.locals.appModule as AppModule;
  const folder = await saveAppReportFolder(appModule, req.user!.id, null, parse(folderBody, req.body));
  res.status(201).json({ message: 'Folder created', data: folder });
});

/** PUT /api/apps/:appId/reports/folders/:folderId - rename / re-share a folder (Admin; shares given replace the old ones) */
router.put('/folders/:folderId', async (req, res) => {
  const appModule = res.locals.appModule as AppModule;
  const { folderId } = parse(folderIdParam, req.params);
  const folder = await saveAppReportFolder(appModule, req.user!.id, folderId, parse(folderBody, req.body));
  res.json({ message: 'Folder saved', data: folder });
});

/** DELETE /api/apps/:appId/reports/folders/:folderId - delete an empty folder (Admin) */
router.delete('/folders/:folderId', async (req, res) => {
  const appModule = res.locals.appModule as AppModule;
  const { folderId } = parse(folderIdParam, req.params);
  await deleteAppReportFolder(appModule, folderId, req.user!.id);
  res.json({ message: 'Folder deleted', data: { id: folderId } });
});

/** GET /api/apps/:appId/reports/fields?type=invoices|invoice-history|gp-po-lines|gp-po-imputation - report builder Fields panel */
router.get('/fields', async (req, res) => {
  const appModule = res.locals.appModule as AppModule;
  const { type } = parse(fieldListQuery, req.query);
  res.json({ data: await listAppReportFields(appModule, type) });
});

/** POST /api/apps/:appId/reports/preview  { reportType, definition, page?, limit? } - builder Preview (not saved) */
router.post('/preview', async (req, res) => {
  const appModule = res.locals.appModule as AppModule;
  const { reportType, definition, overrides, page, limit } = parse(previewBody, req.body);
  res.json(toReportRunDto(await previewAppReport(appModule, req.user!.id, reportType, definition, page, limit, overrides)));
});

/** POST /api/apps/:appId/reports  { name, description?, isPublic?, reportType, definition, folderId? } - builder Save / Save As (a copy = POST of another report's definition) */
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

/** PUT /api/apps/:appId/reports/:reportId  { name, description?, isPublic?, definition, folderId? } - Save (creator, Admin or folder editor); folderId moves it */
router.put('/:reportId', async (req, res) => {
  const appModule = res.locals.appModule as AppModule;
  const { reportId } = parse(reportIdParam, req.params);
  const report = await updateAppReport(appModule, reportId, req.user!.id, parse(reportChangesBody, req.body));
  res.json({ message: 'Report saved', data: toReportDto(report) });
});

/** DELETE /api/apps/:appId/reports/:reportId - Delete (creator, Admin or folder editor) */
router.delete('/:reportId', async (req, res) => {
  const appModule = res.locals.appModule as AppModule;
  const { reportId } = parse(reportIdParam, req.params);
  await deleteAppReport(appModule, reportId, req.user!.id);
  res.json({ message: 'Report deleted', data: { id: reportId } });
});

/** POST /api/apps/:appId/reports/:reportId/run  { overrides?, definition?, page?, limit? } - results with the unsaved run-page changes */
router.post('/:reportId/run', async (req, res) => {
  const appModule = res.locals.appModule as AppModule;
  const { reportId } = parse(reportIdParam, req.params);
  const { definition, overrides, page, limit } = parse(runBody, req.body ?? {});
  res.json(toReportRunDto(await runAppReport(appModule, reportId, req.user!.id, definition, page, limit, overrides)));
});

/** POST /api/apps/:appId/reports/:reportId/export  { format: csv|xlsx, overrides?, definition? } - Export Details: every row, with groups and summaries */
router.post('/:reportId/export', async (req, res) => {
  const appModule = res.locals.appModule as AppModule;
  const { reportId } = parse(reportIdParam, req.params);
  const { definition, overrides, format } = parse(exportBody, req.body ?? {});
  const { name, body, truncated, contentType, extension } = await exportAppReport(appModule, reportId, req.user!.id, definition, overrides, format);
  const fileName = `${name.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'report'}.${extension}`;
  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  res.setHeader('X-Report-Truncated', String(truncated));
  res.send(body);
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
