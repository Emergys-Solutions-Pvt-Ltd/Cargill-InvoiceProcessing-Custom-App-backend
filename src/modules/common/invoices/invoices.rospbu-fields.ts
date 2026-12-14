import { z } from 'zod';
import { fieldValue, gpColumn } from './invoices.gp-fields.js';

// ROSPBU Invoice Details "Save": the invoice columns the ROSPBU field-access rules can make EDITABLE / REQUIRED
// (H-PD-PB-008: rospbu.usp_invoice_update_fields, whitelist of 62 columns incl. `cuit`). Same PATCH contract as GP / SJO
// (invoices.gp-fields.ts, invoices.sjo-fields.ts): only the keys sent are touched, null clears; the database decides access,
// required, values and version and answers 400 { fieldErrors }.
// `status` is NOT here (POST .../transitions); neither are the assignees (PUT .../assignees/:roleCode).

/** camelCase body key -> database column (= the `fieldKey` of GET .../field-access, which the catalog names in camelCase `uiFieldId`) */
export const ROSPBU_SAVE_FIELDS = [
  'additionalInfo', 'advanceNumber', 'advancePayment', 'amount', 'approverId', 'authorizationCode', 'bpNumber', 'branchPlant', 'buUserId',
  'businessUnitId', 'cantidad', 'centroEmisor', 'codigoImputacion', 'codingUserId', 'containsVat', 'controlCode', 'countryId', 'cuit',
  'currencyCode', 'discountAmount', 'documentType', 'dueDate', 'erpSystemId', 'exceptionCategory', 'exceptionComment', 'exemptAmount',
  'filial', 'flowTurnDown', 'generalComment', 'instrumentoPago', 'invoiceDate', 'np', 'nroAr', 'nroRemito', 'numeroDocumento',
  'numeroLiquidacion', 'pendingExceptionComment', 'poNumber', 'processId', 'producto', 'rejectReason', 'rejectionCategory', 'retencion',
  'secondInvoiceNumber', 'subProcess', 'timbrado', 'tipoOperacion', 'urgent',
  // H-PD-PB-010: OF number, OF approvers 1-10, Benef. Alternativo (+ name), Plazo de Pago
  'ofNumber', 'ofApprover1Id', 'ofApprover2Id', 'ofApprover3Id', 'ofApprover4Id', 'ofApprover5Id', 'ofApprover6Id', 'ofApprover7Id', 'ofApprover8Id',
  'ofApprover9Id', 'ofApprover10Id', 'benefAlternativo', 'benefAlternativoName', 'paymentTerm',
] as const;

/** Strict: an unknown key is a 400 naming it. All keys optional (patch). */
export const rospbuDetailsFields = z.strictObject({
  ...Object.fromEntries(ROSPBU_SAVE_FIELDS.map((k) => [k, fieldValue.optional()])),
  /** Quote the rowVersion you read: 409 when the invoice changed meanwhile. */
  expectedVersion: z.number().int().min(1).optional(),
  status: z.undefined({ error: 'status cannot be saved with the details; use POST /invoices/:invoiceId/transitions' }).optional(),
  assignedUserId: z.undefined({ error: 'assignedUserId is not saved with the details; use PUT /invoices/:invoiceId/assignees/ASSIGNED_USER' }).optional(),
});

/** Body -> `p_fields` (snake_case columns, only the keys sent) */
export const toRospbuFieldColumns = (body: Record<string, unknown>): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  for (const key of ROSPBU_SAVE_FIELDS) if (body[key] !== undefined) out[gpColumn(key)] = body[key];
  return out;
};
