import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { pool } from '../../src/core/db/pool.js';
import { saveCcpp } from '../../src/modules/gpp/ccpp/ccpp.dal.js';
import { ccppBody } from '../../src/modules/gpp/ccpp/ccpp.schemas.js';

describe('ccppBody: product and status are optional and nullable', () => {
  it('accepts an empty body', () => {
    const r = ccppBody.parse({});
    assert.equal(r.product, null);
    assert.equal(r.status, null);
  });

  it('accepts null product / status (the screen sends the whole row back)', () => {
    const r = ccppBody.parse({ product: null, status: null, km: 7 });
    assert.equal(r.product, null);
    assert.equal(r.status, null);
    assert.equal(r.km, 7);
  });

  it('turns blank product / status into null and trims values', () => {
    const r = ccppBody.parse({ product: '   ', status: ' Open ' });
    assert.equal(r.product, null);
    assert.equal(r.status, 'Open');
  });

  it('still enforces the max lengths', () => {
    assert.equal(ccppBody.safeParse({ product: 'x'.repeat(101) }).success, false);
    assert.equal(ccppBody.safeParse({ status: 'x'.repeat(51) }).success, false);
  });
});

describe('saveCcpp: CA400 with a JSON DETAIL becomes 400 with camelCase fieldErrors', () => {
  afterEach(() => mock.restoreAll());

  it('maps a too-long value to details.fieldErrors', async () => {
    mock.method(pool, 'query', async () => {
      throw Object.assign(new Error('Cannot save: line_description (Too long (max 255 characters)).'), {
        code: 'CA400',
        detail: JSON.stringify({ fieldErrors: { line_description: 'Too long (max 255 characters)' } }),
      });
    });
    await assert.rejects(
      () => saveCcpp('INV-1', 'u1', ccppBody.parse({}), null),
      (e: unknown) => {
        const err = e as { status?: number; details?: { fieldErrors?: Record<string, string> } };
        assert.equal(err.status, 400);
        assert.deepEqual(err.details?.fieldErrors, { lineDescription: 'Too long (max 255 characters)' });
        return true;
      },
    );
  });

  it('rethrows other errors unchanged', async () => {
    mock.method(pool, 'query', async () => {
      throw Object.assign(new Error('Invoice not found'), { code: 'CA404' });
    });
    await assert.rejects(() => saveCcpp('INV-1', 'u1', ccppBody.parse({}), null), /Invoice not found/);
  });
});
