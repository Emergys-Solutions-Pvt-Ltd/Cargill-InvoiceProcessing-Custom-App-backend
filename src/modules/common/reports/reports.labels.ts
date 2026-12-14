import type { ReportOptions, ReportRange } from './reports.models.js';

// Labels of the closed option lists of the run page (Range, Show, Format), by CODE. The database returns English; the codes never change.
// Field labels (Date Field / Summarize by / summaries) come from the field catalog, which the UI translates by field key.

export const LANGUAGES = ['en', 'es'] as const;
export type Language = (typeof LANGUAGES)[number];

export const REPORT_FORMAT_LABELS: Record<Language, { key: 'tabular' | 'summary'; label: string }[]> = {
  en: [{ key: 'tabular', label: 'Tabular' }, { key: 'summary', label: 'Summary' }],
  es: [{ key: 'tabular', label: 'Tabular' }, { key: 'summary', label: 'Resumen' }],
};

const FIXED_ES: Record<string, string> = {
  'all-time': 'Todo el tiempo', custom: 'Personalizado', yesterday: 'Ayer', today: 'Hoy', tomorrow: 'Mañana',
};

// unit -> singular, plural
const UNITS: Record<string, { one: string; many: string }> = {
  week: { one: 'semana', many: 'semanas' },
  month: { one: 'mes', many: 'meses' },
  quarter: { one: 'trimestre', many: 'trimestres' },
  year: { one: 'año', many: 'años' },
  'fiscal-quarter': { one: 'trimestre fiscal', many: 'trimestres fiscales' },
  'fiscal-year': { one: 'año fiscal', many: 'años fiscales' },
  day: { one: 'día', many: 'días' },
};

const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Spanish label of a range key (the Salesforce wording where known); null when the key follows no known pattern. */
export const rangeLabelEs = (key: string, fixedN: number | null = null): string | null => {
  if (FIXED_ES[key]) return FIXED_ES[key];
  let m = key.match(/^(this|last|next)-(week|month|quarter|year|fiscal-quarter|fiscal-year)$/);
  if (m) {
    const u = UNITS[m[2]];
    const word = { this: 'actual', last: 'anterior', next: 'siguiente' }[m[1] as 'this' | 'last' | 'next'];
    return cap(`${u.one} ${word}`);
  }
  m = key.match(/^current-and-(previous|next)-(week|month|quarter|year|fiscal-quarter|fiscal-year)$/);
  if (m) return cap(`${UNITS[m[2]].one} actual y ${m[1] === 'previous' ? 'anterior' : 'siguiente'}`);
  m = key.match(/^(last|next)-([0-9]+)-days$/);
  if (m) return `${m[1] === 'last' ? 'Últimos' : 'Próximos'} ${m[2]} días`;
  m = key.match(/^(last|next)-n-(days|weeks|months|quarters|years|fiscal-quarters|fiscal-years)$/);
  if (m) {
    const u = UNITS[m[2].slice(0, -1)];
    return `${m[1] === 'last' ? 'Últimos' : 'Próximos'} N ${u.many}`;
  }
  m = key.match(/^n-(days|weeks|months|quarters|years|fiscal-quarters|fiscal-years)-ago$/);
  if (m) {
    const u = UNITS[m[1].slice(0, -1)];
    return fixedN ? `Hace ${fixedN} ${fixedN === 1 ? u.one : u.many}` : `Hace N ${u.many}`;
  }
  return null;
};

const RANGE_GROUPS_ES: Record<string, string> = {
  Custom: 'Personalizado', Day: 'Día', Week: 'Semana', Month: 'Mes', Quarter: 'Trimestre', Year: 'Año',
  'Fiscal Quarter': 'Trimestre fiscal', 'Fiscal Year': 'Año fiscal', Days: 'Días', 'Last / Next N': 'Últimos / Próximos N', 'N Ago': 'Hace N',
};

/** Ranges with their labels (and group names) in the language; unknown keys keep the database's English. */
export const localizeRanges = <T extends Pick<ReportRange, 'key' | 'label' | 'fixedN' | 'group'>>(ranges: T[], lang: Language): T[] =>
  lang === 'en'
    ? ranges
    : ranges.map((r) => ({ ...r, label: rangeLabelEs(r.key, r.fixedN) ?? r.label, group: RANGE_GROUPS_ES[r.group] ?? r.group }));

/**
 * "All GP invoice" / "My ROSPBU invoice history" / "All GP PO" / "My GP PO imputation" -> Spanish. The app code stays as is.
 * Anything that does not match keeps the database's text.
 */
export const showLabelEs = (label: string): string => {
  const m = label.match(/^(All|My) (\S+) (invoice history|invoice|PO imputation|PO)$/);
  if (!m) return label;
  const [, who, app, what] = m;
  const all = who === 'All';
  switch (what) {
    case 'invoice': return `${all ? 'Todas las' : 'Mis'} facturas ${app}`;
    case 'invoice history': return `${all ? 'Historial de todas las' : 'Historial de mis'} facturas ${app}`;
    case 'PO': return `${all ? 'Todas las' : 'Mis'} OC ${app}`;
    default: return `${all ? 'Todas las' : 'Mis'} imputaciones de OC ${app}`;
  }
};

/** The run-page options with Range / Show / Format labels in the language (codes unchanged). */
export const localizeOptions = (options: ReportOptions, lang: Language): ReportOptions => ({
  ...options,
  ranges: localizeRanges(options.ranges, lang),
  showOptions: lang === 'en' ? options.showOptions : options.showOptions.map((s) => ({ ...s, label: showLabelEs(s.label) })),
  formats: REPORT_FORMAT_LABELS[lang],
});
