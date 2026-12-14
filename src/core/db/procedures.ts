import { pool } from './pool.js';

/**
 * Thin wrapper around the usp_* PostgreSQL functions (see database/postgres/latam_v2).
 * Every function lives in the single schema "LATAM_V2" (the old schemas app, app_auth, gpp, sjo and rospbu are
 * being dropped). name: 'usp_x' or 'LATAM_V2.usp_x'; the upper-case schema is quoted in the SQL ("LATAM_V2".usp_x).
 * Exception: password sign-in still uses the old app_auth users (hard-coded test accounts), so the signed-in
 * user's own lookups listed in APP_AUTH_FUNCTIONS may be called as 'app_auth.usp_x' - nothing else from app_auth.
 * Arguments are passed with named notation (p_name => $n) so their order does not matter.
 * Each row has the shape of a udt_*_result type, with snake_case column names.
 */
export const DB_SCHEMA = 'LATAM_V2';
const FUNCTION_NAME = /^(?:LATAM_V2\.)?usp_[a-z_]+$/;
/** Login / session / own-preferences functions still read from app_auth.users (see users.dal.ts). */
export const APP_AUTH_FUNCTIONS = new Set([
  'app_auth.usp_user_get_for_login',
  'app_auth.usp_user_touch_last_login',
  'app_auth.usp_user_get_by_id',
  'app_auth.usp_user_preferences_get',
  'app_auth.usp_user_preferences_update',
]);
const ARG_NAME = /^p_[a-z0-9_]+$/;

/** Validated `SELECT * FROM <schema>.usp_x(p_a => $1, ...)` and its values (exported for the unit tests). */
export const functionCall = (name: string, args: Record<string, unknown>) => {
  if (!FUNCTION_NAME.test(name) && !APP_AUTH_FUNCTIONS.has(name)) throw new Error(`Invalid function name: ${name}`);
  const keys = Object.keys(args);
  for (const key of keys) if (!ARG_NAME.test(key)) throw new Error(`Invalid argument name: ${key}`);

  const argList = keys.map((key, i) => `${key} => $${i + 1}`).join(', ');
  const fn = name.includes('.') ? name.split('.')[1] : name;
  // whitelisted names only (above); the upper-case schema must be quoted or PostgreSQL folds it to lower case
  const qualified = APP_AUTH_FUNCTIONS.has(name) ? `app_auth.${fn}` : `"${DB_SCHEMA}".${fn}`;
  return { sql: `SELECT * FROM ${qualified}(${argList})`, values: keys.map((k) => args[k]) };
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
 * made a change ("LATAM_V2".ufn_current_user_id: created-by / soft-delete columns).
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
