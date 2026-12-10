import { callFunction, callFunctionSingle } from '../../../core/db/procedures.js';
import type { ReportRun } from '../reports/reports.models.js';
import { toReportRun, type RunRow } from '../reports/reports.dal.js';
import type { InvoiceView, InvoiceViewDefinition, InvoiceViewInput, InvoiceViewQuery } from './invoice-views.models.js';

// "LATAM_V2".udt_invoice_view_result (snake_case columns)
interface ViewRow {
  id: string | null;
  name: string;
  is_public: boolean;
  is_owner: boolean;
  definition: Partial<InvoiceViewDefinition> | null;
  created_by_id: string | null;
  created_by_name: string | null;
  created_at: Date | null;
  updated_at: Date | null;
}

export const toInvoiceView = (r: ViewRow): InvoiceView => ({
  id: r.id,
  name: r.name,
  isPublic: r.is_public,
  isOwner: r.is_owner,
  definition: r.definition ?? {},
  createdById: r.created_by_id,
  createdByName: r.created_by_name,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/** Built-in "All Invoices" first, then the user's views, then public views of others. Raises CA404 (module). */
export const listInvoiceViews = async (moduleId: string, userId: string): Promise<InvoiceView[]> =>
  (await callFunction<ViewRow>('LATAM_V2.usp_invoice_view_list', { p_module_id: moduleId, p_user_id: userId })).map(toInvoiceView);

/** Raises CA400 (name, definition), CA404 (module), CA409 (the user already has a view with that name). */
export const createInvoiceView = async (moduleId: string, userId: string, view: InvoiceViewInput): Promise<InvoiceView> =>
  toInvoiceView(await callFunctionSingle<ViewRow>('LATAM_V2.usp_invoice_view_create', {
    p_module_id: moduleId,
    p_user_id: userId,
    p_name: view.name,
    p_is_public: view.isPublic,
    p_definition: JSON.stringify(view.definition),
  }));

/** Creator only. Raises CA400 (invalid), CA404 (not visible), CA409 (not the creator, name used). */
export const updateInvoiceView = async (moduleId: string, viewId: string, userId: string, view: InvoiceViewInput): Promise<InvoiceView> =>
  toInvoiceView(await callFunctionSingle<ViewRow>('LATAM_V2.usp_invoice_view_update', {
    p_module_id: moduleId,
    p_view_id: viewId,
    p_user_id: userId,
    p_name: view.name,
    p_is_public: view.isPublic,
    p_definition: JSON.stringify(view.definition),
  }));

/** Creator only; also clears it from users' preferences. Raises CA404 (not visible), CA409 (not the creator). */
export const deleteInvoiceView = async (moduleId: string, viewId: string, userId: string): Promise<number> =>
  (await callFunctionSingle<{ rows_affected: number }>('LATAM_V2.usp_invoice_view_delete', {
    p_module_id: moduleId,
    p_view_id: viewId,
    p_user_id: userId,
  })).rows_affected;

/** One page of the invoice list. Raises CA400 (sort, search, page size), CA404 (module, view not visible). */
export const runInvoiceView = async (moduleId: string, userId: string, q: InvoiceViewQuery): Promise<ReportRun> =>
  toReportRun(await callFunctionSingle<RunRow>('LATAM_V2.usp_invoice_view_run', {
    p_module_id: moduleId,
    p_user_id: userId,
    p_view_id: q.viewId,
    p_search: q.search || null,
    p_sort_by: q.sortBy,
    p_sort_dir: q.sortDir,
    p_page: q.page,
    p_page_size: q.limit,
  }));
