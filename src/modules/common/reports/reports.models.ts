/** Ownership filter of the Reports list: all visible reports, the user's own, or public ones. */
export const REPORT_OWNERSHIPS = ['all', 'mine', 'public'] as const;
export type ReportOwnership = (typeof REPORT_OWNERSHIPS)[number];

/** Type filter of the Reports list (last 30 days for the two "recently" types). */
export const REPORT_TYPES = ['all', 'recently-viewed', 'recently-created', 'subscribed'] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

/**
 * What a report lists: one row per invoice, one row per field change of an invoice (audit history), or (GP only)
 * one row per PO line / PO imputation with the linked invoice.
 */
export const REPORT_KINDS = ['invoices', 'invoice-history', 'gp-po-lines', 'gp-po-imputation'] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

/** Filter operators ("LATAM_V2".ufn_report_condition checks which ones fit the field's type). */
export const FILTER_OPERATORS = [
  'equals', 'not-equals', 'contains', 'not-contains', 'starts-with',
  'less-than', 'greater-than', 'less-or-equal', 'greater-or-equal', 'is-empty', 'is-not-empty',
] as const;

/**
 * Time frame ranges of the invoice views (v1 list). Reports accept any key of GET /reports/ranges
 * ("LATAM_V2".ufn_report_range checks it, CA400 when unknown); `custom` uses from / to.
 */
export const TIME_RANGES = [
  'all-time', 'today', 'yesterday', 'this-week', 'last-week', 'this-month', 'last-month', 'this-quarter', 'last-quarter',
  'this-year', 'last-year', 'last-7-days', 'last-30-days', 'last-60-days', 'last-90-days', 'last-120-days', 'custom',
] as const;

export const GRANULARITIES = [
  'day', 'week', 'month', 'calendar-month', 'quarter', 'calendar-quarter', 'year', 'fiscal-quarter', 'fiscal-year', 'day-of-week', 'day-of-month',
] as const;
export const SUMMARY_FUNCTIONS = ['sum', 'avg', 'min', 'max', 'count'] as const;
export const REPORT_FORMATS = ['tabular', 'summary'] as const;
export type SummaryFunction = (typeof SUMMARY_FUNCTIONS)[number];

export interface ReportFilters {
  search: string;
  ownership: ReportOwnership;
  type: ReportType;
  folderId?: string;
  page: number;
  limit: number;
}

export interface ReportFilter {
  /** Optional name: run-time overrides address a filter by id or by its 1-based position. */
  id?: string;
  field: string;
  operator: (typeof FILTER_OPERATORS)[number];
  /** A string (commas = any of) or a list; relative dates TODAY, THIS_MONTH, LAST_N_DAYS:n ... */
  value: string | string[];
  /** false = locked: cannot be changed on the run page (default true). */
  unlocked?: boolean;
}

export interface ReportGrouping {
  field: string;
  granularity?: (typeof GRANULARITIES)[number];
  sort?: 'asc' | 'desc';
}

/** What a report shows (stored as "LATAM_V2".reports.definition; field keys come from the field catalog). */
export interface ReportDefinition {
  columns: string[];
  filters: ReportFilter[];
  show: 'all' | 'mine';
  dateField: string | null;
  range: string;
  from: string | null;
  to: string | null;
  /** v1: one grouping (kept working; v2 uses groupings). */
  groupBy: string | null;
  sortBy: string | null;
  sortDir: 'asc' | 'desc';
  // ---- definition format v2 (all optional) ----
  version?: 1 | 2;
  format?: (typeof REPORT_FORMATS)[number];
  rangeN?: number;
  filterLogic?: string;
  groupings?: ReportGrouping[];
  summaries?: Record<string, SummaryFunction[]>;
  showDetails?: boolean;
  subtotals?: boolean;
  grandTotal?: boolean;
  search?: string;
}

/** Run-time changes that are not saved ("LATAM_V2".ufn_report_apply_overrides). */
export interface RunOverrides {
  filters?: Record<string, { value?: string | string[]; operator?: (typeof FILTER_OPERATORS)[number] }>;
  extraFilters?: ReportFilter[];
  show?: 'all' | 'mine';
  dateField?: string | null;
  range?: string;
  rangeN?: number;
  from?: string | null;
  to?: string | null;
  groupings?: ReportGrouping[];
  sortBy?: string | null;
  sortDir?: 'asc' | 'desc';
  format?: (typeof REPORT_FORMATS)[number];
  showDetails?: boolean;
  subtotals?: boolean;
  grandTotal?: boolean;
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
  folderId: string | null;
  folderName: string | null;
  /** The user may change / delete it: creator, Admin, or EDIT access to its folder. */
  canEdit: boolean;
}

export interface NewReport {
  name: string;
  description?: string;
  isPublic: boolean;
  reportType: ReportKind;
  definition: ReportDefinition;
  folderId?: string | null;
}

/** folderId: undefined = leave the report where it is; null = out of any folder; uuid = move it. */
export type ReportChanges = Omit<NewReport, 'reportType'>;

/** A field of the builder's Fields panel ("LATAM_V2".udt_report_field_result). */
export interface ReportField {
  key: string;
  label: string;
  type: 'text' | 'number' | 'date' | 'datetime' | 'boolean';
  /** history / invoice / app, and for the PO kinds po / imputation (as returned by the database). */
  group: string;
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
  groupings: { key: string; label: string; type: ReportField['type']; granularity: string | null; sort: 'asc' | 'desc' }[];
  /** Whole result: all level-1 headers, then level-2 headers, in display order; a row belongs to the header whose path equals its __g1 (, __g2). */
  groupHeaders: GroupHeader[];
  grandTotal: { count: number; summary: SummaryValues } | null;
  options: { format?: string; showDetails?: boolean; subtotals?: boolean; grandTotal?: boolean } | null;
}

export type SummaryValues = Record<string, Partial<Record<SummaryFunction, number | null>>>;

export interface GroupHeader {
  level: 1 | 2;
  path: unknown[];
  count: number;
  summary: SummaryValues;
}

export interface ReportRange {
  key: string;
  label: string;
  needsN: boolean;
  needsDates: boolean;
  /** A preset: send key with rangeN = fixedN (e.g. "Previous 2 FY"). */
  fixedN: number | null;
  /** Salesforce style group of the list (Custom, Day, Week, ... Fiscal Year, Days, Last / Next N, N Ago). */
  group: string;
  /** The range today for the requesting user's week start (null for all-time, custom and ranges that need n). */
  from: string | null;
  to: string | null;
}

/** The run page's lists for one report kind ("LATAM_V2".usp_report_options): the UI does not guess any of them. */
export interface ReportOptions {
  reportType: ReportKind;
  dateFields: { key: string; label: string; type: 'date' | 'datetime' }[];
  ranges: { key: string; label: string; needsN: boolean; fixedN: number | null; needsDates: boolean; group: string; from: string | null; to: string | null }[];
  showOptions: { key: 'all' | 'mine'; label: string }[];
  /** "Summarize information by": granularities on date fields. */
  groupFields: { key: string; label: string; type: ReportField['type']; granularities: string[] | null }[];
  summaryFields: { key: string; label: string; aggregates: SummaryFunction[] }[];
  /** Report formats with their labels in the response language. */
  formats?: { key: 'tabular' | 'summary'; label: string }[];
  /** 0 = Sunday ... 6: the user's first day of the week (language preference). */
  weekStart: number;
  /** 1-12 */
  fiscalYearStartMonth: number;
}

export interface ReportSetting {
  key: string;
  value: string;
  description: string | null;
}

export type ReportFolderAccess = 'edit' | 'view';
export interface FolderShare {
  type: 'app-users' | 'team' | 'user';
  teamId?: string;
  userId?: string;
  access: ReportFolderAccess;
}

export interface ReportFolder {
  id: string;
  applicationCode: string;
  name: string;
  description: string | null;
  sortOrder: number;
  /** The requesting user's access. */
  access: ReportFolderAccess;
  reportCount: number;
  shares: FolderShare[];
}

export interface FolderInput {
  name: string;
  description?: string;
  sortOrder?: number;
  shares?: FolderShare[];
}

/** One choice of the app's "Report" button (F13). */
export interface ReportEntry {
  key: string;
  label: string;
  /** report = open reportId (null when the named report does not exist yet); folder = list the reports of folderId. */
  kind: 'report' | 'folder';
  reportId: string | null;
  reportName: string | null;
  folderId: string | null;
  sortOrder: number;
}
