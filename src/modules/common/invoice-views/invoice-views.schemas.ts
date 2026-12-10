import { z } from 'zod';
import { TIME_RANGES } from '../reports/reports.models.js';
import { columnList, fieldKey, filterList, isoDate, lowerEnum } from '../reports/reports.schemas.js';

export const viewIdParam = z.object({ viewId: z.uuid() });

/**
 * A view definition ("LATAM_V2".invoice_views.definition). Shape and limits only: the database checks the field keys
 * against the app's catalog, operators against field types, and values (CA400). No grouping in a view.
 */
export const viewDefinition = z.object({
  columns: columnList,
  filters: filterList.default([]),
  show: lowerEnum(['all', 'mine'] as const).default('all'),
  dateField: fieldKey.nullable().default(null),
  range: lowerEnum(TIME_RANGES).default('all-time'),
  from: isoDate.nullable().default(null),
  to: isoDate.nullable().default(null),
  sortBy: fieldKey.nullable().default(null),
  sortDir: lowerEnum(['asc', 'desc'] as const).default('asc'),
});

/** POST /invoice-views and PUT /invoice-views/:viewId - "New View" / "Edit View" */
export const viewBody = z.object({
  name: z.string().trim().min(1).max(100),
  isPublic: z.boolean().default(false),
  definition: viewDefinition,
});

/** POST /invoice-views/run - one page of the invoice list (viewId null / missing = built-in "All Invoices") */
export const viewRunBody = z.object({
  viewId: z.uuid().nullable().default(null),
  search: z.string().trim().max(200).default(''),
  sortBy: fieldKey.nullable().default(null),
  sortDir: lowerEnum(['asc', 'desc'] as const).default('asc'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(10),
});
