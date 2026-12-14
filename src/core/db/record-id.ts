import { z } from 'zod';

/**
 * Id of a "LATAM_V2" business record (invoice, CCPP row, ...): a Salesforce id (15 or 18 letters / digits) or an
 * id made by the app ("LATAM_V2".ufn_new_record_id: 'APP' + 15 letters / digits).
 */
export const RECORD_ID = /^[A-Za-z0-9]{15}(?:[A-Za-z0-9]{3})?$/;
export const recordId = () => z.string().trim().regex(RECORD_ID, 'Invalid id');
