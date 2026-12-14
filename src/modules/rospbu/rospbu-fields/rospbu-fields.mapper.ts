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

// ---- rospbu_details column of rospbu.usp_invoice_get_by_code (rospbu.ufn_invoice_rospbu_details; DETAIL only, never the list).
// Always an object, all 45 keys present, null when empty; numerics arrive as JSON numbers. ----

interface DbUserRef { id: string; name: string }

export interface RospbuDetailsResult {
  document_type: string | null; sub_process: string | null; record_type: string | null;
  exception_category: string | null; rejection_category: string | null;
  exception_comment: string | null; pending_exception_comment: string | null; reject_reason: string | null; approver_comments: string | null;
  flow_turn_down: boolean | null; urgent: boolean | null; is_exception: boolean | null; is_pending_exception: boolean | null;
  contains_vat: boolean | null; advance_payment: boolean | null;
  advance_number: string | null; authorization_code: string | null; control_code: string | null; accounting_account: string | null;
  exempt_amount: number | string | null; discount_amount: number | string | null;
  ab_number: string | null; cuit_ab_number: string | null; client_email: string | null; email_subject: string | null;
  receiving_company: string | null; service_request_id: string | null;
  bu_user: DbUserRef | null; coding_user: DbUserRef | null; approver: DbUserRef | null; user: DbUserRef | null;
  // H-PD-PB-010
  of_number: number | string | null; payment_term: number | string | null;
  benef_alternativo: string | null; benef_alternativo_name: string | null;
  of_approver_1: DbUserRef | null; of_approver_2: DbUserRef | null; of_approver_3: DbUserRef | null; of_approver_4: DbUserRef | null; of_approver_5: DbUserRef | null;
  of_approver_6: DbUserRef | null; of_approver_7: DbUserRef | null; of_approver_8: DbUserRef | null; of_approver_9: DbUserRef | null; of_approver_10: DbUserRef | null;
}

const userRef = (u: DbUserRef | null | undefined) => (u ? { id: u.id, name: u.name } : null);
const orNull = <T>(v: T | null | undefined) => v ?? null;

/** ROSPBU detail values the screen needs besides invoice / rospbuFields (camelCase; users as { id, name } or null). */
export const toRospbuDetails = (r: RospbuDetailsResult) => ({
  documentType: orNull(r.document_type), subProcess: orNull(r.sub_process), recordType: orNull(r.record_type),
  exceptionCategory: orNull(r.exception_category), rejectionCategory: orNull(r.rejection_category),
  exceptionComment: orNull(r.exception_comment), pendingExceptionComment: orNull(r.pending_exception_comment),
  rejectReason: orNull(r.reject_reason), approverComments: orNull(r.approver_comments),
  flowTurnDown: orNull(r.flow_turn_down), urgent: orNull(r.urgent), isException: orNull(r.is_exception),
  isPendingException: orNull(r.is_pending_exception), containsVat: orNull(r.contains_vat), advancePayment: orNull(r.advance_payment),
  advanceNumber: orNull(r.advance_number), authorizationCode: orNull(r.authorization_code), controlCode: orNull(r.control_code),
  accountingAccount: orNull(r.accounting_account),
  exemptAmount: num(r.exempt_amount ?? null), discountAmount: num(r.discount_amount ?? null),
  abNumber: orNull(r.ab_number), cuitAbNumber: orNull(r.cuit_ab_number), clientEmail: orNull(r.client_email),
  emailSubject: orNull(r.email_subject), receivingCompany: orNull(r.receiving_company), serviceRequestId: orNull(r.service_request_id),
  buUser: userRef(r.bu_user), codingUser: userRef(r.coding_user), approver: userRef(r.approver), user: userRef(r.user),
  ofNumber: num(r.of_number ?? null), paymentTerm: num(r.payment_term ?? null),
  benefAlternativo: orNull(r.benef_alternativo), benefAlternativoName: orNull(r.benef_alternativo_name),
  ofApprover1: userRef(r.of_approver_1), ofApprover2: userRef(r.of_approver_2), ofApprover3: userRef(r.of_approver_3), ofApprover4: userRef(r.of_approver_4),
  ofApprover5: userRef(r.of_approver_5), ofApprover6: userRef(r.of_approver_6), ofApprover7: userRef(r.of_approver_7), ofApprover8: userRef(r.of_approver_8),
  ofApprover9: userRef(r.of_approver_9), ofApprover10: userRef(r.of_approver_10),
});
