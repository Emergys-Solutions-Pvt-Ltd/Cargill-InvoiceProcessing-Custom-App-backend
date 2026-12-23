import { z } from 'zod';
import { HttpError } from './http-error.js';

/**
 * Field errors in a 400 response: `details.fieldErrors` (English reason per field) and, next to it,
 * `details.fieldErrorCodes` (a stable code + params per field, so the screens can translate the reason).
 * Same camelCase keys in both. The code catalog is `shared/database mapping/FIELD-ERROR-CODES.md`.
 */
export interface FieldErrorCode {
  code: string;
  params?: Record<string, unknown>;
}
export type FieldErrorCodes = Record<string, FieldErrorCode>;

export const snakeToCamel = (column: string) => column.replace(/_([a-z0-9])/g, (_m, c: string) => c.toUpperCase());

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A code entry from the database: `{ "code": "too_long", "params": { "max": 5 } }`; anything else is ignored */
const toCode = (v: unknown): FieldErrorCode | null => {
  if (!isObject(v) || typeof v.code !== 'string' || v.code === '') return null;
  return isObject(v.params) && Object.keys(v.params).length > 0 ? { code: v.code, params: v.params } : { code: v.code };
};

/**
 * `fieldErrors` (+ `fieldErrorCodes` when the DETAIL has them) from a CA400 DETAIL
 * ({ "fieldErrors": { "first_invoice_number": "..." }, "fieldErrorCodes": { "first_invoice_number": { "code": "too_long", "params": { "max": 5 } } } }),
 * keys mapped with `mapKey` (default snake_case -> camelCase). Null when DETAIL is not that JSON.
 * No `fieldErrorCodes` key when the database sent none (schema `latam`).
 */
export const parseDbFieldErrors = (
  detail: unknown,
  mapKey: (column: string) => string = snakeToCamel,
): { fieldErrors: Record<string, string>; fieldErrorCodes?: FieldErrorCodes } | null => {
  if (typeof detail !== 'string') return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(detail);
  } catch {
    return null;
  }
  if (!isObject(parsed) || !isObject(parsed.fieldErrors)) return null;
  const fieldErrors = Object.fromEntries(Object.entries(parsed.fieldErrors).map(([k, v]) => [mapKey(k), String(v)]));
  const codes: FieldErrorCodes = {};
  if (isObject(parsed.fieldErrorCodes)) {
    for (const [k, v] of Object.entries(parsed.fieldErrorCodes)) {
      const c = toCode(v);
      if (c) codes[mapKey(k)] = c;
    }
  }
  return Object.keys(codes).length > 0 ? { fieldErrors, fieldErrorCodes: codes } : { fieldErrors };
};

/** The 400 `details` object for field errors: `{ formErrors: [], fieldErrors, fieldErrorCodes? }` */
export const fieldErrorDetails = (parsed: { fieldErrors: Record<string, string>; fieldErrorCodes?: FieldErrorCodes }) => ({
  formErrors: [] as string[],
  fieldErrors: parsed.fieldErrors,
  ...(parsed.fieldErrorCodes ? { fieldErrorCodes: parsed.fieldErrorCodes } : {}),
});

/**
 * A CA400 from a database function with a JSON DETAIL of field errors becomes `HttpError` 400
 * `{ message, details: { formErrors, fieldErrors, fieldErrorCodes? } }`; null for any other error (the caller rethrows it).
 */
export const dbErrorToFieldHttpError = (err: unknown, mapKey?: (column: string) => string): HttpError | null => {
  const e = err as { code?: string; message?: string; detail?: unknown };
  if (e?.code !== 'CA400') return null;
  const parsed = parseDbFieldErrors(e.detail, mapKey);
  return parsed ? HttpError.badRequest(String(e.message), fieldErrorDetails(parsed)) : null;
};

// ---- zod issues -> the same code catalog ----

/** zod issue -> code. Codes: required, invalid_type, too_long, too_short, too_small, too_big, invalid_uuid, invalid_email, invalid_format, invalid_value, invalid_date, not_integer, unknown_field, invalid */
const issueToCode = (issue: z.core.$ZodIssue): FieldErrorCode => {
  switch (issue.code) {
    case 'invalid_type': {
      // a missing key arrives as `undefined` (zod does not report the input; its default message ends "received undefined")
      const missing = /received undefined$/.test(issue.message) && issue.expected !== 'undefined';
      return missing ? { code: 'required' } : { code: 'invalid_type', params: { expected: String(issue.expected) } };
    }
    case 'too_big':
      return issue.origin === 'string' || issue.origin === 'array'
        ? { code: 'too_long', params: { max: Number(issue.maximum) } }
        : { code: 'too_big', params: { max: Number(issue.maximum), inclusive: issue.inclusive ?? true } };
    case 'too_small':
      if ((issue.origin === 'string' || issue.origin === 'array') && Number(issue.minimum) <= 1) return { code: 'required' };
      return issue.origin === 'string' || issue.origin === 'array'
        ? { code: 'too_short', params: { min: Number(issue.minimum) } }
        : { code: 'too_small', params: { min: Number(issue.minimum), inclusive: issue.inclusive ?? true } };
    case 'invalid_format': {
      const fmt = String(issue.format);
      if (fmt === 'uuid' || fmt === 'guid') return { code: 'invalid_uuid' };
      if (fmt === 'email') return { code: 'invalid_email' };
      if (fmt === 'date' || fmt === 'datetime' || fmt === 'iso_date' || fmt === 'iso_datetime') return { code: 'invalid_date' };
      return { code: 'invalid_format', params: { format: fmt } };
    }
    case 'invalid_value':
      return { code: 'invalid_value', params: { values: issue.values } };
    case 'not_multiple_of':
      return { code: 'not_integer' };
    case 'unrecognized_keys':
      return { code: 'unknown_field' };
    default:
      return { code: 'invalid' };
  }
};

/** `fieldErrorCodes` for a zod error: one entry per field (the first issue), same keys as `z.flattenError(error).fieldErrors`; unknown keys get `unknown_field` */
export const zodFieldErrorCodes = (error: z.ZodError): FieldErrorCodes => {
  const codes: FieldErrorCodes = {};
  for (const issue of error.issues) {
    if (issue.code === 'unrecognized_keys') {
      for (const key of issue.keys) codes[key] ??= { code: 'unknown_field' };
      continue;
    }
    const field = issue.path[0];
    if (field === undefined) continue; // form-level issue: stays in formErrors
    codes[String(field)] ??= issueToCode(issue);
  }
  return codes;
};
