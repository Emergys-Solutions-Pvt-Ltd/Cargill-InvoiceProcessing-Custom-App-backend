import { z } from 'zod';

// GP Invoice Details "Save": the invoice columns the field-access rules can make EDITABLE / REQUIRED
// (H-DB-BE-007 / H-DB-BE-008), plus `cuit` (re-points the vendor). The body is a PATCH: only the keys sent are touched,
// null clears. Values are only shape-checked here; types, lengths, access and required are decided by
// gpp.usp_invoice_update_fields, which answers 400 with { fieldErrors } (keys camelCased by the DAL).
// `status` is NOT here (POST .../transitions) and neither is assignedUserId (PUT .../assignees/:roleCode).

/** camelCase body key -> database column (the `fieldKey` GET .../field-access returns) */
export const GP_SAVE_FIELDS = [
  'accountingRegister', 'additionalInfo', 'adjustmentApproval', 'adjustmentDoc', 'amount', 'branchPlant', 'cantidad', 'caeExpirationDate',
  'caeNumber', 'center', 'claimNumber', 'codeOfImputation', 'codeOfImputationStr', 'codeType', 'costCenter', 'cuit', 'currencyCode',
  'destinationCityId', 'drei', 'dueDateInvoice', 'exchangeRate', 'filenetId', 'firstInvoiceNumber', 'firstInvoiceNumberCancel', 'hasPo',
  'installmentPayment', 'invoice1a2aCancel', 'invoiceDate', 'invoiceType', 'isDistribution', 'isHighPriority', 'isInvoicePaid', 'jdeNumber',
  'nroDeO6', 'observation', 'orderType', 'originCityId', 'poNumber', 'processId', 'producto', 'rejectObservation', 'rejectReason',
  'secondInvoiceNumber', 'secondInvoiceNumberCancel', 'subProcess', 'x1Number',
] as const;

export const camelToSnake = (key: string) => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
export const snakeToCamel = (key: string) => key.replace(/_([a-z0-9])/g, (_m, c: string) => c.toUpperCase());

/** Database column names where the plain camel <-> snake rule gives another spelling (digits) */
const COLUMN_OVERRIDES: Record<string, string> = {
  invoice1a2aCancel: 'invoice_1a_2a_cancel',
  x1Number: 'x1_number',
  nroDeO6: 'nro_de_o6',
  // ROSPBU OF approvers 1-10 (rospbu_invoices.of_approver_N_id)
  ...Object.fromEntries(Array.from({ length: 10 }, (_v, i) => [`ofApprover${i + 1}Id`, `of_approver_${i + 1}_id`])),
};
const FIELD_OVERRIDES_REVERSE = Object.fromEntries(Object.entries(COLUMN_OVERRIDES).map(([camel, snake]) => [snake, camel]));

export const gpColumn = (key: string) => COLUMN_OVERRIDES[key] ?? camelToSnake(key);
export const gpKey = (column: string) => FIELD_OVERRIDES_REVERSE[column] ?? snakeToCamel(column);

export const fieldValue = z.union([z.string(), z.number(), z.boolean(), z.null()]);

/** Strict: an unknown key is a 400 naming it. All keys optional (patch). */
export const gpDetailsFields = z.strictObject({
  ...Object.fromEntries(GP_SAVE_FIELDS.map((k) => [k, fieldValue.optional()])),
  /** Quote the rowVersion you read: 409 when the invoice changed meanwhile. */
  expectedVersion: z.number().int().min(1).optional(),
  status: z.undefined({ error: 'status cannot be saved with the details; use POST /invoices/:invoiceId/transitions' }).optional(),
  assignedUserId: z.undefined({ error: 'assignedUserId is no longer saved with the details; use PUT /invoices/:invoiceId/assignees/ASSIGNED_USER' }).optional(),
});

/** Body -> `p_fields` (snake_case columns, only the keys sent) */
export const toGpFields = (body: Record<string, unknown>): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  for (const key of GP_SAVE_FIELDS) if (body[key] !== undefined) out[gpColumn(key)] = body[key];
  return out;
};

/** `fieldErrors` from the function's DETAIL ({ "fieldErrors": { "amount": "..." } }) with camelCase keys; null when DETAIL is not that JSON */
export const parseFieldErrors = (detail: unknown): Record<string, string> | null => {
  if (typeof detail !== 'string') return null;
  try {
    const parsed = JSON.parse(detail) as { fieldErrors?: Record<string, unknown> };
    if (!parsed || typeof parsed.fieldErrors !== 'object' || parsed.fieldErrors === null) return null;
    return Object.fromEntries(Object.entries(parsed.fieldErrors).map(([k, v]) => [gpKey(k), String(v)]));
  } catch {
    return null;
  }
};
