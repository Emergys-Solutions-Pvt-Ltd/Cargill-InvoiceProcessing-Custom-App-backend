import { toIsoDateTime } from '../../../core/utils/format.js';
import type { InvoiceView } from './invoice-views.models.js';

/** API DTO of an invoice list view. id null = the built-in "All Invoices" view. Timestamps are ISO 8601 UTC. */
export const toInvoiceViewDto = (v: InvoiceView) => ({
  id: v.id,
  name: v.name,
  isBuiltIn: v.id === null,
  isPublic: v.isPublic,
  isOwner: v.isOwner,
  /** Columns (invoice_code first), filters, show, time frame, sort. */
  definition: v.definition,
  createdBy: v.createdById ? { id: v.createdById, name: v.createdByName ?? '' } : null,
  createdAt: toIsoDateTime(v.createdAt),
  updatedAt: toIsoDateTime(v.updatedAt),
});
