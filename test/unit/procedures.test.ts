import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { functionCall } from '../../src/core/db/procedures.js';

describe('functionCall: whitelisted names -> SQL', () => {
  it('defaults to the quoted schema "LATAM_V2" and passes named arguments', () => {
    assert.deepEqual(functionCall('usp_x', { p_a: 1, p_b: 'z' }), { sql: 'SELECT * FROM "LATAM_V2".usp_x(p_a => $1, p_b => $2)', values: [1, 'z'] });
  });

  it('accepts LATAM_V2-qualified names and quotes the upper-case schema', () => {
    assert.equal(functionCall('LATAM_V2.usp_report_list', { p_page: 1 }).sql, 'SELECT * FROM "LATAM_V2".usp_report_list(p_page => $1)');
  });

  it('allows only the sign-in / session functions of app_auth (password login uses the existing accounts)', () => {
    assert.equal(functionCall('app_auth.usp_user_get_for_login', { p_login: 'a' }).sql, 'SELECT * FROM app_auth.usp_user_get_for_login(p_login => $1)');
    assert.equal(functionCall('app_auth.usp_user_get_by_id', { p_user_id: 'x' }).sql, 'SELECT * FROM app_auth.usp_user_get_by_id(p_user_id => $1)');
    for (const other of ['app_auth.usp_user_create', 'app_auth.usp_user_list', 'app_auth.usp_user_delete']) {
      assert.throws(() => functionCall(other, {}), /Invalid function name/);
    }
  });

  it('rejects the old schemas app, app_auth, gpp, sjo and rospbu (dropped with the move to LATAM_V2)', () => {
    for (const schema of ['app', 'app_auth', 'gpp', 'sjo', 'rospbu']) {
      assert.throws(() => functionCall(`${schema}.usp_y`, {}), /Invalid function name/);
    }
  });

  it('rejects other schemas, other spellings and bad argument names', () => {
    assert.throws(() => functionCall('latam_v2.usp_report_list', {}), /Invalid function name/);
    assert.throws(() => functionCall('public.usp_x', {}), /Invalid function name/);
    assert.throws(() => functionCall('"LATAM_V2".usp_x', {}), /Invalid function name/);
    assert.throws(() => functionCall('usp_x', { 'p_a; DROP': 1 }), /Invalid argument name/);
  });
});
