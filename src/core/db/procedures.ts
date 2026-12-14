import { env } from '../config/env.js';
import { LEGACY_ROUTINES } from './legacy-routines.js';
import { pool } from './pool.js';

/**
 * Thin wrapper around the usp_* PostgreSQL functions (see database/postgres/<module>/procedures).
 * name: the LATAM_V3 routine name, `usp_x` (common routines keep their name; the per-app ones carry the app: `usp_gpp_invoice_list`,
 * built with appRoutine). The schema is NOT part of the name: DB_SCHEMA decides it (default `latam_v3`, the single schema).
 * DB_SCHEMA=legacy is the revert switch: the name is mapped back to the call the old schemas know (legacy-routines.ts).
 * Arguments are passed with named notation (p_name => $n) so their order does not matter.
 * Each row has the shape of a udt_*_result type, with snake_case column names.
 */
const FUNCTION_NAME = /^usp_[a-z0-9_]+$/;
const ARG_NAME = /^p_[a-z0-9_]+$/;
const OLD_SCHEMA_CALL = /^(?:(app|app_auth|gpp|sjo|rospbu|LATAM_V2)\.)?usp_[a-z0-9_]+$/;

/** The per-app routine name: appRoutine('gpp', 'invoice_list') = 'usp_gpp_invoice_list' (appKey = the app key gpp | sjo | rospbu). */
export const appRoutine = (appKey: string, routine: string) => `usp_${appKey}_${routine}`;

export type DbSchemaMode = 'latam_v3' | 'legacy';

/** The SQL name of a routine for the chosen layout (whitelisted names only; an upper-case schema is quoted or PostgreSQL folds it to lower case). */
const qualify = (name: string, mode: DbSchemaMode) => {
  if (mode === 'latam_v3') return `latam_v3.${name}`;
  const old = LEGACY_ROUTINES[name];
  if (!old || !OLD_SCHEMA_CALL.test(old)) throw new Error(`No legacy routine for: ${name}`);
  const [schema, fn] = old.includes('.') ? old.split('.') : ['app', old];
  return schema === schema.toLowerCase() ? `${schema}.${fn}` : `"${schema}".${fn}`;
};

/** Validated `SELECT * FROM <schema>.usp_x(p_a => $1, ...)` and its values (exported for the unit tests). */
export const functionCall = (name: string, args: Record<string, unknown>, mode: DbSchemaMode = env.DB_SCHEMA) => {
  if (!FUNCTION_NAME.test(name)) throw new Error(`Invalid function name: ${name}`);
  const keys = Object.keys(args);
  for (const key of keys) if (!ARG_NAME.test(key)) throw new Error(`Invalid argument name: ${key}`);

  const argList = keys.map((key, i) => `${key} => $${i + 1}`).join(', ');
  return { sql: `SELECT * FROM ${qualify(name, mode)}(${argList})`, values: keys.map((k) => args[k]) };
};

export const callFunction = async <T>(name: string, args: Record<string, unknown> = {}): Promise<T[]> => {
  const { sql, values } = functionCall(name, args);
  const result = await pool.query(sql, values);
  return result.rows as T[];
};

/** The part of a pg client used to run statements. */
export interface Queryable {
  query: (sql: string, values?: unknown[]) => Promise<{ rows: unknown[] }>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Runs one statement in a transaction with the session setting app.user_id = actorId (SET LOCAL semantics:
 * gone at COMMIT / ROLLBACK, so pooled connections never keep it). Database triggers read it to record who
 * made a change (the invoice Audit History, app.ufn_invoice_audit_trigger).
 */
export const queryAsActor = async (client: Queryable, actorId: string, sql: string, values: unknown[]) => {
  if (!UUID.test(actorId)) throw new Error('Invalid actor id');
  await client.query('BEGIN');
  try {
    await client.query("SELECT set_config('app.user_id', $1, true)", [actorId]);
    const result = await client.query(sql, values);
    await client.query('COMMIT');
    return result.rows;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  }
};

/** callFunction on behalf of a user: the changes it makes are attributed to actorId (see queryAsActor). */
export const callFunctionAs = async <T>(actorId: string, name: string, args: Record<string, unknown> = {}): Promise<T[]> => {
  const { sql, values } = functionCall(name, args);
  const client = await pool.connect();
  try {
    return (await queryAsActor(client, actorId, sql, values)) as T[];
  } finally {
    client.release();
  }
};

/** For functions that return exactly one composite value (non-SETOF). */
export const callFunctionSingle = async <T>(name: string, args: Record<string, unknown> = {}): Promise<T> =>
  (await callFunction<T>(name, args))[0];

/** callFunctionSingle on behalf of a user (see callFunctionAs). */
export const callFunctionSingleAs = async <T>(actorId: string, name: string, args: Record<string, unknown> = {}): Promise<T> =>
  (await callFunctionAs<T>(actorId, name, args))[0];

// ---- Paging columns present on every row of the *_list_result types ----

export interface PageColumns {
  total_items: number;
  total_pages: number;
  page: number;
  page_size: number;
}

/** No rows means no matches: the functions clamp the page, so that is page 1 of 1. */
export const toPageMeta = (first: PageColumns | undefined, pageSize: number) => ({
  totalItems: first?.total_items ?? 0,
  totalPages: first?.total_pages ?? 1,
  page: first?.page ?? 1,
  limit: first?.page_size ?? pageSize,
});

// ---- Dates ----

/**
 * Typed columns arrive as Date (see pool.ts); values nested in jsonb columns (e.g. the invoice
 * list / detail results) arrive as ISO strings.
 */
export type DbDate = Date | string;

export const toDate = (value: DbDate | null): Date | null => {
  if (value === null || value instanceof Date) return value;
  return new Date(value.length === 10 ? `${value}T00:00:00Z` : value);
};
