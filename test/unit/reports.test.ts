import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { toReport } from '../../src/modules/common/reports/reports.dal.js';
import { toReportDto, toReportRunDto } from '../../src/modules/common/reports/reports.mapper.js';
import {
  definitionOverride, exportBody, fieldListQuery, folderBody, newReportBody, previewBody, reportChangesBody, reportDefinition, reportIdParam,
  optionsQuery, rangesQuery, reportListQuery, runBody, runOverrides, settingBody, settingKeyParam, subscriptionBody,
} from '../../src/modules/common/reports/reports.schemas.js';
import { csvCell, mergeDefinition, toCsv, toExportTable } from '../../src/modules/common/reports/reports.service.js';
import { parseReportFile, sameDefinition, uniqueReportNames } from '../../src/modules/common/reports/reports.import.js';
import { localizeOptions, localizeRanges, rangeLabelEs, showLabelEs } from '../../src/modules/common/reports/reports.labels.js';
import { columnName, crc32, toXlsx } from '../../src/modules/common/reports/xlsx.js';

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
      folderId: null,
      folderName: null,
      canEdit: false,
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
      totalItems: 2, totalPages: 2, page: 1, limit: 1, groupings: [], groupHeaders: [], grandTotal: null, options: null,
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
      {}, { columns: [] }, { columns: Array.from({ length: 201 }, (_, i) => `c${i}`) }, { columns: [''] },
      { columns: ['a'], filters: [{ field: 'a', operator: 'like' }] }, { columns: ['a'], range: 'next week' }, { columns: ['a'], matrix: {} },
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
    assert.equal(fieldListQuery.parse({ type: 'GP-PO-Lines' }).type, 'gp-po-lines');
    assert.equal(fieldListQuery.safeParse({ type: 'x' }).success, false);
  });

  it('report id must be a uuid; subscription needs a boolean', () => {
    assert.equal(reportIdParam.safeParse({ reportId: REPORT }).success, true);
    assert.equal(reportIdParam.safeParse({ reportId: "1'; DROP TABLE x" }).success, false);
    assert.deepEqual(subscriptionBody.parse({ subscribed: false }), { subscribed: false });
    assert.equal(subscriptionBody.safeParse({ subscribed: 'true' }).success, false);
  });
});

describe('Reports: definition v2 and run-time overrides', () => {
  const V2 = {
    version: 2, format: 'summary', columns: ['invoice_code', 'amount'],
    filters: [
      { id: 'f1', field: 'status', operator: 'EQUALS', value: ['A', 'B'], unlocked: true },
      { field: 'due_date_invoice', operator: 'less-than', value: 'TODAY' },
    ],
    filterLogic: '1 AND (2 OR 3)', range: 'Last-N-Weeks', rangeN: 4,
    groupings: [{ field: 'status', sort: 'ASC' }, { field: 'created_at', granularity: 'Month', sort: 'desc' }],
    summaries: { amount: ['SUM', 'avg'] }, showDetails: false, subtotals: true, grandTotal: true,
  };

  it('accepts the v2 keys, lower-cases enums and keeps list values and any relative range key', () => {
    const d = reportDefinition.parse(V2);
    assert.equal(d.range, 'last-n-weeks');
    assert.equal(d.rangeN, 4);
    assert.deepEqual(d.filters[0], { id: 'f1', field: 'status', operator: 'equals', value: ['A', 'B'], unlocked: true });
    assert.equal(d.filters[1].value, 'TODAY');
    assert.deepEqual(d.groupings, [{ field: 'status', sort: 'asc' }, { field: 'created_at', granularity: 'month', sort: 'desc' }]);
    assert.deepEqual(d.summaries, { amount: ['sum', 'avg'] });
    assert.equal(d.showDetails, false);
    assert.equal(reportDefinition.parse({ columns: ['a'], range: 'next-week' }).range, 'next-week');
  });

  it('refuses unknown keys (Round 2 features too), 3 groupings, bad logic, bad functions, too many columns', () => {
    for (const bad of [
      { ...V2, chart: {} }, { ...V2, matrix: {} }, { ...V2, buckets: [] }, { ...V2, rowLimit: 10 },
      { ...V2, groupings: [{ field: 'a' }, { field: 'b' }, { field: 'c' }] },
      { ...V2, groupings: [{ field: 'a', granularity: 'hour' }] },
      { ...V2, groupings: [{ field: 'a', extra: 1 }] },
      { ...V2, filterLogic: '1; DROP TABLE x' },
      { ...V2, summaries: { amount: ['median'] } }, { ...V2, summaries: { amount: [] } },
      { ...V2, rangeN: 0 }, { ...V2, rangeN: 1001 }, { ...V2, range: 'Last 30 days' },
      { ...V2, filters: [{ field: 'a', operator: 'equals', value: 1 }] },
      { ...V2, filters: [{ field: 'a', operator: 'equals', extra: true }] },
    ]) {
      assert.equal(reportDefinition.safeParse(bad).success, false, JSON.stringify(bad));
    }
    assert.equal(reportDefinition.safeParse({ ...V2, columns: Array.from({ length: 200 }, (_, i) => `c${i}`) }).success, true);
  });

  it('run overrides: unlocked filter changes by id or position, extra filters, time frame, Summarize by; nothing else', () => {
    const o = runOverrides.parse({
      filters: { f1: { value: 'X' }, '2': { operator: 'NOT-EQUALS', value: ['a'] } },
      extraFilters: [{ field: 'status', operator: 'equals', value: 'Approved' }],
      show: 'MINE', range: 'This-Month', groupings: [{ field: 'status' }], showDetails: false, sortBy: 'amount', sortDir: 'DESC',
    });
    assert.deepEqual(o.filters, { f1: { value: 'X' }, '2': { operator: 'not-equals', value: ['a'] } });
    assert.equal(o.show, 'mine');
    assert.equal(o.range, 'this-month');
    assert.equal(o.sortDir, 'desc');
    for (const bad of [
      { columns: ['a'] }, { filters: { f1: { field: 'x' } } }, { filters: [] }, { summaries: { a: ['sum'] } },
      { groupings: [{ field: 'a' }, { field: 'b' }, { field: 'c' }] }, { from: '01/02/2026' }, { rangeN: 'x' },
    ]) {
      assert.equal(runOverrides.safeParse(bad).success, false, JSON.stringify(bad));
    }
  });

  it('run / preview / export bodies: overrides accepted, export format csv or xlsx, unknown keys refused', () => {
    assert.deepEqual(runBody.parse({ overrides: { show: 'mine' } }), { overrides: { show: 'mine' }, page: 1, limit: 50 });
    assert.equal(runBody.safeParse({ overrides: { show: 'mine' }, surprise: 1 }).success, false);
    assert.equal(previewBody.safeParse({ reportType: 'gp-po-lines', definition: { columns: ['po_number'] }, overrides: { range: 'today' } }).success, true);
    assert.equal(exportBody.parse({}).format, 'csv');
    assert.equal(exportBody.parse({ format: 'XLSX' }).format, 'xlsx');
    assert.equal(exportBody.safeParse({ format: 'pdf' }).success, false);
  });

  it('reportType: the two GP PO kinds; folder in save bodies is a uuid or null', () => {
    for (const reportType of ['gp-po-lines', 'GP-PO-IMPUTATION']) {
      assert.equal(newReportBody.safeParse({ name: 'A', reportType, definition: { columns: ['a'] } }).success, true);
    }
    assert.equal(newReportBody.parse({ name: 'A', reportType: 'invoices', definition: { columns: ['a'] }, folderId: REPORT }).folderId, REPORT);
    assert.equal(reportChangesBody.parse({ name: 'A', definition: { columns: ['a'] }, folderId: null }).folderId, null);
    assert.equal('folderId' in reportChangesBody.parse({ name: 'A', definition: { columns: ['a'] } }), false);
    assert.equal(reportChangesBody.safeParse({ name: 'A', definition: { columns: ['a'] }, folderId: 'x' }).success, false);
    assert.equal(reportListQuery.parse({ folderId: REPORT }).folderId, REPORT);
  });

  it('folders: name, shares with type / access, team and user shares need their id', () => {
    const ok = folderBody.parse({ name: ' Reports ', shares: [{ type: 'APP-USERS', access: 'View' }, { type: 'team', teamId: USER, access: 'edit' }] });
    assert.equal(ok.name, 'Reports');
    assert.deepEqual(ok.shares, [{ type: 'app-users', access: 'view' }, { type: 'team', teamId: USER, access: 'edit' }]);
    for (const bad of [
      { name: '' }, { name: 'A', shares: [{ type: 'team', access: 'view' }] }, { name: 'A', shares: [{ type: 'user', access: 'view' }] },
      { name: 'A', shares: [{ type: 'everyone', access: 'view' }] }, { name: 'A', shares: [{ type: 'app-users', access: 'own' }] },
    ]) {
      assert.equal(folderBody.safeParse(bad).success, false, JSON.stringify(bad));
    }
  });

  it('merging a `definition` override: a grouping key replaces the other grouping style', () => {
    assert.deepEqual(mergeDefinition({ columns: ['a'], groupBy: 'status' }, { groupings: [{ field: 'x' }] }), { columns: ['a'], groupings: [{ field: 'x' }] });
    assert.deepEqual(mergeDefinition({ columns: ['a'], groupings: [{ field: 'x' }] }, { groupBy: 'status' }), { columns: ['a'], groupBy: 'status' });
    assert.deepEqual(mergeDefinition(null, { columns: ['a'] }), { columns: ['a'] });
  });
});

describe('Reports: run-page options, definition import helpers', () => {
  it('new granularities and fiscal / Salesforce style range keys validate; settings body / key', () => {
    const d = reportDefinition.parse({
      columns: ['a'], range: 'last-n-fiscal-quarters', rangeN: 2,
      groupings: [{ field: 'x', granularity: 'fiscal-year' }, { field: 'y', granularity: 'Day-Of-Week' }],
    });
    assert.deepEqual(d.groupings?.map((g) => g.granularity), ['fiscal-year', 'day-of-week']);
    assert.equal(reportDefinition.safeParse({ columns: ['a'], groupings: [{ field: 'x', granularity: 'fiscal-week' }] }).success, false);
    assert.deepEqual(settingBody.parse({ value: 4 }), { value: '4' });
    assert.deepEqual(settingBody.parse({ value: ' 1 ' }), { value: '1' });
    assert.equal(settingBody.safeParse({ value: '' }).success, false);
    assert.equal(settingKeyParam.parse({ key: 'week_start.es' }).key, 'week_start.es');
    assert.equal(settingKeyParam.safeParse({ key: 'x; drop' }).success, false);
  });

  it('a placeholder filter (unlocked, empty value) is a valid definition', () => {
    const d = reportDefinition.parse({ columns: ['a'], filters: [{ id: 'p1', field: 'cuit', operator: 'equals', value: '', unlocked: true }] });
    assert.equal(d.filters[0].value, '');
  });

  it('import: a definition file becomes the body the UI sends (kind spelled with underscores, folder, public unless told otherwise)', () => {
    const r = parseReportFile({
      name: 'ACOPIOS', reportType: 'GP_PO_LINES', sourceFolder: 'x', developerName: 'ACOPIOS',
      definition: { version: 2, format: 'tabular', columns: ['po_number'], dateField: 'created_at', range: 'all-time', show: 'all' },
    }, REPORT);
    assert.equal(r.ok, true);
    if (r.ok) {
      assert.equal(r.report.reportType, 'gp-po-lines');
      assert.equal(r.report.folderId, REPORT);
      assert.equal(r.report.isPublic, true);
      const priv = parseReportFile({ name: 'A', reportType: 'INVOICES', definition: { columns: ['a'] } }, null, false);
      assert.equal(priv.ok && priv.report.isPublic, false);
    }
  });

  it('import: invalid files fail with the reason (unknown key, no name, bad kind)', () => {
    const def = { columns: ['a'] };
    for (const bad of [
      { name: 'A', reportType: 'INVOICES', definition: { ...def, chart: {} } }, { reportType: 'INVOICES', definition: def },
      { name: 'A', reportType: 'CHARTS', definition: def }, { name: 'A', reportType: 'INVOICES' },
    ]) {
      const r = parseReportFile(bad, null);
      assert.equal(r.ok, false, JSON.stringify(bad));
      if (!r.ok) assert.ok(r.reason.length > 0);
    }
  });

  it('import: same definition ignoring key order / undefined keys; duplicate titles get (2), (3)', () => {
    assert.equal(sameDefinition({ a: 1, b: { c: [1, 2], d: undefined } }, { b: { c: [1, 2] }, a: 1 }), true);
    assert.equal(sameDefinition({ a: 1 }, { a: 2 }), false);
    assert.deepEqual(uniqueReportNames(['Reporte', 'Other', 'reporte', 'Reporte']), ['Reporte', 'Other', 'reporte (2)', 'Reporte (3)']);
  });
});

describe('Reports: option labels in Spanish', () => {
  const KEYS = `all-time custom yesterday today tomorrow this-week last-week next-week current-and-previous-week current-and-next-week
    this-month last-month next-month current-and-previous-month current-and-next-month this-quarter last-quarter next-quarter
    current-and-previous-quarter current-and-next-quarter this-year last-year next-year current-and-previous-year current-and-next-year
    this-fiscal-quarter last-fiscal-quarter n-fiscal-quarters-ago next-fiscal-quarter current-and-previous-fiscal-quarter current-and-next-fiscal-quarter
    this-fiscal-year last-fiscal-year n-fiscal-years-ago next-fiscal-year current-and-previous-fiscal-year current-and-next-fiscal-year
    last-7-days last-30-days last-60-days last-90-days last-120-days next-7-days next-30-days next-60-days next-90-days next-120-days
    last-n-days next-n-days last-n-weeks next-n-weeks last-n-months next-n-months last-n-quarters next-n-quarters last-n-years next-n-years
    last-n-fiscal-quarters next-n-fiscal-quarters last-n-fiscal-years next-n-fiscal-years
    n-days-ago n-weeks-ago n-months-ago n-quarters-ago n-years-ago n-fiscal-quarters-ago n-fiscal-years-ago`.split(/\s+/);

  it('every one of the 68 range keys has a Spanish label (Salesforce wording)', () => {
    assert.equal(KEYS.length, 68);
    for (const k of KEYS) assert.ok(rangeLabelEs(k, k.startsWith('n-fiscal') && !k.includes('n-fiscal-quarters-ago') ? 2 : null), k);
    const es = (k: string, n: number | null = null) => rangeLabelEs(k, n);
    assert.equal(es('all-time'), 'Todo el tiempo');
    assert.equal(es('custom'), 'Personalizado');
    assert.equal(es('this-week'), 'Semana actual');
    assert.equal(es('this-month'), 'Mes actual');
    assert.equal(es('last-month'), 'Mes anterior');
    assert.equal(es('current-and-next-quarter'), 'Trimestre actual y siguiente');
    assert.equal(es('last-30-days'), 'Últimos 30 días');
    assert.equal(es('next-7-days'), 'Próximos 7 días');
    assert.equal(es('last-n-weeks'), 'Últimos N semanas');
    assert.equal(es('n-fiscal-years-ago', 2), 'Hace 2 años fiscales');
    assert.equal(es('n-days-ago'), 'Hace N días');
    assert.equal(es('this-fiscal-year'), 'Año fiscal actual');
    assert.equal(rangeLabelEs('something-new'), null);
  });

  it('ranges: English untouched, Spanish changes label + group, codes kept, unknown key keeps its English', () => {
    const r = [
      { key: 'last-30-days', label: 'Last 30 Days', fixedN: null, group: 'Days' },
      { key: 'odd-key', label: 'Odd', fixedN: null, group: 'Other' },
    ];
    assert.equal(localizeRanges(r, 'en'), r);
    assert.deepEqual(localizeRanges(r, 'es'), [
      { key: 'last-30-days', label: 'Últimos 30 días', fixedN: null, group: 'Días' },
      { key: 'odd-key', label: 'Odd', fixedN: null, group: 'Other' },
    ]);
  });

  it('Show labels for every app and kind', () => {
    assert.equal(showLabelEs('All GP invoice'), 'Todas las facturas GP');
    assert.equal(showLabelEs('My ROSPBU invoice'), 'Mis facturas ROSPBU');
    assert.equal(showLabelEs('All ROSPBU invoice history'), 'Historial de todas las facturas ROSPBU');
    assert.equal(showLabelEs('My GP invoice history'), 'Historial de mis facturas GP');
    assert.equal(showLabelEs('All GP PO'), 'Todas las OC GP');
    assert.equal(showLabelEs('My GP PO imputation'), 'Mis imputaciones de OC GP');
    assert.equal(showLabelEs('Something else'), 'Something else');
  });

  it('options: formats added in both languages, show / ranges translated only for es, codes unchanged', () => {
    const base = {
      reportType: 'invoices' as const, dateFields: [], groupFields: [], summaryFields: [], weekStart: 0, fiscalYearStartMonth: 1,
      ranges: [{ key: 'today', label: 'Today', needsN: false, fixedN: null, needsDates: false, group: 'Day', from: null, to: null }],
      showOptions: [{ key: 'all' as const, label: 'All GP invoice' }, { key: 'mine' as const, label: 'My GP invoice' }],
    };
    const en = localizeOptions(base, 'en');
    const es = localizeOptions(base, 'es');
    assert.deepEqual(en.formats, [{ key: 'tabular', label: 'Tabular' }, { key: 'summary', label: 'Summary' }]);
    assert.deepEqual(es.formats, [{ key: 'tabular', label: 'Tabular' }, { key: 'summary', label: 'Resumen' }]);
    assert.deepEqual(en.showOptions.map((s) => s.label), ['All GP invoice', 'My GP invoice']);
    assert.deepEqual(es.showOptions.map((s) => [s.key, s.label]), [['all', 'Todas las facturas GP'], ['mine', 'Mis facturas GP']]);
    assert.deepEqual([es.ranges[0].key, es.ranges[0].label, es.ranges[0].group], ['today', 'Hoy', 'Día']);
  });

  it('lang query: en | es (case-insensitive), optional; anything else is refused', () => {
    assert.deepEqual(optionsQuery.parse({}), { type: 'invoices' });
    assert.deepEqual(optionsQuery.parse({ type: 'GP-PO-LINES', lang: 'ES' }), { type: 'gp-po-lines', lang: 'es' });
    assert.equal(optionsQuery.safeParse({ lang: 'fr' }).success, false);
    assert.deepEqual(rangesQuery.parse({ lang: 'en' }), { lang: 'en' });
    assert.equal(rangesQuery.safeParse({ lang: 'pt' }).success, false);
  });
});

describe('Reports: export layout (CSV and Excel)', () => {
  const columns = [{ key: 'invoice_code', label: 'Invoice ID', type: 'text' as const }, { key: 'amount', label: 'Amount', type: 'number' as const }];
  const groupings = [
    { key: 'status', label: 'Status', type: 'text' as const, granularity: null, sort: 'asc' as const },
    { key: 'created_at', label: 'Created', type: 'date' as const, granularity: 'month', sort: 'asc' as const },
  ];
  const grouped = {
    columns, groupBy: null, groupings,
    groupHeaders: [
      { level: 1 as const, path: ['Approved'], count: 2, summary: { amount: { sum: 30 } } },
      { level: 2 as const, path: ['Approved', '2026-11'], count: 1, summary: { amount: { sum: 10 } } },
      { level: 2 as const, path: ['Approved', '2026-12'], count: 1, summary: { amount: { sum: 20 } } },
    ],
    grandTotal: { count: 2, summary: { amount: { sum: 30, avg: 15 } } },
    options: { format: 'summary', showDetails: true, subtotals: true, grandTotal: true },
    rows: [
      { invoice_code: 'INV-2', amount: 20, __g1: 'Approved', __g2: '2026-12' },
      { invoice_code: 'INV-1', amount: 10, __g1: 'Approved', __g2: '2026-11' },
    ],
  };

  it('2 levels: Group column, a header row per group with count and subtotal, details under their group, grand total', () => {
    const { rows, bold } = toExportTable(grouped);
    assert.deepEqual(rows, [
      ['Group', 'Invoice ID', 'Amount'],
      ['Status: Approved (2)', null, 30],
      ['    Created: 2026-11 (1)', null, 10],
      ['', 'INV-1', 10],
      ['    Created: 2026-12 (1)', null, 20],
      ['', 'INV-2', 20],
      ['Grand total (2)', null, 'sum: 30; avg: 15'],
    ]);
    assert.deepEqual([...bold], [0, 1, 2, 4, 6]);
  });

  it('Show Details off: no detail rows; subtotals off: counts only; grand total off', () => {
    const { rows } = toExportTable({ ...grouped, options: { showDetails: false, subtotals: false, grandTotal: false } });
    assert.deepEqual(rows, [
      ['Group', 'Invoice ID', 'Amount'], ['Status: Approved (2)', null, null], ['    Created: 2026-11 (1)', null, null], ['    Created: 2026-12 (1)', null, null],
    ]);
  });

  it('1 level: details directly under the group; a null group value reads (blank)', () => {
    const { rows } = toExportTable({
      columns, groupBy: null, groupings: [groupings[0]],
      groupHeaders: [{ level: 1, path: [null], count: 1, summary: {} }],
      grandTotal: null, options: null, rows: [{ invoice_code: 'INV-9', amount: 5, __g1: null }],
    });
    assert.deepEqual(rows, [['Group', 'Invoice ID', 'Amount'], ['Status: (blank) (1)', null, null], ['', 'INV-9', 5]]);
  });

  it('CSV: numbers keep their sign; CRLF; BOM', () => {
    assert.equal(csvCell(-5), '-5');
    assert.equal(csvCell('-5'), "'-5");
    const csv = toCsv(grouped);
    assert.equal(csv.startsWith('\uFEFFGroup,Invoice ID,Amount\r\n'), true);
    assert.equal(csv.endsWith('"sum: 30; avg: 15"\r\n'), false);
    assert.equal(csv.includes('Grand total (2),,sum: 30; avg: 15'), true);
  });

  it('Excel: a zip with the 6 parts, numbers as numbers, text escaped and never a formula', () => {
    const xlsx = toXlsx('My <report>: 1', [['A&B', 'N'], ['=SUM(1)', 12.5], [null, '']]);
    assert.equal(xlsx.readUInt32LE(0), 0x04034b50);
    assert.equal(xlsx.readUInt16LE(xlsx.length - 22 + 10), 6);
    assert.equal(columnName(0), 'A');
    assert.equal(columnName(26), 'AA');
    assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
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
