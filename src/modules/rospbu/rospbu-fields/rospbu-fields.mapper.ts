// ---- rospbu_fields column of rospbu.usp_invoice_get_by_code (rospbu.ufn_invoice_rospbu_fields) -> API ----

interface LookupRef {
  id: string;
  code: string;
  name: string;
}

/** rospbu.ufn_invoice_rospbu_fields JSON (snake_case keys) */
export interface RospbuFieldsResult {
  country: LookupRef | null;
  business_unit: LookupRef | null;
  erp_system: LookupRef | null;
  retencion: string;
  codigo_imputacion: string | null;
  nro_ar: string | null;
  cantidad: number | string | null;
  producto: string | null;
  np: string | null;
  nro_remito: string | null;
  filial: string | null;
  additional_info: string | null;
  numero_documento: string | null;
  general_comment: string | null;
  total_fc: number | string | null;
  invoice_date: string | null;
  centro_emisor: string | null;
  due_date: string | null;
  currency_code: string | null;
  po_number: string | null;
  instrumento_pago: string | null;
  timbrado: string | null;
  bp_number: string | null;
  numero_liquidacion: string | null;
  branch_plant: string | null;
  tipo_operacion: string | null;
}

const num = (v: number | string | null) => (v === null || v === undefined ? null : Number(v));

/** ROSPBU Invoice Edit fields (null for other apps); País / BU / ERP as { id, code, name } or null. */
export const toRospbuFields = (r: RospbuFieldsResult) => ({
  country: r.country,
  businessUnit: r.business_unit,
  erpSystem: r.erp_system,
  retencion: r.retencion,
  codigoImputacion: r.codigo_imputacion,
  nroAr: r.nro_ar,
  cantidad: num(r.cantidad),
  producto: r.producto,
  np: r.np,
  nroRemito: r.nro_remito,
  filial: r.filial,
  additionalInfo: r.additional_info,
  numeroDocumento: r.numero_documento,
  generalComment: r.general_comment,
  totalFc: num(r.total_fc),
  invoiceDate: r.invoice_date,
  centroEmisor: r.centro_emisor,
  dueDate: r.due_date,
  currency: r.currency_code?.trim() ?? null,
  poNumber: r.po_number,
  instrumentoPago: r.instrumento_pago,
  timbrado: r.timbrado,
  bpNumber: r.bp_number,
  numeroLiquidacion: r.numero_liquidacion,
  branchPlant: r.branch_plant,
  tipoOperacion: r.tipo_operacion,
});
