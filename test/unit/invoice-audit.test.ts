import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { queryAsActor, type Queryable } from '../../src/core/db/procedures.js';
import { toInvoiceAuditEvent } from '../../src/modules/common/invoices/invoices.mapper.js';

const ACTOR = '6f1c2d3e-4a5b-4c6d-8e7f-0123456789ab';

/** Records every statement; `failOn` makes the statement containing that text throw. */
const fakeClient = (failOn?: string) => {
  const calls: { sql: string; values?: unknown[] }[] = [];
  const client: Queryable = {
    query: async (sql, values) => {
      calls.push({ sql, values });
      if (failOn && sql.includes(failOn)) throw new Error('db error');
      return { rows: sql.startsWith('SELECT * FROM') ? [{ ok: 1 }] : [] };
    },
  };
  return { client, calls };
};

describe('queryAsActor (who made a change, for the invoice Audit History)', () => {
  it('sets app.user_id for the transaction only, then runs the statement and commits', async () => {
    const { client, calls } = fakeClient();
    const rows = await queryAsActor(client, ACTOR, 'SELECT * FROM latam_v3.usp_gpp_invoice_update_status(p_invoice_code => $1)', ['GP-1']);
    assert.deepEqual(rows, [{ ok: 1 }]);
    assert.deepEqual(
      calls.map((c) => c.sql),
      ['BEGIN', "SELECT set_config('app.user_id', $1, true)", 'SELECT * FROM latam_v3.usp_gpp_invoice_update_status(p_invoice_code => $1)', 'COMMIT'],
    );
    assert.deepEqual(calls[1].values, [ACTOR]);
    assert.deepEqual(calls[2].values, ['GP-1']);
  });

  it('rolls back and rethrows when the function fails', async () => {
    const { client, calls } = fakeClient('usp_gpp_invoice');
    await assert.rejects(queryAsActor(client, ACTOR, 'SELECT * FROM latam_v3.usp_gpp_invoice_update_status()', []), /db error/);
    assert.equal(calls.at(-1)?.sql, 'ROLLBACK');
    assert.ok(!calls.some((c) => c.sql === 'COMMIT'));
  });

  it('rejects an actor id that is not a uuid before touching the database', async () => {
    const { client, calls } = fakeClient();
    await assert.rejects(queryAsActor(client, "x'; DROP TABLE y; --", 'SELECT 1', []), /Invalid actor id/);
    assert.equal(calls.length, 0);
  });
});

describe('toInvoiceAuditEvent', () => {
  const changedAt = new Date('2026-11-24T13:05:00Z');

  it('maps an update with its changed fields and the acting user', () => {
    const dto = toInvoiceAuditEvent({
      id: 'e1', action: 'Updated', changedAt, actorUserId: ACTOR, actorName: 'System Administrator',
      changes: [{ field: 'status', oldValue: 'Pending', newValue: 'Approved' }],
    });
    assert.deepEqual(dto, {
      id: 'e1', action: 'Updated', changedAt: '2026-11-24T13:05:00.000Z',
      user: { id: ACTOR, name: 'System Administrator' },
      changes: [{ field: 'status', oldValue: 'Pending', newValue: 'Approved' }],
    });
  });

  it('has no user for system changes (sync, mailbox)', () => {
    const dto = toInvoiceAuditEvent({ id: 'e2', action: 'Created', changedAt, actorUserId: null, actorName: null, changes: [] });
    assert.equal(dto.user, null);
    assert.deepEqual(dto.changes, []);
  });
});
