import type { AppModule } from '../apps/apps.models.js';
import {
  createReport, deleteReport, deleteReportFolder, getReport, getReportOptions, listReportEntries, listReportFields, listReportFolders, listReportRanges,
  listReportSettings, listReports, runReport, saveReportFolder, saveReportSetting, setReportSubscription, updateReport,
} from './reports.dal.js';
import type {
  FolderInput, GroupHeader, NewReport, ReportChanges, ReportDefinition, ReportFilters, ReportKind, ReportRun, RunOverrides,
  SummaryValues,
} from './reports.models.js';
import { getUserPreferences } from '../../auth/users/users.dal.js';
import { localizeOptions, localizeRanges, type Language } from './reports.labels.js';
import { toXlsx, type XlsxCell } from './xlsx.js';

// ---- Business rules of the app Reports tab and report builder ----
// Visibility, ownership, folder sharing and the Malt rule of the Report button are in the database functions
// ("LATAM_V2".usp_report_*): a report is visible to its owner, when public, or through a folder; the creator, an Admin or a
// folder editor changes it. Definitions are checked by "LATAM_V2".ufn_report_build. Nothing here decides who may do what.

/** Most rows written to one Export Details file (the database returns every row of the result; Excel holds 1,048,576). */
export const EXPORT_MAX_ROWS = 200_000;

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
  overrides?: RunOverrides,
) => runReport(appModule.moduleId, userId, kind, definition, page, limit, overrides);

/** The language asked for, else the user's saved language preference, else English. */
const languageOf = async (userId: string, lang: Language | undefined): Promise<Language> =>
  lang ?? ((await getUserPreferences(userId)).language === 'es' ? 'es' : 'en');

export const listAppReportRanges = async (userId: string, lang?: Language) =>
  localizeRanges(await listReportRanges(userId), await languageOf(userId, lang));
export const getAppReportOptions = async (appModule: AppModule, userId: string, kind: ReportKind, lang?: Language) =>
  localizeOptions(await getReportOptions(appModule.moduleId, userId, kind), await languageOf(userId, lang));
export const listAppReportSettings = () => listReportSettings();
export const saveAppReportSetting = (userId: string, key: string, value: string) => saveReportSetting(userId, key, value);
export const listAppReportFolders = (appModule: AppModule, userId: string) => listReportFolders(appModule.moduleId, userId);
export const saveAppReportFolder = (appModule: AppModule, userId: string, id: string | null, folder: FolderInput) =>
  saveReportFolder(appModule.moduleId, userId, id, folder);
export const deleteAppReportFolder = (appModule: AppModule, folderId: string, userId: string) =>
  deleteReportFolder(appModule.moduleId, folderId, userId);
export const listAppReportEntries = (appModule: AppModule, userId: string) => listReportEntries(appModule.moduleId, userId);

/** The saved definition with the `definition` keys of the request laid over it (a grouping key replaces the other grouping style). */
export const mergeDefinition = (saved: Partial<ReportDefinition> | null, override: Partial<ReportDefinition> | undefined) => {
  const merged: Partial<ReportDefinition> = { ...saved, ...override };
  if (override?.groupings !== undefined && override.groupBy === undefined) delete merged.groupBy;
  if (override?.groupBy !== undefined && override.groupings === undefined) delete merged.groupings;
  return merged;
};

/**
 * Runs a saved report the user may see (checked, and recorded as a view, by usp_report_get), with the options
 * changed on the details page (not saved) laid over its definition.
 */
export const runAppReport = async (
  appModule: AppModule, reportId: string, userId: string, override: Partial<ReportDefinition> | undefined, page: number, limit: number,
  overrides?: RunOverrides,
) => {
  const report = await getReport(appModule.moduleId, reportId, userId);
  return runReport(appModule.moduleId, userId, report.reportType, mergeDefinition(report.definition, override), page, limit, overrides);
};

// ---- Export Details (CSV) ----

/** A cell as CSV text; a leading = + - @ is prefixed with ' so spreadsheets do not run it as a formula. */
export const csvCell = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  let text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (typeof value !== 'number' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

type RunForExport = Pick<ReportRun, 'columns' | 'groupBy' | 'rows'> & Partial<Pick<ReportRun, 'groupings' | 'groupHeaders' | 'grandTotal' | 'options'>>;

export interface ExportTable {
  rows: XlsxCell[][];
  /** Row indexes shown in bold: the header, group headers, grand total. */
  bold: Set<number>;
}

const toCell = (value: unknown): XlsxCell => {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
};

/** One cell of the summaries of a column: the value of its only function, or "sum: 10; avg: 5". */
const summaryCell = (summary: SummaryValues | undefined, key: string): XlsxCell => {
  const entries = Object.entries(summary?.[key] ?? {}).filter(([, v]) => v !== null && v !== undefined);
  if (entries.length === 0) return null;
  if (entries.length === 1) return toCell(entries[0][1]);
  return entries.map(([fn, v]) => `${fn}: ${v}`).join('; ');
};

/**
 * What an export file holds. Without groups: a header of column labels and every row (a v1 grouping puts its field first).
 * With groups: a leading "Group" column, a header row per group (count, and the column summaries when subtotals are on),
 * its detail rows (unless Show Details is off), and the grand total row. The same layout is used for CSV and Excel.
 */
export const toExportTable = (run: RunForExport): ExportTable => {
  const headers = run.groupHeaders ?? [];
  const bold = new Set<number>([0]);
  if (headers.length === 0) {
    const columns = run.groupBy && !run.columns.some((c) => c.key === run.groupBy!.key) ? [run.groupBy, ...run.columns] : run.columns;
    return { rows: [columns.map((c) => c.label), ...run.rows.map((row) => columns.map((c) => toCell(row[c.key])))], bold };
  }

  const columns = run.columns;
  const rows: XlsxCell[][] = [['Group', ...columns.map((c) => c.label)]];
  const showDetails = run.options?.showDetails !== false;
  const showSub = run.options?.subtotals !== false;
  const labels = run.groupings ?? [];
  const text = (v: unknown) => (v === null || v === undefined || v === '' ? '(blank)' : String(v));
  const groupRow = (h: GroupHeader): XlsxCell[] => [
    `${h.level === 2 ? '    ' : ''}${labels[h.level - 1]?.label ?? 'Group'}: ${text(h.path[h.level - 1])} (${h.count})`,
    ...columns.map((c) => (showSub ? summaryCell(h.summary, c.key) : null)),
  ];

  const detailsByPath = new Map<string, Record<string, unknown>[]>();
  for (const row of run.rows) {
    const key = JSON.stringify([text(row.__g1), row.__g2 === undefined ? null : text(row.__g2)]);
    const list = detailsByPath.get(key);
    if (list) list.push(row); else detailsByPath.set(key, [row]);
  }
  const pushDetails = (g1: unknown, g2: unknown) => {
    if (!showDetails) return;
    for (const row of detailsByPath.get(JSON.stringify([text(g1), g2 === undefined ? null : text(g2)])) ?? []) {
      rows.push(['', ...columns.map((c) => toCell(row[c.key]))]);
    }
  };

  const level2 = headers.filter((h) => h.level === 2);
  for (const h1 of headers.filter((h) => h.level === 1)) {
    bold.add(rows.length);
    rows.push(groupRow(h1));
    const children = level2.filter((h) => String(h.path[0]) === String(h1.path[0]));
    if (labels.length < 2 || children.length === 0) {
      pushDetails(h1.path[0], undefined);
      continue;
    }
    for (const h2 of children) {
      bold.add(rows.length);
      rows.push(groupRow(h2));
      pushDetails(h2.path[0], h2.path[1]);
    }
  }
  if (run.grandTotal && run.options?.grandTotal !== false) {
    bold.add(rows.length);
    rows.push([`Grand total (${run.grandTotal.count})`, ...columns.map((c) => summaryCell(run.grandTotal!.summary, c.key))]);
  }
  return { rows, bold };
};

/** CSV of the export table: UTF-8 BOM (Excel reads the accents), CRLF. */
export const toCsv = (run: RunForExport): string =>
  `\uFEFF${toExportTable(run).rows.map((line) => line.map(csvCell).join(',')).join('\r\n')}\r\n`;

export const EXPORT_FORMATS = {
  csv: { contentType: 'text/csv; charset=utf-8', extension: 'csv' },
  xlsx: { contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', extension: 'xlsx' },
} as const;

/** Every row of the report (up to EXPORT_MAX_ROWS) with its groups and summaries, as CSV or Excel, plus whether rows were left out. */
export const exportAppReport = async (
  appModule: AppModule, reportId: string, userId: string, override: Partial<ReportDefinition> | undefined,
  overrides: RunOverrides | undefined, format: keyof typeof EXPORT_FORMATS,
) => {
  const report = await getReport(appModule.moduleId, reportId, userId);
  const run = await runReport(appModule.moduleId, userId, report.reportType, mergeDefinition(report.definition, override), 1, 0, overrides);
  const truncated = run.rows.length > EXPORT_MAX_ROWS;
  const content: RunForExport = truncated ? { ...run, rows: run.rows.slice(0, EXPORT_MAX_ROWS) } : run;
  const body = format === 'xlsx' ? (() => { const t = toExportTable(content); return toXlsx(report.name, t.rows, t.bold); })() : toCsv(content);
  return { name: report.name, body, truncated, ...EXPORT_FORMATS[format] };
};
