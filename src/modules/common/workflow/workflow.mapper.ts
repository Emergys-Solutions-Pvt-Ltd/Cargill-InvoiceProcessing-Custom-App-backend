import { toIsoDateTime } from '../../../core/utils/format.js';
import type { ConfigAuditEntry, FieldAccessEntry, Paged, StatusHistoryEntry, TransitionResult, WorkflowOption } from './workflow.models.js';

// ---- DTOs: the JSON the workflow routes return (dates as ISO 8601 UTC) ----

/** Paged list envelope used by the rest of the API: { data, totalItems, totalPages, page, limit }. */
export const toPagedDto = <T, D>(result: Paged<T>, map: (item: T) => D) => ({
  data: result.items.map(map),
  totalItems: result.totalItems,
  totalPages: result.totalPages,
  page: result.page,
  limit: result.limit,
});

export const toAuditDto = (e: ConfigAuditEntry) => ({
  id: e.id,
  tableName: e.tableName,
  rowId: e.rowId,
  action: e.action,
  oldRow: e.oldRow,
  newRow: e.newRow,
  actorUserId: e.actorUserId,
  actorName: e.actorName,
  createdAt: toIsoDateTime(e.createdAt),
});

export const toHistoryDto = (h: StatusHistoryEntry) => ({ ...h, createdAt: toIsoDateTime(h.createdAt) });

export const toOptionsDto = (status: string, rowVersion: number, options: WorkflowOption[]) => ({ status, rowVersion, options });

/**
 * Field access for the signed-in user. The app role Admin passes everything (the database does not handle Admin):
 * every listed field comes back EDITABLE with `admin: true`; a field the database does not list is still absent (an Admin
 * form should treat the screen's own field list as editable). A non-Admin gets the database result unchanged.
 */
export const toFieldAccessDto = (screen: string, fields: FieldAccessEntry[], isAdmin = false) => ({
  screen,
  admin: isAdmin,
  fields: isAdmin ? fields.map((f) => ({ ...f, access: 'EDITABLE', isDefault: false })) : fields,
});

/** The invoice is addressed by its code in the API; the uuid stays inside the server. */
export const toTransitionDto = ({ invoiceCode, invoiceId: _invoiceId, ...rest }: TransitionResult) => ({ id: invoiceCode, ...rest });
