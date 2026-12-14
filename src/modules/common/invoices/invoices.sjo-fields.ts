import { z } from 'zod';
import { camelToSnake, fieldValue } from './invoices.gp-fields.js';

// SJO Invoice Details "Save": the invoice columns the SJO field-access rules can make EDITABLE / REQUIRED
// (H-DB-BE-010: sjo.usp_invoice_update_fields, whitelist of 25). Same PATCH contract as GP (invoices.gp-fields.ts): only the
// keys sent are touched, null clears; the database decides access, required, values and version and answers 400 { fieldErrors }.
// `status` is NOT here (POST .../transitions); neither are the assignees (PUT .../assignees/:roleCode) nor the On Base fields.

/** camelCase body key -> database column (= the `fieldKey` of GET .../field-access, which the catalog names in camelCase `uiFieldId`) */
export const SJO_SAVE_FIELDS = [
  'abName', 'abNumber', 'amount', 'buUserId', 'businessUnitId', 'codingUserId', 'countryId', 'criticalVendor', 'currencyCode', 'documentType',
  'erpSystemId', 'exceptionCategory', 'exceptionComment', 'flowTurnDown', 'generalComment', 'idFiscal', 'invoiceDate', 'ofNumber',
  'pendingExceptionComment', 'processId', 'rejectReason', 'rejectionCategory', 'secondInvoiceNumber', 'subProcess', 'urgentInvoice',
] as const;

/** Strict: an unknown key is a 400 naming it. All keys optional (patch). */
export const sjoDetailsFields = z.strictObject({
  ...Object.fromEntries(SJO_SAVE_FIELDS.map((k) => [k, fieldValue.optional()])),
  /** Quote the rowVersion you read: 409 when the invoice changed meanwhile. */
  expectedVersion: z.number().int().min(1).optional(),
  status: z.undefined({ error: 'status cannot be saved with the details; use POST /invoices/:invoiceId/transitions' }).optional(),
  assignedUserId: z.undefined({ error: 'assignedUserId is not saved with the details; use PUT /invoices/:invoiceId/assignees/ASSIGNED_USER' }).optional(),
});

/** Body -> `p_fields` (snake_case columns, only the keys sent) */
export const toSjoFieldColumns = (body: Record<string, unknown>): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  for (const key of SJO_SAVE_FIELDS) if (body[key] !== undefined) out[camelToSnake(key)] = body[key];
  return out;
};
