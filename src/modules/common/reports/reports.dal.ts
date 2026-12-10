import { callFunction, callFunctionSingle, toPageMeta, type PageColumns } from '../../../core/db/procedures.js';
import type {
  NewReport, Report, ReportChanges, ReportColumn, ReportDefinition, ReportField, ReportFilters, ReportKind, ReportRun,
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
    }),
  );

/** Creator only. Raises CA400 (invalid), CA404 (not visible), CA409 (not the creator, name used). */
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
    }),
  );

/** Creator only. Raises CA404 (not visible), CA409 (not the creator). */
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

/** One page of a definition's results. Raises CA400 (invalid definition / page size), CA404 (module). */
export const runReport = async (
  moduleId: string, userId: string, kind: ReportKind, definition: Partial<ReportDefinition>, page: number, limit: number,
): Promise<ReportRun> => {
  const r = await callFunctionSingle<RunRow>('LATAM_V2.usp_report_run', {
    p_module_id: moduleId,
    p_user_id: userId,
    p_report_type: toDbValue(kind),
    p_definition: JSON.stringify(definition),
    p_page: page,
    p_page_size: limit,
  });
  return toReportRun(r);
};
