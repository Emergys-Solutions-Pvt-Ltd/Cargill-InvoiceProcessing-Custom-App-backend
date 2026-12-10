import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { functionCall } from '../../src/core/db/procedures.js';

describe('functionCall: whitelisted names -> SQL', () => {
  it('defaults to schema app and passes named arguments', () => {
    assert.deepEqual(functionCall('usp_x', { p_a: 1, p_b: 'z' }), { sql: 'SELECT * FROM app.usp_x(p_a => $1, p_b => $2)', values: [1, 'z'] });
  });

  it('keeps lower-case module schemas and quotes the upper-case LATAM_V2', () => {
    assert.equal(functionCall('sjo.usp_y', {}).sql, 'SELECT * FROM sjo.usp_y()');
    assert.equal(functionCall('LATAM_V2.usp_report_list', { p_page: 1 }).sql, 'SELECT * FROM "LATAM_V2".usp_report_list(p_page => $1)');
  });

  it('rejects other schemas, other spellings and bad argument names', () => {
    assert.throws(() => functionCall('latam_v2.usp_report_list', {}), /Invalid function name/);
    assert.throws(() => functionCall('public.usp_x', {}), /Invalid function name/);
    assert.throws(() => functionCall('"LATAM_V2".usp_x', {}), /Invalid function name/);
    assert.throws(() => functionCall('usp_x', { 'p_a; DROP': 1 }), /Invalid argument name/);
  });
});
