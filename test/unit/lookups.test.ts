import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { pool } from '../../src/core/db/pool.js';
import { getLookups } from '../../src/modules/common/lookups/lookups.dal.js';

afterEach(() => mock.restoreAll());

const EMPTY = { vendors: [{ id: 'v1', legal_name: 'ACME', cuit: '30-1' }], stations: [], teams: [], statuses: [] };

describe('getLookups: the per-app vendor list', () => {
  it('sends p_app only when an app is given', async () => {
    const calls: string[] = [];
    mock.method(pool, 'query', async (sql: string, values: unknown[]) => {
      calls.push(`${sql} | ${JSON.stringify(values)}`);
      return { rows: [EMPTY] };
    });
    const all = await getLookups();
    await getLookups('sjo');
    assert.match(calls[0]!, /usp_lookup_get_all\(\) \| \[\]/);
    assert.match(calls[1]!, /usp_lookup_get_all\(p_app => \$1\) \| \["sjo"\]/);
    assert.deepEqual(all.vendors, [{ name: 'ACME', cuit: '30-1' }]);
  });
});
