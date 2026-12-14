import { z } from 'zod';
import { paginationQuery } from '../../../core/http/pagination.js';
import { LANGUAGES } from './reports.labels.js';
import {
  FILTER_OPERATORS, GRANULARITIES, REPORT_FORMATS, REPORT_KINDS, REPORT_OWNERSHIPS, REPORT_TYPES, SUMMARY_FUNCTIONS, TIME_RANGES,
} from './reports.models.js';

export const lowerEnum = <T extends readonly [string, ...string[]]>(values: T) =>
  z.preprocess((v) => (typeof v === 'string' ? v.trim().toLowerCase() : v), z.enum(values));

/** GET /reports?search=&ownership=all|mine|public&type=all|recently-viewed|recently-created|subscribed&page=&limit= */
export const reportListQuery = z.object({
  search: z.string().trim().max(200).default(''),
  ownership: lowerEnum(REPORT_OWNERSHIPS).default('all'),
  type: lowerEnum(REPORT_TYPES).default('all'),
  folderId: z.uuid().optional(),
  ...paginationQuery,
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

export const reportIdParam = z.object({ reportId: z.uuid() });

/** GET /reports/options?type= */

/** PUT /reports/settings/:key  { value } (Admin): fiscal_year_start_month | default_week_start | week_start.<language> */
export const settingKeyParam = z.object({ key: z.string().trim().regex(/^[a-z][a-z0-9_.]{0,59}$/, 'Invalid setting key') });
export const settingBody = z.strictObject({ value: z.union([z.string(), z.number().int()]).transform((v) => String(v).trim()).pipe(z.string().min(1).max(60)) });

/** GET /reports/fields?type=invoices|invoice-history|gp-po-lines|gp-po-imputation */
export const fieldListQuery = z.object({ type: lowerEnum(REPORT_KINDS).default('invoices') });

export const fieldKey = z.string().trim().min(1).max(63);
export const isoDate = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');

/**
 * Definition parts shared with the invoice views (v1: string filter values, fixed range list).
 */
export const columnList = z.array(fieldKey).min(1).max(100);
export const filterList = z.array(z.object({
  field: fieldKey,
  operator: lowerEnum(FILTER_OPERATORS),
  value: z.string().max(2000).default(''),
})).max(30);

// ---- Report definition v2 (v1 definitions are valid v2 definitions). Unknown keys are refused (400). ----

/** A range key of GET /reports/ranges, e.g. last-30-days, this-month, last-n-weeks (+ rangeN), custom. The database checks it. */
const rangeKey = z.preprocess((v) => (typeof v === 'string' ? v.trim().toLowerCase() : v), z.string().regex(/^[a-z0-9-]{1,40}$/, 'Unknown time frame range'));
const filterValue = z.union([z.string().max(2000), z.array(z.string().max(500)).max(200)]);

export const reportFilter = z.strictObject({
  id: z.string().trim().min(1).max(40).optional(),
  field: fieldKey,
  operator: lowerEnum(FILTER_OPERATORS),
  value: filterValue.default(''),
  unlocked: z.boolean().optional(),
});
export const reportFilterList = z.array(reportFilter).max(30);

/** "1 AND (2 OR 3)": positions of the filters, AND / OR, parentheses. The database tokenizes and checks it. */
const filterLogic = z.string().trim().max(300).regex(/^[0-9A-Za-z() ]*$/, 'Use filter numbers, AND, OR and parentheses');

export const reportGrouping = z.strictObject({
  field: fieldKey,
  granularity: lowerEnum(GRANULARITIES).optional(),
  sort: lowerEnum(['asc', 'desc'] as const).optional(),
});
const groupings = z.array(reportGrouping).max(2);

const summaries = z.record(fieldKey, z.array(lowerEnum(SUMMARY_FUNCTIONS)).min(1).max(5)).refine(
  (v) => Object.keys(v).length <= 200, 'At most 200 columns',
);

export const columnList200 = z.array(fieldKey).min(1).max(200);

export const reportDefinition = z.strictObject({
  version: z.union([z.literal(1), z.literal(2)]).optional(),
  format: lowerEnum(REPORT_FORMATS).optional(),
  columns: columnList200,
  filters: reportFilterList.default([]),
  filterLogic: filterLogic.optional(),
  show: lowerEnum(['all', 'mine'] as const).default('all'),
  dateField: fieldKey.nullable().default(null),
  range: rangeKey.default('all-time'),
  rangeN: z.number().int().min(1).max(1000).optional(),
  from: isoDate.nullable().default(null),
  to: isoDate.nullable().default(null),
  groupBy: fieldKey.nullable().default(null),
  groupings: groupings.optional(),
  summaries: summaries.optional(),
  showDetails: z.boolean().optional(),
  subtotals: z.boolean().optional(),
  grandTotal: z.boolean().optional(),
  sortBy: fieldKey.nullable().default(null),
  sortDir: lowerEnum(['asc', 'desc'] as const).default('asc'),
  search: z.string().trim().max(200).optional(),
});

/**
 * Options changed on the details page (Show, time frame, grouping, sort, filters) without saving: merged over the
 * saved definition. No defaults here: a key left out keeps the saved value. (Deprecated style: prefer `overrides`.)
 */
export const definitionOverride = z.strictObject({
  columns: columnList200.optional(),
  filters: reportFilterList.optional(),
  filterLogic: filterLogic.optional(),
  show: lowerEnum(['all', 'mine'] as const).optional(),
  dateField: fieldKey.nullable().optional(),
  range: rangeKey.optional(),
  rangeN: z.number().int().min(1).max(1000).optional(),
  from: isoDate.nullable().optional(),
  to: isoDate.nullable().optional(),
  groupBy: fieldKey.nullable().optional(),
  groupings: groupings.optional(),
  summaries: summaries.optional(),
  format: lowerEnum(REPORT_FORMATS).optional(),
  showDetails: z.boolean().optional(),
  subtotals: z.boolean().optional(),
  grandTotal: z.boolean().optional(),
  sortBy: fieldKey.nullable().optional(),
  sortDir: lowerEnum(['asc', 'desc'] as const).optional(),
  search: z.string().trim().max(200).optional(),
});

/**
 * Run-time changes of the run page, not saved ("LATAM_V2".ufn_report_apply_overrides): `filters` change the value / operator
 * of UNLOCKED filters (key = filter id or 1-based position), `extraFilters` are added (AND), plus Show, time frame,
 * "Summarize by", Show Details / subtotals / grand total, sort.
 */
export const runOverrides = z.strictObject({
  filters: z.record(z.string().min(1).max(40), z.strictObject({
    value: filterValue.optional(),
    operator: lowerEnum(FILTER_OPERATORS).optional(),
  })).refine((v) => Object.keys(v).length <= 30, 'At most 30 filters').optional(),
  extraFilters: reportFilterList.optional(),
  show: lowerEnum(['all', 'mine'] as const).optional(),
  dateField: fieldKey.nullable().optional(),
  range: rangeKey.optional(),
  rangeN: z.number().int().min(1).max(1000).optional(),
  from: isoDate.nullable().optional(),
  to: isoDate.nullable().optional(),
  groupings: groupings.optional(),
  format: lowerEnum(REPORT_FORMATS).optional(),
  showDetails: z.boolean().optional(),
  subtotals: z.boolean().optional(),
  grandTotal: z.boolean().optional(),
  sortBy: fieldKey.nullable().optional(),
  sortDir: lowerEnum(['asc', 'desc'] as const).optional(),
});

const reportProperties = {
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000).optional(),
  isPublic: z.boolean().default(false),
  definition: reportDefinition,
};

/** POST /reports - builder "Save" of a new report and "Save As" */
export const newReportBody = z.object({ ...reportProperties, reportType: lowerEnum(REPORT_KINDS), folderId: z.uuid().nullable().optional() });

/** PUT /reports/:reportId - builder / details "Save" (creator only; the type does not change) */
export const reportChangesBody = z.object({ ...reportProperties, folderId: z.uuid().nullable().optional() });

const runPaging = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
};

/** POST /reports/preview - builder Preview of an unsaved definition */
export const previewBody = z.strictObject({ reportType: lowerEnum(REPORT_KINDS), definition: reportDefinition, overrides: runOverrides.optional(), ...runPaging });

/** POST /reports/:reportId/run - details page results (definition = unsaved option changes) */
export const runBody = z.strictObject({ definition: definitionOverride.optional(), overrides: runOverrides.optional(), ...runPaging });

/** POST /reports/:reportId/export - Export Details: every row of the result as CSV or Excel (xlsx) */
export const exportBody = z.strictObject({
  definition: definitionOverride.optional(),
  overrides: runOverrides.optional(),
  format: lowerEnum(['csv', 'xlsx'] as const).default('csv'),
});

const share = z.strictObject({
  type: lowerEnum(['app-users', 'team', 'user'] as const),
  teamId: z.uuid().optional(),
  userId: z.uuid().optional(),
  access: lowerEnum(['view', 'edit'] as const),
}).refine((v) => (v.type === 'team' ? !!v.teamId : v.type === 'user' ? !!v.userId : true), 'team needs teamId, user needs userId');

/** POST / PUT /reports/folders (Admin): shares given = replace all shares; omitted = unchanged */
export const folderBody = z.strictObject({
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000).optional(),
  sortOrder: z.number().int().min(0).max(100000).optional(),
  shares: z.array(share).max(200).optional(),
});
export const folderIdParam = z.object({ folderId: z.uuid() });

/** GET /reports?folderId= */

/** PUT /reports/:reportId/subscription */
export const subscriptionBody = z.object({ subscribed: z.boolean() });

/** GET /reports/options?type=&lang=en|es (lang left out = the user's saved language, else en) */
export const optionsQuery = z.object({ type: lowerEnum(REPORT_KINDS).default('invoices'), lang: lowerEnum(LANGUAGES).optional() });

/** GET /reports/ranges?lang=en|es */
export const rangesQuery = z.object({ lang: lowerEnum(LANGUAGES).optional() });
