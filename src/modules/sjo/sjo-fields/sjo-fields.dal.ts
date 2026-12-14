import { toDate, type DbDate } from '../../../core/db/procedures.js';
import type { SjoFieldsRow } from './sjo-fields.models.js';

// ---- Data access: sjo.udt_invoice_sjo_fields_result (sjo_fields column of usp_invoice_list /
// usp_invoice_get_by_code) (the save is sjo.usp_invoice_update_fields, invoices.dal.ts) ----

// sjo.udt_invoice_sjo_fields_result (NULL for non-SJO invoices)
export interface SjoFieldsResult {
  country_id: string;
  country_code: string;
  country_name: string;
  business_unit_id: string;
  business_unit_code: string;
  business_unit_name: string;
  erp_system_id: string;
  erp_system_code: string;
  erp_system_name: string;
  id_fiscal: string;
  ab_number: string | null;
  ab_name: string | null;
  flow_turn_down: boolean;
  critical_vendor: boolean;
  urgent_invoice: boolean;
  updated_at: DbDate | null;
}

export const mapSjoFieldsResult = (r: SjoFieldsResult): SjoFieldsRow => ({
  country: { id: r.country_id, code: r.country_code, name: r.country_name },
  businessUnit: { id: r.business_unit_id, code: r.business_unit_code, name: r.business_unit_name },
  erpSystem: { id: r.erp_system_id, code: r.erp_system_code, name: r.erp_system_name },
  idFiscal: r.id_fiscal,
  abNumber: r.ab_number,
  abName: r.ab_name,
  flowTurnDown: r.flow_turn_down,
  criticalVendor: r.critical_vendor,
  urgentInvoice: r.urgent_invoice,
  updatedAt: toDate(r.updated_at),
});

// sjo.udt_invoice_sjo_details_result (sjo_details column of usp_invoice_get_by_code only; always an object,
// every key present, null when empty; numerics arrive as JSON numbers, cuit_due_date as 'YYYY-MM-DD')
interface DbUserRef { id: string; name: string }
export interface SjoDetailsResult {
  document_type: string | null; sub_process: string | null; of_number: number | null;
  general_comment: string | null; exception_category: string | null; exception_comment: string | null;
  pending_exception_comment: string | null; rejection_category: string | null; reject_reason: string | null;
  approver_comments: string | null; numero_documento: string | null; instruction: string | null;
  payment_term: number | null; payment_instrument: string | null; cuit_due_date: string | null;
  rfc_receptor: string | null; receiving_company: string | null; folio: string | null;
  invoice_subtotal: number | null; payment_form: string | null; payment_method: string | null;
  status_ap: string | null; onbase_folder: string | null;
  bu_user: DbUserRef | null; coding_user: DbUserRef | null; approver: DbUserRef | null; of_approver: DbUserRef | null;
}

const userRef = (u: DbUserRef | null | undefined) => (u ? { id: u.id, name: u.name } : null);
const num = (v: number | string | null | undefined) => (v === null || v === undefined ? null : Number(v));

export const mapSjoDetailsResult = (r: SjoDetailsResult) => ({
  documentType: r.document_type ?? null, subProcess: r.sub_process ?? null, ofNumber: num(r.of_number),
  generalComment: r.general_comment ?? null, exceptionCategory: r.exception_category ?? null,
  exceptionComment: r.exception_comment ?? null, pendingExceptionComment: r.pending_exception_comment ?? null,
  rejectionCategory: r.rejection_category ?? null, rejectReason: r.reject_reason ?? null,
  approverComments: r.approver_comments ?? null, numeroDocumento: r.numero_documento ?? null,
  instruction: r.instruction ?? null, paymentTerm: num(r.payment_term), paymentInstrument: r.payment_instrument ?? null,
  cuitDueDate: r.cuit_due_date ?? null,
  rfcReceptor: r.rfc_receptor ?? null, receivingCompany: r.receiving_company ?? null, folio: r.folio ?? null,
  invoiceSubtotal: num(r.invoice_subtotal), paymentForm: r.payment_form ?? null, paymentMethod: r.payment_method ?? null,
  statusAp: r.status_ap ?? null, onbaseFolder: r.onbase_folder ?? null,
  buUser: userRef(r.bu_user), codingUser: userRef(r.coding_user), approver: userRef(r.approver), ofApprover1: userRef(r.of_approver),
});
