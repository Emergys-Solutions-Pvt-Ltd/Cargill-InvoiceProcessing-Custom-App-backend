import type { InvoiceAppExtension } from '../common/invoices/invoice-extensions.js';
import { toRospbuDetails, toRospbuFields, type RospbuDetailsResult, type RospbuFieldsResult } from './rospbu-fields/rospbu-fields.mapper.js';
import { rospbuCreateInvoiceSchema, type RospbuCreateInvoiceInput } from './rospbu-fields/rospbu-fields.schemas.js';
import { rospbuCreateColumns } from './rospbu-fields/rospbu-fields.service.js';

/**
 * ROSPBU Invoice Processing: the "ROSPBU Invoice Edit" fields (País, BU, ERP, Retención, Código
 * Imputación, ... G_TIPO_OPER). Create Invoice accepts them (all optional) and Invoice Detail
 * returns them as rospbuFields, plus rospbuDetails (31 more values, detail only).
 */
export const rospbuInvoiceExtension: InvoiceAppExtension = {
  applicationCode: 'ROSPBU',
  detailFields: (data) => {
    const raw = data.rospbu_fields as RospbuFieldsResult | null | undefined;
    const details = data.rospbu_details as RospbuDetailsResult | null | undefined;
    // rospbuDetails: detail only (never in the list); read-only view, the save is the field-access PATCH
    return { rospbuFields: raw ? toRospbuFields(raw) : null, rospbuDetails: details ? toRospbuDetails(details) : null };
  },
  create: {
    schema: rospbuCreateInvoiceSchema,
    extraColumns: (input) => rospbuCreateColumns(input as RospbuCreateInvoiceInput),
  },
};
