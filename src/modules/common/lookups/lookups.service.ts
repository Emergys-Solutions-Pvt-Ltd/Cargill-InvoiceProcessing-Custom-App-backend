import { HttpError } from '../../../core/http/http-error.js';
import { findAppModule } from '../apps/apps.service.js';
import { getLookups } from './lookups.dal.js';

// ---- Business rules of the invoice dropdown sources (vendors, stations, statuses, teams) ----

/**
 * Active statuses come in workflow order; vendors / stations / teams sorted by the function.
 * LATAM_V2 keeps statuses, teams and vendors per app: appId (module slug) picks the app; without it the DB uses GP.
 */
export const getInvoiceLookups = async (appId?: string) => {
  if (!appId) return getLookups(null);
  const appModule = await findAppModule(appId);
  if (!appModule) throw new HttpError(404, 'App not found');
  return getLookups(appModule.moduleId);
};
