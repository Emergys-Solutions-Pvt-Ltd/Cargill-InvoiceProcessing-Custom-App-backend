import type { InvoiceAppExtension } from '../common/invoices/invoice-extensions.js';
import { mapSjoDetailsResult, mapSjoFieldsResult, type SjoDetailsResult, type SjoFieldsResult } from './sjo-fields/sjo-fields.dal.js';
import { toSjoFields } from './sjo-fields/sjo-fields.mapper.js';
import { sjoCreateInvoiceSchema, type SjoCreateInvoiceInput } from './sjo-fields/sjo-fields.schemas.js';
import { sjoCreateColumns } from './sjo-fields/sjo-fields.service.js';

const sjoFieldsOf = (data: Record<string, unknown>) => {
  const raw = data.sjo_fields as SjoFieldsResult | null | undefined;
  return { sjoFields: raw ? toSjoFields(mapSjoFieldsResult(raw)) : null };
};

/** Detail only: sjoDetails (27 more SJO columns, read-only view; the save is the field-access patch). */
const sjoDetailsOf = (data: Record<string, unknown>) => {
  const raw = data.sjo_details as SjoDetailsResult | null | undefined;
  return { ...sjoFieldsOf(data), sjoDetails: raw ? mapSjoDetailsResult(raw) : null };
};

/**
 * SJO Invoice Processing: Country, BU, ERP, ID Fiscal, A.B. Number / Name and the Flow Turn Down /
 * Critical Vendor / Urgent Invoice flags (sjoFields on list and detail, null for other apps; sjoDetails on detail only),
 * and SJO-specific Create Invoice rules. Invoice Details "Save" is the common field-access patch (invoices.sjo-fields.ts).
 */
export const sjoInvoiceExtension: InvoiceAppExtension = {
  applicationCode: 'SJO',
  listFields: sjoFieldsOf,
  detailFields: sjoDetailsOf,
  create: {
    schema: sjoCreateInvoiceSchema,
    extraColumns: (input) => sjoCreateColumns(input as SjoCreateInvoiceInput),
  },
};
