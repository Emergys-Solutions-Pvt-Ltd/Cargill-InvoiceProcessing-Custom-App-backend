import { z } from 'zod';
import {
  amountSchema,
  blankToNull,
  createInvoiceCommonFields,
  cuitSchema,
  optionalText,
} from '../../common/invoices/invoices.schemas.js';

// ---- Request validation for the ROSPBU invoice fields ("ROSPBU Invoice Edit" page) ----

const optionalDate = z
  .preprocess(blankToNull, z.iso.date('Use the format YYYY-MM-DD').nullable().optional())
  .transform((v) => v ?? null);

const optionalNumber = z
  .preprocess(blankToNull, z.coerce.number().nonnegative().max(1e15).nullable().optional())
  .transform((v) => v ?? null);

/**
 * ROSPBU Create Invoice / Bulk Upload. Every ROSPBU field is optional. País / BU / ERP are the code
 * or name of a Configuration item; BU and ERP need a País (they are picked after it). Vendor / CUIT
 * are optional (given together), Total de la FC is the invoice amount (0 when empty).
 */
export const rospbuCreateInvoiceSchema = z
  .object({
    ...createInvoiceCommonFields,
    vendorName: optionalText(255),
    cuit: z.preprocess(blankToNull, cuitSchema.nullable().optional()).transform((v) => v ?? null),
    amount: z.preprocess(blankToNull, amountSchema.nullable().optional()).transform((v) => v ?? null),
    country: optionalText(150),
    businessUnit: optionalText(150),
    erp: optionalText(150),
    retencion: optionalText(50),
    codigoImputacion: optionalText(255),
    nroAr: optionalText(50),
    cantidad: optionalNumber,
    producto: optionalText(255),
    np: optionalText(4000),
    nroRemito: optionalText(50),
    filial: optionalText(100),
    additionalInfo: optionalText(1000),
    numeroDocumento: optionalText(50),
    generalComment: optionalText(1000),
    invoiceDate: optionalDate,
    centroEmisor: optionalText(20),
    dueDate: optionalDate,
    currency: z
      .preprocess(blankToNull, z.string().trim().regex(/^[A-Za-z]{3}$/, 'Use a 3-letter currency code').nullable().optional())
      .transform((v) => (v ? v.toUpperCase() : null)),
    poNumber: optionalText(50),
    instrumentoPago: optionalText(100),
    timbrado: optionalText(50),
    bpNumber: optionalText(50),
    numeroLiquidacion: optionalText(50),
    branchPlant: optionalText(100),
    tipoOperacion: optionalText(100),
  })
  .refine((v) => v.country || (!v.businessUnit && !v.erp), { message: 'Select a País before BU / ERP', path: ['country'] });

export type RospbuCreateInvoiceInput = z.infer<typeof rospbuCreateInvoiceSchema>;
