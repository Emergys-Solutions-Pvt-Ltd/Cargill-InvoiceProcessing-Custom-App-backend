import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { preferencesSchema } from '../../src/modules/auth/auth.controller.js';
import { toInvoiceView } from '../../src/modules/common/invoice-views/invoice-views.dal.js';
import { toInvoiceViewDto } from '../../src/modules/common/invoice-views/invoice-views.mapper.js';
import { viewBody, viewIdParam, viewRunBody } from '../../src/modules/common/invoice-views/invoice-views.schemas.js';

const USER = '6f1c2d3e-4a5b-4c6d-8e7f-0123456789ab';
const VIEW = '0b8c1d2e-3f40-4a5b-9c6d-7e8f90123456';
const DEFINITION = { columns: ['invoice_code', 'status'], filters: [{ field: 'status', operator: 'equals', value: 'Pending' }] };

const row = {
  id: VIEW,
  name: 'Pending',
  is_public: true,
  is_owner: false,
  definition: DEFINITION as never,
  created_by_id: USER,
  created_by_name: 'System Administrator',
  created_at: new Date('2026-12-01T10:00:00Z'),
  updated_at: new Date('2026-12-02T11:30:00Z'),
};

describe('Invoice views: row -> API DTO', () => {
  it('maps a public view of another user', () => {
    assert.deepEqual(toInvoiceViewDto(toInvoiceView(row)), {
      id: VIEW,
      name: 'Pending',
      isBuiltIn: false,
      isPublic: true,
      isOwner: false,
      definition: DEFINITION,
      createdBy: { id: USER, name: 'System Administrator' },
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-02T11:30:00.000Z',
    });
  });

  it('marks the built-in "All Invoices" (id null, no creator, no dates)', () => {
    const dto = toInvoiceViewDto(toInvoiceView({
      ...row, id: null, name: 'All Invoices', created_by_id: null, created_by_name: null, created_at: null, updated_at: null,
    }));
    assert.equal(dto.isBuiltIn, true);
    assert.equal(dto.createdBy, null);
    assert.equal(dto.createdAt, null);
  });
});

describe('Invoice views: request validation', () => {
  it('fills the definition defaults and drops grouping', () => {
    const body = viewBody.parse({ name: '  Mine ', definition: { columns: ['status'], groupBy: 'status', show: 'MINE' } });
    assert.equal(body.name, 'Mine');
    assert.equal(body.isPublic, false);
    assert.deepEqual(body.definition, {
      columns: ['status'], filters: [], show: 'mine', dateField: null, range: 'all-time', from: null, to: null, sortBy: null, sortDir: 'asc',
    });
    assert.equal('groupBy' in body.definition, false);
  });

  it('rejects a blank or long name, no columns, a bad operator, a bad range', () => {
    const def = { columns: ['status'] };
    assert.equal(viewBody.safeParse({ name: ' ', definition: def }).success, false);
    assert.equal(viewBody.safeParse({ name: 'x'.repeat(101), definition: def }).success, false);
    assert.equal(viewBody.safeParse({ name: 'x', definition: { columns: [] } }).success, false);
    assert.equal(viewBody.safeParse({ name: 'x', definition: { ...def, filters: [{ field: 'status', operator: 'drop' }] } }).success, false);
    assert.equal(viewBody.safeParse({ name: 'x', definition: { ...def, range: 'forever' } }).success, false);
  });

  it('run: defaults (built-in view, page 1 of 10) and limits', () => {
    assert.deepEqual(viewRunBody.parse({}), { viewId: null, search: '', sortBy: null, sortDir: 'asc', page: 1, limit: 10 });
    assert.deepEqual(viewRunBody.parse({ viewId: VIEW, search: ' inv ', sortBy: 'amount', sortDir: 'DESC', page: '2', limit: '50' }),
      { viewId: VIEW, search: 'inv', sortBy: 'amount', sortDir: 'desc', page: 2, limit: 50 });
    assert.equal(viewRunBody.safeParse({ limit: 201 }).success, false);
    assert.equal(viewRunBody.safeParse({ viewId: 'nope' }).success, false);
    assert.equal(viewRunBody.safeParse({ search: 'x'.repeat(201) }).success, false);
    assert.equal(viewIdParam.safeParse({ viewId: VIEW }).success, true);
  });
});

describe('User preferences: request validation', () => {
  it('accepts a language and views per app (null forgets one)', () => {
    assert.deepEqual(preferencesSchema.parse({ language: 'es' }), { language: 'es' });
    assert.deepEqual(preferencesSchema.parse({ defaultViews: { GP: VIEW, sjo: null } }), { defaultViews: { GP: VIEW, sjo: null } });
  });

  it('rejects unknown keys, other languages and view ids that are not uuids', () => {
    assert.equal(preferencesSchema.safeParse({ theme: 'dark' }).success, false);
    assert.equal(preferencesSchema.safeParse({ language: 'fr' }).success, false);
    assert.equal(preferencesSchema.safeParse({ defaultViews: { GP: 'abc' } }).success, false);
    assert.equal(preferencesSchema.safeParse({ defaultViews: { '': VIEW } }).success, false);
  });
});
