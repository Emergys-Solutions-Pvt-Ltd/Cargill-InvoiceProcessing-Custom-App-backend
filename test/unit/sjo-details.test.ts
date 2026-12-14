import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mapSjoDetailsResult, type SjoDetailsResult } from '../../src/modules/sjo/sjo-fields/sjo-fields.dal.js';
import { sjoInvoiceExtension } from '../../src/modules/sjo/sjo.extension.js';

const U = { id: '6f1c2d3e-4a5b-4c6d-8e7f-0123456789ab', name: 'Ana Coding' };
const empty = Object.fromEntries([
  'document_type', 'sub_process', 'of_number', 'general_comment', 'exception_category', 'exception_comment', 'pending_exception_comment',
  'rejection_category', 'reject_reason', 'approver_comments', 'numero_documento', 'instruction', 'payment_term', 'payment_instrument',
  'cuit_due_date', 'rfc_receptor', 'receiving_company', 'folio', 'invoice_subtotal', 'payment_form', 'payment_method', 'status_ap',
  'onbase_folder', 'bu_user', 'coding_user', 'approver', 'of_approver',
].map((k) => [k, null])) as unknown as SjoDetailsResult;

describe('SJO detail values (sjoDetails)', () => {
  it('maps 27 snake keys to camelCase; users as { id, name }; of_approver -> ofApprover1', () => {
    const d = mapSjoDetailsResult({ ...empty, document_type: 'Financial Order', of_number: 123, payment_term: 30.5, cuit_due_date: '2026-12-01', coding_user: U, of_approver: U });
    assert.equal(Object.keys(d).length, 27);
    assert.equal(d.documentType, 'Financial Order');
    assert.equal(d.ofNumber, 123);
    assert.equal(d.paymentTerm, 30.5);
    assert.equal(d.cuitDueDate, '2026-12-01');
    assert.deepEqual(d.codingUser, U);
    assert.deepEqual(d.ofApprover1, U);
    assert.equal(d.buUser, null);
    assert.equal(d.folio, null);
  });
  it('detail adds sjoDetails; list does not; null when the DB sends none', () => {
    const sjoDetails = sjoInvoiceExtension.detailFields!({ sjo_fields: null, sjo_details: { ...empty, folio: 'F1' } } as never);
    assert.equal((sjoDetails.sjoDetails as { folio: string }).folio, 'F1');
    assert.equal(sjoDetails.sjoFields, null);
    assert.equal(sjoInvoiceExtension.detailFields!({ sjo_fields: null } as never).sjoDetails, null);
    assert.equal('sjoDetails' in sjoInvoiceExtension.listFields!({ sjo_fields: null, sjo_details: empty } as never), false);
  });
});
