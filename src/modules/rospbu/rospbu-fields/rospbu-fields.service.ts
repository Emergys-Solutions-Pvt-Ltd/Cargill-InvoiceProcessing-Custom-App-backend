import type { RospbuCreateInvoiceInput } from './rospbu-fields.schemas.js';

// ---- Business rules of the ROSPBU invoice fields ----

/**
 * The ROSPBU columns of rospbu.udt_invoice_input for Create Invoice / Bulk Upload;
 * rospbu.usp_invoice_create_batch resolves País / BU / ERP (code or name) and applies the defaults
 * (Retención "No aplica", currency ARS, amount 0).
 */
export const rospbuCreateColumns = (input: RospbuCreateInvoiceInput): Record<string, unknown> => ({
  rospbu_country: input.country,
  rospbu_business_unit: input.businessUnit,
  rospbu_erp: input.erp,
  retencion: input.retencion,
  codigo_imputacion: input.codigoImputacion,
  nro_ar: input.nroAr,
  cantidad: input.cantidad,
  producto: input.producto,
  np: input.np,
  nro_remito: input.nroRemito,
  filial: input.filial,
  additional_info: input.additionalInfo,
  numero_documento: input.numeroDocumento,
  general_comment: input.generalComment,
  invoice_date: input.invoiceDate,
  centro_emisor: input.centroEmisor,
  due_date: input.dueDate,
  currency_code: input.currency,
  po_number: input.poNumber,
  instrumento_pago: input.instrumentoPago,
  timbrado: input.timbrado,
  bp_number: input.bpNumber,
  numero_liquidacion: input.numeroLiquidacion,
  branch_plant: input.branchPlant,
  tipo_operacion: input.tipoOperacion,
});
