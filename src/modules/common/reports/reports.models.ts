/** Ownership filter of the Reports list: all visible reports, the user's own, or public ones. */
export const REPORT_OWNERSHIPS = ['all', 'mine', 'public'] as const;
export type ReportOwnership = (typeof REPORT_OWNERSHIPS)[number];

/** Type filter of the Reports list (last 30 days for the two "recently" types). */
export const REPORT_TYPES = ['all', 'recently-viewed', 'recently-created', 'subscribed'] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

/** What a report lists: one row per invoice, or one row per field change of an invoice (audit history). */
export const REPORT_KINDS = ['invoices', 'invoice-history'] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

/** Filter operators ("LATAM_V2".ufn_report_condition checks which ones fit the field's type). */
export const FILTER_OPERATORS = [
  'equals', 'not-equals', 'contains', 'not-contains', 'starts-with',
  'less-than', 'greater-than', 'less-or-equal', 'greater-or-equal', 'is-empty', 'is-not-empty',
] as const;

/** Time frame ranges; relative ones are resolved by the database on each run. */
export const TIME_RANGES = [
  'all-time', 'today', 'yesterday', 'this-week', 'last-week', 'this-month', 'last-month', 'this-quarter', 'last-quarter',
  'this-year', 'last-year', 'last-7-days', 'last-30-days', 'last-60-days', 'last-90-days', 'last-120-days', 'custom',
] as const;

export interface ReportFilters {
  search: string;
  ownership: ReportOwnership;
  type: ReportType;
  page: number;
  limit: number;
}

export interface ReportFilter {
  field: string;
  operator: (typeof FILTER_OPERATORS)[number];
  value: string;
}

/** What a report shows (stored as "LATAM_V2".reports.definition; field keys come from the field catalog). */
export interface ReportDefinition {
  columns: string[];
  filters: ReportFilter[];
  show: 'all' | 'mine';
  dateField: string | null;
  range: (typeof TIME_RANGES)[number];
  from: string | null;
  to: string | null;
  groupBy: string | null;
  sortBy: string | null;
  sortDir: 'asc' | 'desc';
}

/** One report as the requesting user sees it ("LATAM_V2".udt_report_result / udt_report_list_result). */
export interface Report {
  id: string;
  name: string;
  description: string | null;
  isPublic: boolean;
  isOwner: boolean;
  reportType: ReportKind;
  definition: Partial<ReportDefinition> | null;
  createdById: string | null;
  createdByName: string | null;
  createdAt: Date;
  updatedAt: Date | null;
  isSubscribed: boolean;
  lastViewedAt: Date | null;
}

export interface NewReport {
  name: string;
  description?: string;
  isPublic: boolean;
  reportType: ReportKind;
  definition: ReportDefinition;
}

export type ReportChanges = Omit<NewReport, 'reportType'>;

/** A field of the builder's Fields panel ("LATAM_V2".udt_report_field_result). */
export interface ReportField {
  key: string;
  label: string;
  type: 'text' | 'number' | 'date' | 'datetime' | 'boolean';
  group: 'history' | 'invoice' | 'app';
}

export interface ReportColumn {
  key: string;
  label: string;
  type: ReportField['type'];
}

/** One page of results ("LATAM_V2".udt_report_run_result). */
export interface ReportRun {
  columns: ReportColumn[];
  groupBy: ReportColumn | null;
  groups: { value: unknown; count: number }[] | null;
  rows: Record<string, unknown>[];
  totalItems: number;
  totalPages: number;
  page: number;
  limit: number;
}
