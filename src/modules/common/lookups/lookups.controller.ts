import { Router } from 'express';
import { z } from 'zod';
import { parse } from '../../../core/http/validate.js';
import { getInvoiceLookups } from './lookups.service.js';

// REST controller - mounted at /api/lookups: dropdown sources for the Create / Bulk invoice modals and filters
const router = Router();

/** `app` = the app key (gp is accepted for gpp); omitted = vendors of every app that has its own vendor list. */
const lookupsQuery = z.object({
  app: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.enum(['gp', 'gpp', 'sjo', 'rospbu'], { message: 'Unknown app (gpp | sjo | rospbu)' }))
    .transform((a) => (a === 'gp' ? 'gpp' : a))
    .optional(),
});

/** GET /api/lookups[?app=gpp|sjo|rospbu] -> { vendors, stations, statuses, teams } (vendors of that app only) */
router.get('/', async (req, res) => {
  const { app } = parse(lookupsQuery, req.query);
  res.json(await getInvoiceLookups(app));
});

export default router;
