import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { appRoutine, functionCall } from '../../src/core/db/procedures.js';
import { LEGACY_ROUTINES } from '../../src/core/db/legacy-routines.js';

describe('functionCall: whitelisted names -> SQL (DB_SCHEMA=latam_v3, the default)', () => {
  it('qualifies every call with latam_v3 and passes named arguments', () => {
    assert.deepEqual(functionCall('usp_x', { p_a: 1, p_b: 'z' }, 'latam_v3'), { sql: 'SELECT * FROM latam_v3.usp_x(p_a => $1, p_b => $2)', values: [1, 'z'] });
    assert.equal(functionCall('usp_report_list', { p_page: 1 }, 'latam_v3').sql, 'SELECT * FROM latam_v3.usp_report_list(p_page => $1)');
  });

  it('appRoutine builds the per-app routine name from the app key', () => {
    assert.equal(appRoutine('gpp', 'invoice_list'), 'usp_gpp_invoice_list');
    assert.equal(functionCall(appRoutine('rospbu', 'attachment_add'), {}, 'latam_v3').sql, 'SELECT * FROM latam_v3.usp_rospbu_attachment_add()');
  });

  it('rejects schema-qualified names, other spellings and bad argument names', () => {
    for (const bad of ['sjo.usp_y', 'LATAM_V2.usp_report_list', 'latam_v3.usp_x', 'public.usp_x', '"LATAM_V2".usp_x', 'usp_x; DROP', 'ufn_x', 'USP_x'])
      assert.throws(() => functionCall(bad, {}, 'latam_v3'), /Invalid function name/, bad);
    assert.throws(() => functionCall('usp_x', { 'p_a; DROP': 1 }, 'latam_v3'), /Invalid argument name/);
  });
});

describe('functionCall: DB_SCHEMA=legacy (the revert switch) maps back to the old schemas', () => {
  it('common routines: app (implicit), app_auth, quoted LATAM_V2', () => {
    assert.equal(functionCall('usp_workflow_settings_get', { p_app: 'GP' }, 'legacy').sql, 'SELECT * FROM app.usp_workflow_settings_get(p_app => $1)');
    assert.equal(functionCall('usp_user_get_for_login', { p_login: 'x' }, 'legacy').sql, 'SELECT * FROM app_auth.usp_user_get_for_login(p_login => $1)');
    assert.equal(functionCall('usp_report_list', { p_page: 1 }, 'legacy').sql, 'SELECT * FROM "LATAM_V2".usp_report_list(p_page => $1)');
  });

  it('per-app routines go back to <app>.usp_<routine>', () => {
    assert.equal(functionCall(appRoutine('gpp', 'invoice_list'), {}, 'legacy').sql, 'SELECT * FROM gpp.usp_invoice_list()');
    assert.equal(functionCall(appRoutine('sjo', 'attachment_add'), {}, 'legacy').sql, 'SELECT * FROM sjo.usp_attachment_add()');
    assert.equal(functionCall('usp_gpp_ccpp_list', {}, 'legacy').sql, 'SELECT * FROM gpp.usp_ccpp_list()');
    assert.equal(functionCall('usp_invoice_sjo_fields_save', {}, 'legacy').sql, 'SELECT * FROM sjo.usp_invoice_sjo_fields_save()');
  });

  it('an unknown routine is refused instead of guessed', () => {
    assert.throws(() => functionCall('usp_not_a_routine', {}, 'legacy'), /No legacy routine/);
  });

  it('the generated map has 152 routines, 47 renamed per app, and every value is a valid old call', () => {
    const entries = Object.entries(LEGACY_ROUTINES);
    assert.equal(entries.length, 152);
    assert.equal(entries.filter(([n, o]) => o.replace(/^[A-Za-z_0-9]+\./, '') !== n).length, 47);
    for (const [, old] of entries) assert.match(old, /^(?:(?:app|app_auth|gpp|sjo|rospbu|LATAM_V2)\.)?usp_[a-z0-9_]+$/);
  });
});

describe('every routine the code calls exists in the LATAM_V3 name map', () => {
  it('static usp_ literals and appRoutine() combinations are all in LEGACY_ROUTINES', () => {
    const files = [
      'src/modules/auth/users/users.dal.ts', 'src/modules/common/attachments/attachments.dal.ts', 'src/modules/common/invoices/invoices.dal.ts',
      'src/modules/common/reports/reports.dal.ts', 'src/modules/common/invoice-views/invoice-views.dal.ts', 'src/modules/gpp/ccpp/ccpp.dal.ts',
      'src/modules/common/integrations/engine/persistence/storage-attachment-store.ts', 'src/modules/common/workflow/workflow.dal.ts',
    ];
    const used = new Set<string>();
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      for (const m of src.matchAll(/['"`](usp_[a-z0-9_]+)['"`]/g)) used.add(m[1]!);
      for (const m of src.matchAll(/appRoutine\([^,]+,\s*'([a-z0-9_]+)'\)/g)) for (const app of ['gpp', 'sjo', 'rospbu']) used.add(`usp_${app}_${m[1]}`);
    }
    assert.ok(used.size > 40, `found ${used.size}`);
    const missing = [...used].filter((n) => !(n in LEGACY_ROUTINES));
    assert.deepEqual(missing, []);
  });
});
