import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { env } from '../../src/core/config/env.js';
import { appRoutine, functionCall } from '../../src/core/db/procedures.js';

// The schema is DB_SCHEMA (default latam); a local .env may override it, so the expectations follow it.
const S = env.DB_SCHEMA;

describe('functionCall: whitelisted names -> SQL (schema DB_SCHEMA)', () => {
  it('qualifies every call with the schema and passes named arguments', () => {
    assert.deepEqual(functionCall('usp_x', { p_a: 1, p_b: 'z' }), { sql: `SELECT * FROM ${S}.usp_x(p_a => $1, p_b => $2)`, values: [1, 'z'] });
    assert.equal(functionCall('usp_report_list', { p_page: 1 }).sql, `SELECT * FROM ${S}.usp_report_list(p_page => $1)`);
  });

  it('appRoutine builds the per-app routine name from the app key', () => {
    assert.equal(appRoutine('gpp', 'invoice_list'), 'usp_gpp_invoice_list');
    assert.equal(functionCall(appRoutine('rospbu', 'attachment_add'), {}).sql, `SELECT * FROM ${S}.usp_rospbu_attachment_add()`);
  });

  it('rejects schema-qualified names, other spellings and bad argument names', () => {
    for (const bad of ['sjo.usp_y', 'LATAM_V2.usp_report_list', 'latam.usp_x', 'public.usp_x', '"LATAM_V2".usp_x', 'usp_x; DROP', 'ufn_x', 'USP_x'])
      assert.throws(() => functionCall(bad, {}), /Invalid function name/, bad);
    assert.throws(() => functionCall('usp_x', { 'p_a; DROP': 1 }), /Invalid argument name/);
  });
});

describe('every routine the code calls is a valid routine name', () => {
  it('static usp_ literals and appRoutine() combinations all pass the function-name whitelist', () => {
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
    for (const n of used) assert.equal(functionCall(n, {}).sql, `SELECT * FROM ${S}.${n}()`);
  });
});
