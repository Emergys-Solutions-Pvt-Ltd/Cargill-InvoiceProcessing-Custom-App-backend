import { Router } from 'express';
import { listAppModuleOptions } from './apps.service.js';

/**
 * /api/app-modules - module list for "Target application" dropdowns (mounted behind
 * authenticate + requireAdmin, D-015). Built by a factory so tests can pass a fake list.
 */
export type AppModuleOption = Awaited<ReturnType<typeof listAppModuleOptions>>[number];

export const createAppModulesRouter = (listOptions: () => Promise<AppModuleOption[]> = listAppModuleOptions) => {
  const router = Router();

  /** GET /api/app-modules - active modules of active applications: [{ slug, name, applicationCode }] */
  router.get('/', async (_req, res) => {
    res.json(await listOptions());
  });

  return router;
};

export default createAppModulesRouter();
