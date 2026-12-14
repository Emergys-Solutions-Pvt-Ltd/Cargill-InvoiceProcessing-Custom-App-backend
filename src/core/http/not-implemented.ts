import type { RequestHandler } from 'express';
import { HttpError } from './http-error.js';

/**
 * Features whose tables do not exist in the new database schema "LATAM_V2" yet (invoice attachments / PDFs,
 * the invoice audit log, the email inbox, integrations / sync jobs, password sign-in). The user decided to keep them
 * switched off with a clear message instead of an error: HTTP 501 { message, details: { feature, reason } }.
 */
export const NOT_IMPLEMENTED_REASON = 'The new database (LATAM_V2) has no table for it yet.';

export const notImplemented = (feature: string) =>
  new HttpError(501, `${feature} is not implemented yet.`, { feature, reason: NOT_IMPLEMENTED_REASON });

/** Router middleware answering every route of a switched-off feature with 501. */
export const notImplementedRoutes =
  (feature: string): RequestHandler =>
  (_req, _res, next) =>
    next(notImplemented(feature));
