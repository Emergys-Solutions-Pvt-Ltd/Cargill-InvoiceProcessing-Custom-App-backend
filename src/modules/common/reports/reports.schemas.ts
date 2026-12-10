import { z } from 'zod';
import { paginationQuery } from '../../../core/http/pagination.js';
import { FILTER_OPERATORS, REPORT_KINDS, REPORT_OWNERSHIPS, REPORT_TYPES, TIME_RANGES } from './reports.models.js';

export const lowerEnum = <T extends readonly [string, ...string[]]>(values: T) =>
  z.preprocess((v) => (typeof v === 'string' ? v.trim().toLowerCase() : v), z.enum(values));

/** GET /reports?search=&ownership=all|mine|public&type=all|recently-viewed|recently-created|subscribed&page=&limit= */
export const reportListQuery = z.object({
  search: z.string().trim().max(200).default(''),
  ownership: lowerEnum(REPORT_OWNERSHIPS).default('all'),
  type: lowerEnum(REPORT_TYPES).default('all'),
  ...paginationQuery,
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

export const reportIdParam = z.object({ reportId: z.uuid() });

/** GET /reports/fields?type=invoices|invoice-history */
export const fieldListQuery = z.object({ type: lowerEnum(REPORT_KINDS).default('invoices') });

export const fieldKey = z.string().trim().min(1).max(63);
export const isoDate = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');

/**
 * A report definition ("LATAM_V2".reports.definition). Shape and limits only: the database checks the field keys
 * against the app's catalog, operators against field types, and values (CA400).
 */
export const columnList = z.array(fieldKey).min(1).max(100);
export const filterList = z.array(z.object({
  field: fieldKey,
  operator: lowerEnum(FILTER_OPERATORS),
  value: z.string().max(2000).default(''),
})).max(30);

export const reportDefinition = z.object({
  columns: columnList,
  filters: filterList.default([]),
  show: lowerEnum(['all', 'mine'] as const).default('all'),
  dateField: fieldKey.nullable().default(null),
  range: lowerEnum(TIME_RANGES).default('all-time'),
  from: isoDate.nullable().default(null),
  to: isoDate.nullable().default(null),
  groupBy: fieldKey.nullable().default(null),
  sortBy: fieldKey.nullable().default(null),
  sortDir: lowerEnum(['asc', 'desc'] as const).default('asc'),
});

/**
 * Options changed on the details page (Show, time frame, grouping, sort, filters) without saving: merged over the
 * saved definition. No defaults here: a key left out keeps the saved value.
 */
export const definitionOverride = z.object({
  columns: columnList.optional(),
  filters: filterList.optional(),
  show: lowerEnum(['all', 'mine'] as const).optional(),
  dateField: fieldKey.nullable().optional(),
  range: lowerEnum(TIME_RANGES).optional(),
  from: isoDate.nullable().optional(),
  to: isoDate.nullable().optional(),
  groupBy: fieldKey.nullable().optional(),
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
export const newReportBody = z.object({ ...reportProperties, reportType: lowerEnum(REPORT_KINDS) });

/** PUT /reports/:reportId - builder / details "Save" (creator only; the type does not change) */
export const reportChangesBody = z.object(reportProperties);

const runPaging = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
};

/** POST /reports/preview - builder Preview of an unsaved definition */
export const previewBody = z.object({ reportType: lowerEnum(REPORT_KINDS), definition: reportDefinition, ...runPaging });

/** POST /reports/:reportId/run - details page results (definition = unsaved option changes) */
export const runBody = z.object({ definition: definitionOverride.optional(), ...runPaging });

/** POST /reports/:reportId/export - Export Details (CSV of the whole result, up to EXPORT_MAX_ROWS) */
export const exportBody = z.object({ definition: definitionOverride.optional() });

/** PUT /reports/:reportId/subscription */
export const subscriptionBody = z.object({ subscribed: z.boolean() });
