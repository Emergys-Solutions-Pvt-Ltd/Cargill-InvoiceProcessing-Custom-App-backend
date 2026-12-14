import { gpKey } from './invoices.gp-fields.js';

// Invoice DETAIL: values of fields the signed-in user cannot see are sent as null (H-PO-PB-011, user decision 2026-12-14).
// "Cannot see" = the database's own answer (app.usp_field_access_get via GET .../field-access, screen invoice_details) is HIDDEN;
// there is no second rule engine here. Admin is not masked. The key stays in the response, the value becomes null.

/** The detail's app sections: values live under the camelCase of the catalog column (`fieldKey`). */
const SECTIONS = ['sfFields', 'sjoFields', 'sjoDetails', 'rospbuFields', 'rospbuDetails'] as const;

/**
 * Catalog column -> the detail key(s) that carry it where the plain camelCase of the column is not the key
 * (objects for ids, renamed values). Applied at the top level and inside every section; a key that is not there is skipped.
 */
const ALIASES: Record<string, string[]> = {
  process_id: ['process'],
  origin_city_id: ['origin'],
  destination_city_id: ['destination'],
  country_id: ['country'],
  business_unit_id: ['businessUnit'],
  erp_system_id: ['erpSystem'],
  bu_user_id: ['buUser'],
  coding_user_id: ['codingUser'],
  approver_id: ['approver'],
  of_approver_id: ['ofApprover1'],
  user_id: ['user'],
  assigned_user_id: ['assignedUser'],
  currency_code: ['currencyCode', 'currency'],
  amount: ['amount', 'totalFc'],
  vendor_name: ['vendorName', 'vendorLegalName'],
  // ROSPBU OF approvers 1-10: catalog `of_approver_N_id`, detail `rospbuDetails.ofApproverN` ({ id, name })
  ...Object.fromEntries(Array.from({ length: 10 }, (_v, i) => [`of_approver_${i + 1}_id`, [`ofApprover${i + 1}`]])),
};

/** Never masked: the status drives the workflow screens (it moves through POST .../transitions, not through this save). */
const NEVER_MASKED = new Set(['status']);

type Dict = Record<string, unknown>;
const isDict = (v: unknown): v is Dict => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Column names (`fieldKey`) the user gets HIDDEN, from the field-access answer. */
export const hiddenFieldKeys = (entries: { fieldKey: string; access: string }[]): string[] =>
  entries.filter((e) => e.access === 'HIDDEN' && !NEVER_MASKED.has(e.fieldKey)).map((e) => e.fieldKey);

const keysFor = (column: string) => [gpKey(column), ...(ALIASES[column] ?? [])];

/** Returns the detail DTO with every hidden column's value set to null (keys kept). Pure: the input is not changed. */
export const maskHiddenFields = <T extends Dict>(detail: T, hidden: string[]): T => {
  if (hidden.length === 0) return detail;
  const out: Dict = { ...detail };
  const sections = SECTIONS.filter((s) => isDict(out[s]));
  for (const s of sections) out[s] = { ...(out[s] as Dict) };
  for (const column of hidden) {
    if (NEVER_MASKED.has(column)) continue;
    for (const key of keysFor(column)) {
      if (key in out && !(SECTIONS as readonly string[]).includes(key)) out[key] = null;
      for (const s of sections) if (key in (out[s] as Dict)) (out[s] as Dict)[key] = null;
    }
  }
  return out as T;
};
