import { newReportBody } from './reports.schemas.js';
import type { NewReport } from './reports.models.js';

// Pure helpers of scripts/import-report-definitions.ts (unit tested): a definition file -> the body the UI would send.

/** One file of shared/project-details/report-defs-gp/ (extra keys such as sourceFolder / developerName / masked are ignored). */
export interface ReportDefinitionFile {
  name?: unknown;
  description?: unknown;
  reportType?: unknown;
  definition?: unknown;
  [key: string]: unknown;
}

export type ParsedReportFile = { ok: true; report: NewReport } | { ok: false; reason: string };

/**
 * The same validation as POST /reports (zod, strict definition). INVOICE_HISTORY / GP_PO_LINES style kinds are accepted.
 * isPublic defaults to true: the Salesforce report folders are shared View with everyone, so every user of the module sees the reports
 * (editing stays with the creator, Admins and folder EDIT shares).
 */
export const parseReportFile = (file: ReportDefinitionFile, folderId: string | null, isPublic = true): ParsedReportFile => {
  const reportType = typeof file.reportType === 'string' ? file.reportType.trim().toLowerCase().replace(/_/g, '-') : file.reportType;
  const parsed = newReportBody.safeParse({
    name: file.name,
    description: typeof file.description === 'string' && file.description.trim() ? file.description : undefined,
    isPublic,
    reportType,
    definition: file.definition,
    folderId,
  });
  if (parsed.success) return { ok: true, report: parsed.data as NewReport };
  const reason = parsed.error.issues.map((i) => `${i.path.join('.') || '(file)'}: ${i.message}`).join('; ');
  return { ok: false, reason };
};

const stable = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, stable(v)]));
  }
  return value;
};

/** True when two definitions are the same apart from key order and left-out (undefined) keys. */
export const sameDefinition = (a: unknown, b: unknown): boolean => JSON.stringify(stable(a)) === JSON.stringify(stable(b));

/**
 * Report names are unique per app (case-insensitive) but Salesforce allows the same title twice in a folder. For files (in the order
 * given) whose name was already used by an earlier file, returns "<name> (2)", "(3)" ...; other files map to their own name.
 * Deterministic, so a re-run finds the same reports again.
 */
export const uniqueReportNames = (names: string[]): string[] => {
  const used = new Map<string, number>();
  return names.map((name) => {
    const key = name.trim().toLowerCase();
    const n = (used.get(key) ?? 0) + 1;
    used.set(key, n);
    return n === 1 ? name : `${name} (${n})`;
  });
};
