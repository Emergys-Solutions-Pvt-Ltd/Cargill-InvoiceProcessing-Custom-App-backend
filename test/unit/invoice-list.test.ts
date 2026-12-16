import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { pool } from '../../src/core/db/pool.js';
import { HttpError } from '../../src/core/http/http-error.js';
import type { AppModule } from '../../src/modules/common/apps/apps.models.js';
import { listInvoices } from '../../src/modules/common/invoices/invoices.dal.js';
import { invoiceListQuery } from '../../src/modules/common/invoices/invoices.schemas.js';

const PROCESS = '0b8c1d2e-3f40-4a5b-9c6d-7e8f90123456';
const GP = { moduleId: '6f1c2d3e-4a5b-4c6d-8e7f-0123456789ab', appSchema: 'gpp' } as unknown as AppModule;
const filters = { search: '', status: 'ALL', processId: null as string | null, page: 1, limit: 5 };

afterEach(() => mock.restoreAll());

describe('GET /apps/:appId/invoices query (Invoices grid filters)', () => {
  it('processId is optional: missing or empty = every process', () => {
    assert.equal(invoiceListQuery.parse({}).processId, null);
    assert.equal(invoiceListQuery.parse({ processId: '' }).processId, null);
    assert.equal(invoiceListQuery.parse({ processId: PROCESS, status: 'Pending' }).processId, PROCESS);
  });

  it('rejects a processId that is not a uuid', () => {
    assert.throws(() => invoiceListQuery.parse({ processId: '42; DROP TABLE x' }));
  });
});

describe('listInvoices: the process parameter', () => {
  it('is sent only when filtering by process', async () => {
    const calls: string[] = [];
    mock.method(pool, 'query', async (sql: string) => {
      calls.push(sql);
      return { rows: [] };
    });
    await listInvoices(GP, filters);
    await listInvoices(GP, { ...filters, processId: PROCESS });
    assert.equal(calls[0].includes('p_process_id'), false);
    assert.equal(calls[1].includes('p_process_id'), true);
  });

  it('answers 501 (processFilter) when the database function has no process parameter yet', async () => {
    mock.method(pool, 'query', async () => {
      throw Object.assign(new Error('function latam_v3.usp_gpp_invoice_list(...) does not exist'), { code: '42883' });
    });
    await assert.rejects(listInvoices(GP, { ...filters, processId: PROCESS }), (err: unknown) => {
      assert.ok(err instanceof HttpError);
      assert.equal(err.status, 501);
      assert.deepEqual(err.details, { feature: 'processFilter' });
      return true;
    });
  });

  it('keeps other database errors as they are', async () => {
    mock.method(pool, 'query', async () => {
      throw Object.assign(new Error('function does not exist'), { code: '42883' });
    });
    await assert.rejects(listInvoices(GP, filters), (err: unknown) => !(err instanceof HttpError));
  });
});
