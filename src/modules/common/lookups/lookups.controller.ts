import { Router } from 'express';
import { z } from 'zod';
import { parse } from '../../../core/http/validate.js';
import { getInvoiceLookups } from './lookups.service.js';

// REST controller - mounted at /api/lookups: dropdown sources for the Create / Bulk invoice modals and filters
const router = Router();

/** GET /api/lookups[?appId=] -> { vendors, stations, statuses, teams } of that app (default GP) */
router.get('/', async (req, res) => {
  const { appId } = parse(z.object({ appId: z.string().trim().min(1).max(60).optional() }), req.query);
  res.json(await getInvoiceLookups(appId));
});

export default router;
