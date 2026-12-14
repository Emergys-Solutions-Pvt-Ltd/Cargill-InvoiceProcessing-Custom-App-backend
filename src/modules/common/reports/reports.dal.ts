import { callFunction, callFunctionSingle, toPageMeta, type PageColumns } from '../../../core/db/procedures.js';
import type {
  FolderInput, FolderShare, GroupHeader, NewReport, Report, ReportChanges, ReportColumn, ReportDefinition, ReportEntry, ReportField,
  ReportFilters, ReportFolder, ReportFolderAccess, ReportKind, ReportOptions, ReportRange, ReportRun, ReportSetting, RunOverrides,
} from './reports.models.js';

// "LATAM_V2".udt_report_result / "LATAM_V2".udt_report_list_result (snake_case columns)
interface ReportRow {
  id: string;
  name: string;
  description: string | null;
  is_public: boolean;
  is_owner: boolean;
  report_type: string;
  definition?: Partial<ReportDefinition> | null;
  created_by_id: string | null;
  created_by_name: string | null;
  created_at: Date;
  updated_at?: Date | null;
  is_subscribed: boolean;
  last_viewed_at: Date | null;
  folder_id?: string | null;
  folder_name?: string | null;
  can_edit?: boolean;
}

// "LATAM_V2".udt_report_field_result
interface FieldRow {
  field_key: string;
  label: string;
  data_type: ReportField['type'];
  group_name: ReportField['group'];
  sort_order: number;
}

// "LATAM_V2".udt_report_run_result (also returned by "LATAM_V2".usp_invoice_view_run)
export interface RunRow {
  columns: ReportColumn[];
  group_by: ReportColumn | null;
  groups: { value: unknown; count: number }[] | null;
  rows: Record<string, unknown>[];
  total_items: number;
  total_pages: number;
  page: number;
  page_size: number;
  // v2 (absent from older databases)
  groupings?: ReportRun['groupings'] | null;
  group_headers?: GroupHeader[] | null;
  grand_total?: ReportRun['grandTotal'];
  options?: ReportRun['options'];
}

/** API values -> the functions': 'recently-viewed' -> 'RECENTLY_VIEWED', 'invoice-history' -> 'INVOICE_HISTORY'. */
const toDbValue = (value: string) => value.toUpperCase().replace(/-/g, '_');
const toApiKind = (value: string) => value.toLowerCase().replace(/_/g, '-') as ReportKind;

export const toReport = (r: ReportRow): Report => ({
  id: r.id,
  name: r.name,
  description: r.description,
  isPublic: r.is_public,
  isOwner: r.is_owner,
  reportType: toApiKind(r.report_type ?? 'INVOICES'),
  definition: r.definition ?? null,
  createdById: r.created_by_id,
  createdByName: r.created_by_name,
  createdAt: r.created_at,
  updatedAt: r.updated_at ?? null,
  isSubscribed: r.is_subscribed,
  lastViewedAt: r.last_viewed_at,
  folderId: r.folder_id ?? null,
  folderName: r.folder_name ?? null,
  canEdit: r.can_edit ?? r.is_owner,
});

export const toReportRun = (r: RunRow): ReportRun => ({
  columns: r.columns ?? [],
  groupBy: r.group_by,
  groups: r.groups,
  rows: r.rows ?? [],
  totalItems: r.total_items,
  totalPages: r.total_pages,
  page: r.page,
  limit: r.page_size,
  groupings: r.groupings ?? [],
  groupHeaders: r.group_headers ?? [],
  grandTotal: r.grand_total ?? null,
  options: r.options ?? null,
});

/** Raises CA400 for an invalid filter / page size. */
export const listReports = async (moduleId: string, userId: string, f: ReportFilters) => {
  const rows = await callFunction<ReportRow & PageColumns>('LATAM_V2.usp_report_list', {
    p_module_id: moduleId,
    p_user_id: userId,
    p_ownership: toDbValue(f.ownership),
    p_type: toDbValue(f.type),
    p_search: f.search || null,
    p_page: f.page,
    p_page_size: f.limit,
    p_folder_id: f.folderId ?? null,
  });
  return { rows: rows.map(toReport), ...toPageMeta(rows[0], f.limit) };
};

/** Records the view (Recently Viewed). Raises CA404 when not found in the module or private to someone else. */
export const getReport = async (moduleId: string, reportId: string, userId: string): Promise<Report> =>
  toReport(
    await callFunctionSingle<ReportRow>('LATAM_V2.usp_report_get', { p_module_id: moduleId, p_report_id: reportId, p_user_id: userId }),
  );

/** Raises CA400 (blank name, invalid definition), CA404 (module), CA409 (name already used in the module). */
export const createReport = async (moduleId: string, userId: string, report: NewReport): Promise<Report> =>
  toReport(
    await callFunctionSingle<ReportRow>('LATAM_V2.usp_report_create', {
      p_module_id: moduleId,
      p_user_id: userId,
      p_name: report.name,
      p_description: report.description ?? null,
      p_is_public: report.isPublic,
      p_report_type: toDbValue(report.reportType),
      p_definition: JSON.stringify(report.definition),
      p_folder_id: report.folderId ?? null,
    }),
  );

/** Creator, an Admin or a folder editor (can_edit). Raises CA400 (invalid), CA404 (not visible), CA409 (may not edit, name used). */
export const updateReport = async (moduleId: string, reportId: string, userId: string, changes: ReportChanges): Promise<Report> =>
  toReport(
    await callFunctionSingle<ReportRow>('LATAM_V2.usp_report_update', {
      p_module_id: moduleId,
      p_report_id: reportId,
      p_user_id: userId,
      p_name: changes.name,
      p_description: changes.description ?? null,
      p_is_public: changes.isPublic,
      p_definition: JSON.stringify(changes.definition),
      p_set_folder: changes.folderId !== undefined,
      p_folder_id: changes.folderId ?? null,
    }),
  );

/** Same rights as updateReport. Raises CA404 (not visible), CA409 (may not edit). */
export const deleteReport = async (moduleId: string, reportId: string, userId: string): Promise<number> =>
  (await callFunctionSingle<{ rows_affected: number }>('LATAM_V2.usp_report_delete', {
    p_module_id: moduleId,
    p_report_id: reportId,
    p_user_id: userId,
  })).rows_affected;

/** Idempotent. Raises CA404 like getReport. */
export const setReportSubscription = async (moduleId: string, reportId: string, userId: string, subscribed: boolean): Promise<Report> =>
  toReport(
    await callFunctionSingle<ReportRow>('LATAM_V2.usp_report_subscribe', {
      p_module_id: moduleId,
      p_report_id: reportId,
      p_user_id: userId,
      p_subscribe: subscribed,
    }),
  );

/** The builder's Fields panel. Raises CA400 (type), CA404 (module). */
export const listReportFields = async (moduleId: string, kind: ReportKind): Promise<ReportField[]> =>
  (await callFunction<FieldRow>('LATAM_V2.usp_report_field_list', { p_module_id: moduleId, p_report_type: toDbValue(kind) }))
    .map((f) => ({ key: f.field_key, label: f.label, type: f.data_type, group: f.group_name }));

/**
 * One page of a definition's results; limit 0 = every row (Export). `overrides` are the unsaved run-time changes.
 * Raises CA400 (invalid definition / overrides / page size), CA404 (module).
 */
export const runReport = async (
  moduleId: string, userId: string, kind: ReportKind, definition: Partial<ReportDefinition>, page: number, limit: number,
  overrides?: RunOverrides,
): Promise<ReportRun> => {
  const r = await callFunctionSingle<RunRow>('LATAM_V2.usp_report_run', {
    p_module_id: moduleId,
    p_user_id: userId,
    p_report_type: toDbValue(kind),
    p_definition: JSON.stringify(definition),
    p_page: page,
    p_page_size: limit,
    p_overrides: overrides && Object.keys(overrides).length ? JSON.stringify(overrides) : null,
  });
  return toReportRun(r);
};

// ---- Time frame ranges, folders, report entries ----

// "LATAM_V2".udt_report_range_result
interface RangeRow {
  range_key: string;
  label: string;
  needs_n: boolean;
  needs_dates: boolean;
  fixed_n: number | null;
  group_name: string;
  d_from: Date | string | null;
  d_to: Date | string | null;
}

/** The user (null = default) sets the week start used for the from / to of the ranges. */
export const listReportRanges = async (userId?: string): Promise<ReportRange[]> =>
  (await callFunction<RangeRow>('LATAM_V2.usp_report_range_list', { p_user_id: userId ?? null }))
    .map((r) => ({
      key: r.range_key, label: r.label, needsN: r.needs_n, needsDates: r.needs_dates, fixedN: r.fixed_n ?? null, group: r.group_name,
      from: toDay(r.d_from), to: toDay(r.d_to),
    }));

/** A date column as YYYY-MM-DD (the pool parses `date` as UTC midnight). */
const toDay = (v: Date | string | null): string | null => {
  if (v === null || v === undefined) return null;
  return typeof v === 'string' ? v.slice(0, 10) : v.toISOString().slice(0, 10);
};

// "LATAM_V2".udt_report_options_result (the lists are jsonb: already camelCase inside)
interface OptionsRow {
  report_type: string;
  date_fields: ReportOptions['dateFields'] | null;
  ranges: ReportOptions['ranges'] | null;
  show_options: ReportOptions['showOptions'] | null;
  group_fields: ReportOptions['groupFields'] | null;
  summary_fields: ReportOptions['summaryFields'] | null;
  week_start: number;
  fiscal_year_start_month: number;
}

/** What the run page and builder may offer for a kind (Date Field, Range, Show, Summarize by, summaries). Raises CA400 (type), CA404 (module). */
export const getReportOptions = async (moduleId: string, userId: string, kind: ReportKind): Promise<ReportOptions> => {
  const r = await callFunctionSingle<OptionsRow>('LATAM_V2.usp_report_options', {
    p_module_id: moduleId, p_user_id: userId, p_report_type: toDbValue(kind),
  });
  return {
    reportType: toApiKind(r.report_type),
    dateFields: r.date_fields ?? [],
    ranges: r.ranges ?? [],
    showOptions: r.show_options ?? [],
    groupFields: r.group_fields ?? [],
    summaryFields: r.summary_fields ?? [],
    weekStart: r.week_start,
    fiscalYearStartMonth: r.fiscal_year_start_month,
  };
};

export const listReportSettings = async (): Promise<ReportSetting[]> =>
  (await callFunction<{ key: string; value: string; description: string | null }>('LATAM_V2.usp_report_setting_list'))
    .map((r) => ({ key: r.key, value: r.value, description: r.description }));

/** Admin only. Raises CA400 (unknown key, bad value), CA409 (not an Admin). */
export const saveReportSetting = async (userId: string, key: string, value: string): Promise<ReportSetting> => {
  const r = await callFunctionSingle<{ key: string; value: string; description: string | null }>('LATAM_V2.usp_report_setting_save', {
    p_user_id: userId, p_key: key, p_value: value,
  });
  return { key: r.key, value: r.value, description: r.description };
};

// "LATAM_V2".udt_report_folder_result
interface FolderRow {
  id: string;
  application_code: string;
  name: string;
  description: string | null;
  sort_order: number;
  access: string;
  report_count: number;
  shares: { type: string; teamId?: string; userId?: string; access: string }[] | null;
}

const lower = (v: string) => v.toLowerCase().replace(/_/g, '-');

const toFolder = (r: FolderRow): ReportFolder => ({
  id: r.id,
  applicationCode: r.application_code,
  name: r.name,
  description: r.description,
  sortOrder: r.sort_order,
  access: lower(r.access) as ReportFolderAccess,
  reportCount: r.report_count,
  shares: (r.shares ?? []).map((s) => ({
    type: lower(s.type) as FolderShare['type'],
    ...(s.teamId ? { teamId: s.teamId } : {}),
    ...(s.userId ? { userId: s.userId } : {}),
    access: lower(s.access) as ReportFolderAccess,
  })),
});

/** The folders of the app the user may open. Raises CA404 (module). */
export const listReportFolders = async (moduleId: string, userId: string): Promise<ReportFolder[]> =>
  (await callFunction<FolderRow>('LATAM_V2.usp_report_folder_list', { p_module_id: moduleId, p_user_id: userId })).map(toFolder);

/** Admin only. id = change. Raises CA400 (name, share), CA404 (module / folder), CA409 (not an Admin, name used). */
export const saveReportFolder = async (moduleId: string, userId: string, id: string | null, folder: FolderInput): Promise<ReportFolder> =>
  toFolder(await callFunctionSingle<FolderRow>('LATAM_V2.usp_report_folder_save', {
    p_module_id: moduleId,
    p_user_id: userId,
    p_folder: JSON.stringify({
      ...(id ? { id } : {}),
      name: folder.name,
      description: folder.description,
      sortOrder: folder.sortOrder,
      shares: folder.shares?.map((s) => ({ ...s, type: s.type.toUpperCase().replace(/-/g, '_'), access: s.access.toUpperCase() })),
    }),
  }));

/** Admin only; an empty folder. Raises CA404, CA409 (not an Admin, still has reports). */
export const deleteReportFolder = async (moduleId: string, folderId: string, userId: string): Promise<number> =>
  (await callFunctionSingle<{ rows_affected: number }>('LATAM_V2.usp_report_folder_delete', {
    p_module_id: moduleId,
    p_folder_id: folderId,
    p_user_id: userId,
  })).rows_affected;

// "LATAM_V2".udt_report_entry_result
interface EntryRow {
  entry_key: string;
  label: string;
  kind: string;
  report_id: string | null;
  report_name: string | null;
  folder_id: string | null;
  sort_order: number;
}

/** What the app's "Report" button offers this user (the Malt rule is data in the database). Raises CA404 (module). */
export const listReportEntries = async (moduleId: string, userId: string): Promise<ReportEntry[]> =>
  (await callFunction<EntryRow>('LATAM_V2.usp_report_entry_list', { p_module_id: moduleId, p_user_id: userId })).map((e) => ({
    key: e.entry_key,
    label: e.label,
    kind: e.kind.toLowerCase() as ReportEntry['kind'],
    reportId: e.report_id,
    reportName: e.report_name,
    folderId: e.folder_id,
    sortOrder: e.sort_order,
  }));
