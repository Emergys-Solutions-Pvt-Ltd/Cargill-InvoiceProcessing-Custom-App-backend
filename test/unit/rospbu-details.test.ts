import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { toRospbuDetails, type RospbuDetailsResult } from '../../src/modules/rospbu/rospbu-fields/rospbu-fields.mapper.js';
import { rospbuInvoiceExtension } from '../../src/modules/rospbu/rospbu.extension.js';

const U = { id: '6f1c2d3e-4a5b-4c6d-8e7f-0123456789ab', name: 'Ana BU' };
const keys = [
  'document_type', 'sub_process', 'record_type', 'exception_category', 'rejection_category', 'exception_comment', 'pending_exception_comment', 'reject_reason',
  'approver_comments', 'flow_turn_down', 'urgent', 'is_exception', 'is_pending_exception', 'contains_vat', 'advance_payment', 'advance_number', 'authorization_code',
  'control_code', 'accounting_account', 'exempt_amount', 'discount_amount', 'ab_number', 'cuit_ab_number', 'client_email', 'email_subject', 'receiving_company',
  'service_request_id', 'bu_user', 'coding_user', 'approver', 'user',
  'of_number', 'payment_term', 'benef_alternativo', 'benef_alternativo_name',
  ...Array.from({ length: 10 }, (_v, i) => `of_approver_${i + 1}`),
];
const empty = Object.fromEntries(keys.map((k) => [k, null])) as unknown as RospbuDetailsResult;

describe('ROSPBU detail values (rospbuDetails)', () => {
  it('maps the 45 snake keys to camelCase; users as { id, name }; numerics as numbers', () => {
    assert.equal(keys.length, 45);
    const d = toRospbuDetails({ ...empty, document_type: 'DV', contains_vat: true, urgent: false, exempt_amount: '12.5', discount_amount: 3, bu_user: U, user: U, of_number: '123', payment_term: 30, benef_alternativo: 'Si', of_approver_3: U, of_approver_10: U });
    assert.equal(Object.keys(d).length, 45);
    assert.equal(d.documentType, 'DV');
    assert.equal(d.containsVat, true);
    assert.equal(d.urgent, false);
    assert.equal(d.exemptAmount, 12.5);
    assert.equal(d.discountAmount, 3);
    assert.deepEqual(d.buUser, U);
    assert.deepEqual(d.user, U);
    assert.equal(d.codingUser, null);
    assert.equal(d.advanceNumber, null);
    assert.equal(d.ofNumber, 123);
    assert.equal(d.paymentTerm, 30);
    assert.equal(d.benefAlternativo, 'Si');
    assert.equal(d.benefAlternativoName, null);
    assert.deepEqual(d.ofApprover3, U);
    assert.deepEqual(d.ofApprover10, U);
    assert.equal(d.ofApprover1, null);
  });
  it('detail adds rospbuDetails next to rospbuFields; null when the DB sends none; the extension has no list fields', () => {
    const out = rospbuInvoiceExtension.detailFields!({ rospbu_fields: null, rospbu_details: { ...empty, control_code: 'CC' } } as never);
    assert.equal((out.rospbuDetails as { controlCode: string }).controlCode, 'CC');
    assert.equal(out.rospbuFields, null);
    assert.equal(rospbuInvoiceExtension.detailFields!({ rospbu_fields: null } as never).rospbuDetails, null);
    assert.equal(rospbuInvoiceExtension.listFields, undefined);
  });
});
