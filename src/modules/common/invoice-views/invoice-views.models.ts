import type { ReportDefinition } from '../reports/reports.models.js';

/**
 * What an invoice list view shows ("LATAM_V2".invoice_views.definition): a report definition of type "invoices"
 * without grouping. invoice_code is always the first column (the database puts it there).
 */
export type InvoiceViewDefinition = Omit<ReportDefinition, 'groupBy'>;

/** One view as the requesting user sees it ("LATAM_V2".udt_invoice_view_result). id null = built-in "All Invoices". */
export interface InvoiceView {
  id: string | null;
  name: string;
  isPublic: boolean;
  isOwner: boolean;
  definition: Partial<InvoiceViewDefinition>;
  createdById: string | null;
  createdByName: string | null;
  createdAt: Date | null;
  updatedAt: Date | null;
}

/** "New View" / "Edit View" values. */
export interface InvoiceViewInput {
  name: string;
  isPublic: boolean;
  definition: InvoiceViewDefinition;
}

/** One page of the invoice list through a view. */
export interface InvoiceViewQuery {
  viewId: string | null;
  search: string;
  sortBy: string | null;
  sortDir: 'asc' | 'desc';
  page: number;
  limit: number;
}
