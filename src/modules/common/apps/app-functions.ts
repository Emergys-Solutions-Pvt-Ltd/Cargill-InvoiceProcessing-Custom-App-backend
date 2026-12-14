import type { AppSchema } from './apps.models.js';

/**
 * The per-app (BU) functions live in schema "LATAM_V2" with the BU in their name:
 * gpp -> usp_gp_<name>, sjo -> usp_sjo_<name>, rospbu -> usp_rospbu_<name> (database/postgres/latam_v2/README.md).
 */
const APP_FUNCTION_PREFIX: Record<AppSchema, string> = { gpp: 'gp', sjo: 'sjo', rospbu: 'rospbu' };

/** e.g. appFunction('gpp', 'invoice_list') -> 'LATAM_V2.usp_gp_invoice_list' */
export const appFunction = (appSchema: AppSchema, name: string) => `LATAM_V2.usp_${APP_FUNCTION_PREFIX[appSchema]}_${name}`;
