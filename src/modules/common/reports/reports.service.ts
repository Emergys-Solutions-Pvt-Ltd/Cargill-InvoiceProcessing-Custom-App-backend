import type { AppModule } from '../apps/apps.models.js';
import {
  createReport, deleteReport, getReport, listReportFields, listReports, runReport, setReportSubscription, updateReport,
} from './reports.dal.js';
import type { NewReport, ReportChanges, ReportDefinition, ReportFilters, ReportKind, ReportRun } from './reports.models.js';

// ---- Business rules of the app Reports tab and report builder ----
// Visibility and ownership (in the database functions): a user sees the public reports of the app module and
// their own; only the creator changes or deletes a report. Definitions are checked by "LATAM_V2".ufn_report_build.

/** Rows in one Export Details file (pages of EXPORT_PAGE_SIZE). */
export const EXPORT_MAX_ROWS = 20_000;
const EXPORT_PAGE_SIZE = 5_000;

export const listAppReports = (appModule: AppModule, userId: string, filters: ReportFilters) =>
  listReports(appModule.moduleId, userId, filters);

/** Opening the details page counts as a view (Recently Viewed). */
export const openAppReport = (appModule: AppModule, reportId: string, userId: string) =>
  getReport(appModule.moduleId, reportId, userId);

export const createAppReport = (appModule: AppModule, userId: string, report: NewReport) =>
  createReport(appModule.moduleId, userId, report);

export const updateAppReport = (appModule: AppModule, reportId: string, userId: string, changes: ReportChanges) =>
  updateReport(appModule.moduleId, reportId, userId, changes);

export const deleteAppReport = (appModule: AppModule, reportId: string, userId: string) =>
  deleteReport(appModule.moduleId, reportId, userId);

export const subscribeToAppReport = (appModule: AppModule, reportId: string, userId: string, subscribed: boolean) =>
  setReportSubscription(appModule.moduleId, reportId, userId, subscribed);

export const listAppReportFields = (appModule: AppModule, kind: ReportKind) => listReportFields(appModule.moduleId, kind);

/** Builder Preview: runs a definition that is not saved. */
export const previewAppReport = (
  appModule: AppModule, userId: string, kind: ReportKind, definition: ReportDefinition, page: number, limit: number,
) => runReport(appModule.moduleId, userId, kind, definition, page, limit);

/**
 * Runs a saved report the user may see (checked, and recorded as a view, by usp_report_get), with the options
 * changed on the details page (not saved) laid over its definition.
 */
export const runAppReport = async (
  appModule: AppModule, reportId: string, userId: string, override: Partial<ReportDefinition> | undefined, page: number, limit: number,
) => {
  const report = await getReport(appModule.moduleId, reportId, userId);
  return runReport(appModule.moduleId, userId, report.reportType, { ...report.definition, ...override }, page, limit);
};

// ---- Export Details (CSV) ----

/** A cell as CSV text; a leading = + - @ is prefixed with ' so spreadsheets do not run it as a formula. */
export const csvCell = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  let text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** CSV (header = column labels) of the rows of a run; the group field comes first when the report is grouped. */
export const toCsv = (run: Pick<ReportRun, 'columns' | 'groupBy' | 'rows'>): string => {
  const columns = run.groupBy && !run.columns.some((c) => c.key === run.groupBy!.key) ? [run.groupBy, ...run.columns] : run.columns;
  const lines = [columns.map((c) => csvCell(c.label)).join(',')];
  for (const row of run.rows) lines.push(columns.map((c) => csvCell(row[c.key])).join(','));
  return `﻿${lines.join('\r\n')}\r\n`;   // BOM: Excel reads the accents as UTF-8
};

/** Every row of the report (up to EXPORT_MAX_ROWS) as CSV, plus whether rows were left out. */
export const exportAppReport = async (
  appModule: AppModule, reportId: string, userId: string, override: Partial<ReportDefinition> | undefined,
) => {
  const report = await getReport(appModule.moduleId, reportId, userId);
  const definition = { ...report.definition, ...override };
  const first = await runReport(appModule.moduleId, userId, report.reportType, definition, 1, EXPORT_PAGE_SIZE);
  const rows = [...first.rows];
  const pages = Math.min(first.totalPages, EXPORT_MAX_ROWS / EXPORT_PAGE_SIZE);
  for (let page = 2; page <= pages; page += 1) {
    rows.push(...(await runReport(appModule.moduleId, userId, report.reportType, definition, page, EXPORT_PAGE_SIZE)).rows);
  }
  return { name: report.name, csv: toCsv({ ...first, rows }), truncated: first.totalItems > rows.length };
};
