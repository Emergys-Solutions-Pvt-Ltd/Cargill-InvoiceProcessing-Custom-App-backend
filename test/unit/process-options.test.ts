import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { pool } from '../../src/core/db/pool.js';
import type { AppModule } from '../../src/modules/common/apps/apps.models.js';
import { listProcessOptions, toProcessOptions } from '../../src/modules/common/workflow/workflow.service.js';

const ID = '6f1c2d3e-4a5b-4c6d-8e7f-0123456789ab';
const ID2 = '0b8c1d2e-3f40-4a5b-9c6d-7e8f90123456';
const GP = { moduleId: ID, appSchema: 'gpp', applicationCode: 'GP' } as unknown as AppModule;

afterEach(() => mock.restoreAll());

describe('GET /apps/:appId/processes/options', () => {
  it('keeps active processes only and returns { id, name }', () => {
    assert.deepEqual(
      toProcessOptions([
        { id: ID, name: 'PO', isActive: true },
        { id: ID2, name: 'Non PO', isActive: false },
      ]),
      [{ id: ID, name: 'PO' }],
    );
  });

  it('calls usp_application_process_list for the app, active only (no includeInactive), no extra fields', async () => {
    let call: { sql: string; params: unknown[] } | undefined;
    mock.method(pool, 'query', async (sql: string, params: unknown[]) => {
      call = { sql, params };
      return { rows: [{ id: ID, code: 'PO', name: 'PO', parent_id: null, color: null, is_active: true }] };
    });
    const out = await listProcessOptions(GP);
    assert.deepEqual(out, [{ id: ID, name: 'PO' }]);
    assert.ok(call?.sql.includes('usp_application_process_list'));
    assert.ok(call?.sql.includes('p_include_inactive'));
    assert.deepEqual(call?.params, ['GP', false]);
  });
});
