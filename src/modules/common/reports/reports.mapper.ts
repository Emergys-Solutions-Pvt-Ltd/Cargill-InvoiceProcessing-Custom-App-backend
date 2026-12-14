import { toIsoDateTime } from '../../../core/utils/format.js';
import type { Report, ReportRun } from './reports.models.js';

/** API DTO of a report (list row and details). Timestamps are ISO 8601 UTC. */
export const toReportDto = (r: Report) => ({
  id: r.id,
  name: r.name,
  description: r.description,
  /** "mine" when the user created it (public or not), otherwise "public" (only public reports of others are visible). */
  ownership: r.isOwner ? ('mine' as const) : ('public' as const),
  isPublic: r.isPublic,
  isOwner: r.isOwner,
  reportType: r.reportType,
  /** Columns, filters, time frame, grouping and sort (list rows have none). */
  definition: r.definition,
  createdBy: r.createdById ? { id: r.createdById, name: r.createdByName ?? '' } : null,
  createdAt: toIsoDateTime(r.createdAt),
  updatedAt: toIsoDateTime(r.updatedAt),
  isSubscribed: r.isSubscribed,
  lastViewedAt: toIsoDateTime(r.lastViewedAt),
  /** The report's folder (null = none). */
  folderId: r.folderId,
  folderName: r.folderName,
  /** The user may Save / Delete / move it: creator, Admin or an EDIT share of its folder. */
  canEdit: r.canEdit,
});

/**
 * One page of results: `data` rows keyed by field key (dates YYYY-MM-DD, timestamps ISO 8601 with offset,
 * numbers as numbers), `columns` in order. Grouped runs (v2): `groupings`, `groupHeaders` (whole result; the client nests
 * by `path`: a row belongs to the header whose path equals its `__g1` / `__g2`), `grandTotal`, `options`
 * (resolved format / showDetails / subtotals / grandTotal). `groupBy` / `groups` are the v1 fields (level 1 only).
 */
export const toReportRunDto = (r: ReportRun) => ({
  columns: r.columns,
  groupBy: r.groupBy,
  groups: r.groups,
  groupings: r.groupings,
  groupHeaders: r.groupHeaders,
  grandTotal: r.grandTotal,
  options: r.options,
  data: r.rows,
  totalItems: r.totalItems,
  totalPages: r.totalPages,
  page: r.page,
  limit: r.limit,
});
