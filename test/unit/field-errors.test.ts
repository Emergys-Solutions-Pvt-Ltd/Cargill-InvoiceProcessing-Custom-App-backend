import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { z } from 'zod';
import { pool } from '../../src/core/db/pool.js';
import { dbErrorToFieldHttpError, parseDbFieldErrors, snakeToCamel, zodFieldErrorCodes } from '../../src/core/http/field-errors.js';
import { HttpError } from '../../src/core/http/http-error.js';
import { parse } from '../../src/core/http/validate.js';
import { gpKey } from '../../src/modules/common/invoices/invoices.gp-fields.js';
import { updateInvoiceFields } from '../../src/modules/common/invoices/invoices.dal.js';

afterEach(() => mock.restoreAll());

const DETAIL = JSON.stringify({
  fieldErrors: { first_invoice_number: 'Too long (max 5 characters)', id_fiscal: 'No vendor with this CUIT' },
  fieldErrorCodes: {
    first_invoice_number: { code: 'too_long', params: { max: 5 } },
    id_fiscal: { code: 'unknown_cuit' },
  },
});

describe('parseDbFieldErrors: DETAIL -> camelCase fieldErrors + fieldErrorCodes', () => {
  it('maps both objects with the same keys', () => {
    const r = parseDbFieldErrors(DETAIL);
    assert.deepEqual(r?.fieldErrors, { firstInvoiceNumber: 'Too long (max 5 characters)', idFiscal: 'No vendor with this CUIT' });
    assert.deepEqual(r?.fieldErrorCodes, {
      firstInvoiceNumber: { code: 'too_long', params: { max: 5 } },
      idFiscal: { code: 'unknown_cuit' },
    });
  });

  it('has no fieldErrorCodes key when the database sent none (schema latam)', () => {
    const r = parseDbFieldErrors('{"fieldErrors":{"amount":"Cannot be negative"}}');
    assert.deepEqual(r, { fieldErrors: { amount: 'Cannot be negative' } });
    assert.equal('fieldErrorCodes' in r!, false);
  });

  it('ignores malformed code entries and drops empty params', () => {
    const r = parseDbFieldErrors('{"fieldErrors":{"a_b":"x","c":"y"},"fieldErrorCodes":{"a_b":{"code":"too_long","params":{}},"c":"oops"}}');
    assert.deepEqual(r?.fieldErrorCodes, { aB: { code: 'too_long' } });
  });

  it('returns null for DETAIL that is not field errors', () => {
    assert.equal(parseDbFieldErrors(undefined), null);
    assert.equal(parseDbFieldErrors('not json'), null);
    assert.equal(parseDbFieldErrors('{"other":1}'), null);
  });

  it('uses the given key mapper (GP overrides)', () => {
    const r = parseDbFieldErrors('{"fieldErrors":{"invoice_1a_2a_cancel":"Read-only"},"fieldErrorCodes":{"invoice_1a_2a_cancel":{"code":"read_only"}}}', gpKey);
    assert.deepEqual(Object.keys(r!.fieldErrors), Object.keys(r!.fieldErrorCodes!));
  });

  it('snakeToCamel', () => assert.equal(snakeToCamel('line_description'), 'lineDescription'));
});

describe('dbErrorToFieldHttpError', () => {
  it('turns a CA400 with field errors into a 400 with details', () => {
    const e = dbErrorToFieldHttpError(Object.assign(new Error('Cannot save'), { code: 'CA400', detail: DETAIL }));
    assert.ok(e instanceof HttpError);
    assert.equal(e.status, 400);
    const d = e.details as { formErrors: string[]; fieldErrors: object; fieldErrorCodes: object };
    assert.deepEqual(d.formErrors, []);
    assert.deepEqual(Object.keys(d.fieldErrors), Object.keys(d.fieldErrorCodes));
  });

  it('returns null for other errors', () => {
    assert.equal(dbErrorToFieldHttpError(Object.assign(new Error('x'), { code: 'CA404' })), null);
    assert.equal(dbErrorToFieldHttpError(Object.assign(new Error('x'), { code: 'CA400', detail: 'plain' })), null);
    assert.equal(dbErrorToFieldHttpError(new Error('x')), null);
  });
});

describe('updateInvoiceFields: passes the codes through', () => {
  it('400 with fieldErrors and fieldErrorCodes (same keys)', async () => {
    const err = Object.assign(new Error('Cannot save: first_invoice_number (Too long (max 5 characters)).'), { code: 'CA400', detail: DETAIL });
    // callFunctionAs runs on a pooled client: BEGIN / set actor succeed, the function call raises
    mock.method(pool, 'connect', async () => ({
      query: async (sql: string) => {
        if (/invoice_update_fields/.test(sql)) throw err;
        return { rows: [] };
      },
      release: () => undefined,
    }));
    await assert.rejects(
      () => updateInvoiceFields('gpp', 'DMY-GP-0001', '00000000-0000-4000-8000-000000000001', { first_invoice_number: '123456' }, 1),
      (e: unknown) => {
        const d = (e as HttpError).details as { fieldErrors: Record<string, string>; fieldErrorCodes: Record<string, unknown> };
        assert.equal((e as HttpError).status, 400);
        assert.deepEqual(Object.keys(d.fieldErrors), Object.keys(d.fieldErrorCodes));
        assert.deepEqual(d.fieldErrorCodes.firstInvoiceNumber, { code: 'too_long', params: { max: 5 } });
        return true;
      },
    );
  });
});

describe('zod errors get codes with the same keys as fieldErrors', () => {
  const schema = z.object({
    name: z.string().min(1).max(5),
    qty: z.number().min(1).max(10),
    id: z.uuid(),
    mail: z.email().optional(),
    kind: z.enum(['a', 'b']).optional(),
    note: z.string().min(3).optional(),
  }).strict();

  const run = (input: unknown) => {
    try {
      parse(schema, input);
    } catch (e) {
      return (e as HttpError).details as { formErrors: string[]; fieldErrors: Record<string, string[]>; fieldErrorCodes: Record<string, { code: string; params?: object }> };
    }
    throw new Error('expected a 400');
  };

  it('too_long / too_big / required / invalid_type / invalid_uuid / invalid_email / invalid_value / too_short', () => {
    const d = run({ name: 'abcdef', qty: 11, mail: 'nope', kind: 'z', note: 'x', id: 'bad' });
    assert.deepEqual(d.fieldErrorCodes.name, { code: 'too_long', params: { max: 5 } });
    assert.deepEqual(d.fieldErrorCodes.qty, { code: 'too_big', params: { max: 10, inclusive: true } });
    assert.deepEqual(d.fieldErrorCodes.id, { code: 'invalid_uuid' });
    assert.deepEqual(d.fieldErrorCodes.mail, { code: 'invalid_email' });
    assert.equal(d.fieldErrorCodes.kind?.code, 'invalid_value');
    assert.deepEqual(d.fieldErrorCodes.note, { code: 'too_short', params: { min: 3 } });
    for (const k of Object.keys(d.fieldErrors)) assert.ok(d.fieldErrorCodes[k], `code for ${k}`);
  });

  it('a missing key is required, a wrong type is invalid_type', () => {
    const d = run({ qty: 'x', id: '00000000-0000-4000-8000-000000000000' });
    assert.deepEqual(d.fieldErrorCodes.name, { code: 'required' });
    assert.deepEqual(d.fieldErrorCodes.qty, { code: 'invalid_type', params: { expected: 'number' } });
  });

  it('an empty required string is required', () => {
    const d = run({ name: '', qty: 5, id: '00000000-0000-4000-8000-000000000000' });
    assert.deepEqual(d.fieldErrorCodes.name, { code: 'required' });
  });

  it('an unknown key gets unknown_field', () => {
    const d = run({ name: 'a', qty: 5, id: '00000000-0000-4000-8000-000000000000', extra: 1 });
    assert.deepEqual(d.fieldErrorCodes.extra, { code: 'unknown_field' });
    assert.equal(d.formErrors.length, 1);
  });

  it('zodFieldErrorCodes skips form-level issues', () => {
    const r = z.object({ a: z.string() }).refine(() => false, 'form level').safeParse({ a: 'x' });
    assert.ok(!r.success);
    assert.deepEqual(zodFieldErrorCodes(r.error), {});
  });
});
