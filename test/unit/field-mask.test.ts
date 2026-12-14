import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hiddenFieldKeys, maskHiddenFields } from '../../src/modules/common/invoices/invoices.field-mask.js';

const detail = () => ({
  id: 'INV-1', status: 'Indexing', amount: '10.00', currencyCode: 'USD', secondInvoiceNumber: 'A-1', cuit: '30-1', vendorName: 'V',
  process: { id: 'p', name: 'DV' }, assignedUser: { id: 'u', name: 'U' }, filenetId: 'F1',
  sfFields: { observation: 'obs', invoice1a2aCancel: 'c', poNumber: 'PO' },
  sjoFields: { country: { id: 'c', code: 'NIC', name: 'Nicaragua' }, idFiscal: '1' },
  sjoDetails: { ofNumber: 5, buUser: { id: 'b', name: 'B' }, ofApprover1: { id: 'o', name: 'O' }, folio: 'F' },
  rospbuFields: { country: { id: 'c', code: 'AR', name: 'Argentina' }, totalFc: 10, currency: 'ARS', timbrado: 'T' },
  rospbuDetails: { urgent: true, ofApprover2: { id: 'a', name: 'A' }, ofApprover3: { id: 'b', name: 'B' }, ofNumber: 9, codingUser: { id: 'c', name: 'C' }, exemptAmount: 3 },
});

describe('invoice detail: HIDDEN values are null', () => {
  it('hiddenFieldKeys: only HIDDEN, never the status', () => {
    assert.deepEqual(
      hiddenFieldKeys([{ fieldKey: 'a', access: 'HIDDEN' }, { fieldKey: 'b', access: 'EDITABLE' }, { fieldKey: 'status', access: 'HIDDEN' }, { fieldKey: 'c', access: 'READ_ONLY' }]),
      ['a'],
    );
  });
  it('top level, sections and aliases become null; keys stay; visible values unchanged', () => {
    const d = detail();
    const m = maskHiddenFields(d, ['amount', 'cuit', 'vendor_name', 'process_id', 'observation', 'invoice_1a_2a_cancel', 'country_id', 'of_number', 'bu_user_id', 'of_approver_id', 'currency_code', 'timbrado', 'coding_user_id', 'of_approver_2_id', 'of_number']);
    assert.equal(m.rospbuDetails.ofApprover2, null);
    assert.equal(m.rospbuDetails.ofNumber, null);
    assert.deepEqual(m.rospbuDetails.ofApprover3, { id: 'b', name: 'B' });
    assert.equal(m.amount, null);
    assert.equal(m.cuit, null);
    assert.equal(m.vendorName, null);
    assert.equal(m.process, null);
    assert.equal(m.sfFields.observation, null);
    assert.equal(m.sfFields.invoice1a2aCancel, null);
    assert.equal(m.sjoFields.country, null);
    assert.equal(m.rospbuFields.country, null);
    assert.equal(m.rospbuFields.totalFc, null);
    assert.equal(m.rospbuFields.currency, null);
    assert.equal(m.rospbuFields.timbrado, null);
    assert.equal(m.sjoDetails.ofNumber, null);
    assert.equal(m.sjoDetails.buUser, null);
    assert.equal(m.sjoDetails.ofApprover1, null);
    assert.equal(m.rospbuDetails.codingUser, null);
    assert.equal(m.currencyCode, null);
    for (const k of ['sfFields', 'sjoFields', 'sjoDetails', 'rospbuFields', 'rospbuDetails'] as const) assert.ok(k in m);
    // visible stays
    assert.equal(m.secondInvoiceNumber, 'A-1');
    assert.equal(m.filenetId, 'F1');
    assert.equal(m.sfFields.poNumber, 'PO');
    assert.equal(m.sjoFields.idFiscal, '1');
    assert.equal(m.sjoDetails.folio, 'F');
    assert.equal(m.rospbuDetails.urgent, true);
    assert.deepEqual(m.assignedUser, { id: 'u', name: 'U' });
    // the input is not changed
    assert.equal(d.amount, '10.00');
    assert.equal(d.sjoDetails.ofNumber, 5);
  });
  it('nothing hidden (Admin / full access) = the same object; an unknown column is skipped', () => {
    const d = detail();
    assert.equal(maskHiddenFields(d, []), d);
    assert.deepEqual(maskHiddenFields(d, ['no_such_column']), d);
    assert.equal(maskHiddenFields(d, ['status']).status, 'Indexing');
  });
  it('a section that is null (other apps) stays null', () => {
    const m = maskHiddenFields({ id: 'x', sjoFields: null, rospbuDetails: null, amount: 1 }, ['amount', 'country_id']);
    assert.equal(m.sjoFields, null);
    assert.equal(m.rospbuDetails, null);
    assert.equal(m.amount, null);
  });
});
