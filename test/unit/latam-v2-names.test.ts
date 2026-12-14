import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { recordId } from '../../src/core/db/record-id.js';
import { notImplemented } from '../../src/core/http/not-implemented.js';
import { appFunction } from '../../src/modules/common/apps/app-functions.js';

describe('LATAM_V2 helpers', () => {
  it('names the per-BU functions usp_gp_* / usp_sjo_* / usp_rospbu_*', () => {
    assert.equal(appFunction('gpp', 'invoice_list'), 'LATAM_V2.usp_gp_invoice_list');
    assert.equal(appFunction('sjo', 'invoice_get_by_code'), 'LATAM_V2.usp_sjo_invoice_get_by_code');
    assert.equal(appFunction('rospbu', 'invoice_update_status'), 'LATAM_V2.usp_rospbu_invoice_update_status');
  });

  it('accepts Salesforce (15 / 18) and app-made record ids only', () => {
    const id = recordId();
    assert.equal(id.parse('a0X5g00000ABCDEFGH'), 'a0X5g00000ABCDEFGH');
    assert.equal(id.parse('a0X5g00000ABCDE'), 'a0X5g00000ABCDE');
    assert.equal(id.parse('APPk3J9sQ2xYz81Lm'.padEnd(18, '0')), 'APPk3J9sQ2xYz81Lm0');
    for (const bad of ['3f2a1b9c-0000-4000-8000-000000000000', 'short', "a0X5g00000ABCDEFG'", '']) {
      assert.equal(id.safeParse(bad).success, false, bad);
    }
  });

  it('answers a switched-off feature with 501 and a readable message', () => {
    const err = notImplemented('Email inbox');
    assert.equal(err.status, 501);
    assert.equal(err.message, 'Email inbox is not implemented yet.');
    assert.deepEqual(err.details, { feature: 'Email inbox', reason: 'The new database (LATAM_V2) has no table for it yet.' });
  });
});
