import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { toReport } from '../../src/modules/common/reports/reports.dal.js';
import { toReportDto, toReportRunDto } from '../../src/modules/common/reports/reports.mapper.js';
import {
  definitionOverride, fieldListQuery, newReportBody, previewBody, reportChangesBody, reportDefinition, reportIdParam, reportListQuery,
  runBody, subscriptionBody,
} from '../../src/modules/common/reports/reports.schemas.js';
import { csvCell, toCsv } from '../../src/modules/common/reports/reports.service.js';

const USER = '6f1c2d3e-4a5b-4c6d-8e7f-0123456789ab';
const REPORT = '0b8c1d2e-3f40-4a5b-9c6d-7e8f90123456';
const DEFINITION = { columns: ['invoice_code', 'status'], filters: [{ field: 'status', operator: 'equals', value: 'Pending' }] };

const row = {
  id: REPORT,
  name: 'Pending invoices',
  description: null,
  is_public: true,
  is_owner: false,
  report_type: 'INVOICE_HISTORY',
  definition: DEFINITION as never,
  created_by_id: USER,
  created_by_name: 'System Administrator',
  created_at: new Date('2026-12-01T10:00:00Z'),
  updated_at: new Date('2026-12-02T11:30:00Z'),
  is_subscribed: true,
  last_viewed_at: null,
};

/** The definition with every default filled in. */
const FULL = {
  columns: ['invoice_code'], filters: [], show: 'all', dateField: null, range: 'all-time', from: null, to: null,
  groupBy: null, sortBy: null, sortDir: 'asc',
};

describe('Reports: row -> API DTO', () => {
  it('maps a public report of another user, with its type and definition', () => {
    assert.deepEqual(toReportDto(toReport(row)), {
      id: REPORT,
      name: 'Pending invoices',
      description: null,
      ownership: 'public',
      isPublic: true,
      isOwner: false,
      reportType: 'invoice-history',
      definition: DEFINITION,
      createdBy: { id: USER, name: 'System Administrator' },
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-02T11:30:00.000Z',
      isSubscribed: true,
      lastViewedAt: null,
    });
  });

  it('marks the user\'s own reports "mine"; list rows have no definition / updatedAt; a deleted creator is null', () => {
    const { definition: _d, updated_at: _u, ...listRow } = row;
    const dto = toReportDto(toReport({
      ...listRow, report_type: 'INVOICES', is_public: false, is_owner: true, created_by_id: null, created_by_name: null,
      last_viewed_at: new Date('2026-12-03T08:00:00Z'),
    }));
    assert.equal(dto.ownership, 'mine');
    assert.equal(dto.reportType, 'invoices');
    assert.equal(dto.definition, null);
    assert.equal(dto.updatedAt, null);
    assert.equal(dto.createdBy, null);
    assert.equal(dto.lastViewedAt, '2026-12-03T08:00:00.000Z');
  });

  it('maps a run to the paged shape with columns and groups', () => {
    const dto = toReportRunDto({
      columns: [{ key: 'invoice_code', label: 'Invoice ID', type: 'text' }],
      groupBy: { key: 'status', label: 'Status', type: 'text' },
      groups: [{ value: 'Pending', count: 2 }],
      rows: [{ invoice_code: 'INV-1', status: 'Pending' }],
      totalItems: 2, totalPages: 2, page: 1, limit: 1,
    });
    assert.deepEqual(dto.data, [{ invoice_code: 'INV-1', status: 'Pending' }]);
    assert.equal(dto.groupBy?.key, 'status');
    assert.deepEqual([dto.totalItems, dto.totalPages, dto.page, dto.limit], [2, 2, 1, 1]);
  });
});

describe('Reports: request validation', () => {
  it('list query: defaults, case-insensitive filters, limit up to 100', () => {
    assert.deepEqual(reportListQuery.parse({}), { search: '', ownership: 'all', type: 'all', page: 1, limit: 10 });
    assert.deepEqual(reportListQuery.parse({ search: ' tax ', ownership: 'MINE', type: 'Recently-Viewed', page: '2', limit: '25' }), {
      search: 'tax', ownership: 'mine', type: 'recently-viewed', page: 2, limit: 25,
    });
    for (const bad of [{ ownership: 'others' }, { type: 'favourites' }, { limit: '101' }, { page: '0' }]) {
      assert.equal(reportListQuery.safeParse(bad).success, false, JSON.stringify(bad));
    }
  });

  it('definition: defaults filled in, case-insensitive enums, shape limits', () => {
    assert.deepEqual(reportDefinition.parse({ columns: ['invoice_code'] }), FULL);
    assert.deepEqual(
      reportDefinition.parse({
        columns: ['a'], filters: [{ field: 'status', operator: 'EQUALS' }], show: 'Mine', dateField: 'edit_date',
        range: 'Custom', from: '2026-01-01', to: null, groupBy: 'status', sortBy: 'a', sortDir: 'DESC',
      }),
      {
        columns: ['a'], filters: [{ field: 'status', operator: 'equals', value: '' }], show: 'mine', dateField: 'edit_date',
        range: 'custom', from: '2026-01-01', to: null, groupBy: 'status', sortBy: 'a', sortDir: 'desc',
      },
    );
    for (const bad of [
      {}, { columns: [] }, { columns: Array.from({ length: 101 }, (_, i) => `c${i}`) }, { columns: [''] },
      { columns: ['a'], filters: [{ field: 'a', operator: 'like' }] }, { columns: ['a'], range: 'next-week' },
      { columns: ['a'], from: '01/01/2026' }, { columns: ['a'], show: 'team' }, { columns: ['a'], sortDir: 'up' },
      { columns: ['a'], filters: Array.from({ length: 31 }, () => ({ field: 'a', operator: 'is-empty' })) },
    ]) {
      assert.equal(reportDefinition.safeParse(bad).success, false, JSON.stringify(bad));
    }
  });

  it('new report: name trimmed, private by default, type and definition required', () => {
    assert.deepEqual(newReportBody.parse({ name: '  Weekly  ', reportType: 'Invoice-History', definition: { columns: ['invoice_code'] } }), {
      name: 'Weekly', isPublic: false, reportType: 'invoice-history', definition: FULL,
    });
    assert.equal(newReportBody.safeParse({ name: 'A', reportType: 'invoices' }).success, false);
    assert.equal(newReportBody.safeParse({ name: 'A', reportType: 'charts', definition: { columns: ['a'] } }).success, false);
    assert.equal(newReportBody.safeParse({ name: '   ', reportType: 'invoices', definition: { columns: ['a'] } }).success, false);
    assert.equal(newReportBody.safeParse({ name: 'x'.repeat(201), reportType: 'invoices', definition: { columns: ['a'] } }).success, false);
  });

  it('changes: no report type; run / preview / override: paging defaults and limits', () => {
    assert.equal('reportType' in reportChangesBody.parse({ name: 'A', reportType: 'invoices', definition: { columns: ['a'] } }), false);
    assert.deepEqual(runBody.parse({}), { page: 1, limit: 50 });
    assert.equal(runBody.safeParse({ limit: 201 }).success, false);
    assert.deepEqual(runBody.parse({ definition: { range: 'LAST-90-DAYS', groupBy: null } }), {
      definition: { range: 'last-90-days', groupBy: null }, page: 1, limit: 50,
    });
    assert.deepEqual(definitionOverride.parse({}), {});
    assert.equal(previewBody.safeParse({ reportType: 'invoices', definition: { columns: ['a'] } }).success, true);
    assert.deepEqual(fieldListQuery.parse({}), { type: 'invoices' });
    assert.equal(fieldListQuery.safeParse({ type: 'x' }).success, false);
  });

  it('report id must be a uuid; subscription needs a boolean', () => {
    assert.equal(reportIdParam.safeParse({ reportId: REPORT }).success, true);
    assert.equal(reportIdParam.safeParse({ reportId: "1'; DROP TABLE x" }).success, false);
    assert.deepEqual(subscriptionBody.parse({ subscribed: false }), { subscribed: false });
    assert.equal(subscriptionBody.safeParse({ subscribed: 'true' }).success, false);
  });
});

describe('Reports: Export Details CSV', () => {
  it('quotes separators, quotes and new lines; neutralises formulas; empty for null', () => {
    assert.equal(csvCell(null), '');
    assert.equal(csvCell(12.5), '12.5');
    assert.equal(csvCell('a,b'), '"a,b"');
    assert.equal(csvCell('say "hi"'), '"say ""hi"""');
    assert.equal(csvCell('=SUM(A1)'), "'=SUM(A1)");
    assert.equal(csvCell('-5'), "'-5");
  });

  it('header of labels, group field first when grouped, UTF-8 BOM, CRLF', () => {
    const csv = toCsv({
      columns: [{ key: 'invoice_code', label: 'Invoice ID', type: 'text' }, { key: 'vendor_name', label: 'Vendor', type: 'text' }],
      groupBy: { key: 'status', label: 'Status', type: 'text' },
      rows: [{ invoice_code: 'INV-1', vendor_name: 'Córdoba, S.A.', status: 'Pending' }],
    });
    assert.equal(csv, '﻿Status,Invoice ID,Vendor\r\nPending,INV-1,"Córdoba, S.A."\r\n');
  });
});
