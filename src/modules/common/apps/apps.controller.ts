import { Router } from 'express';
import { requireAppAccess } from '../../auth/auth.middleware.js';
import appConfigRoutes from '../app-config/app-config.controller.js';
import appInvoicesRoutes from '../invoices/app-invoices.controller.js';
import invoiceRoutes from '../invoices/invoices.controller.js';
import invoiceViewRoutes from '../invoice-views/invoice-views.controller.js';
import { applicationMailboxesRoutes, mailboxEmailsRoutes } from '../mailbox/mailbox-emails.controller.js';
import reportRoutes from '../reports/reports.controller.js';
import workflowAdminRoutes from '../workflow/workflow-admin.controller.js';
import workflowInvoiceRoutes from '../workflow/workflow-invoice.controller.js';
import type { AppModule } from './apps.models.js';
import { listProcessOptions } from '../workflow/workflow.service.js';
import { listAssignableUsers, listVisibleApplications } from './apps.service.js';

// REST controller - mounted at /api/apps
const router = Router();

/** GET /api/apps - dashboard tiles, limited to the apps the user may open. */
router.get('/', async (req, res) => {
  res.json(await listVisibleApplications(req.user!));
});

/** GET /api/apps/:appId/users - active users an invoice of this app can be assigned to (users granted the app, plus admins). */
router.get('/:appId/users', requireAppAccess, async (_req, res) => {
  res.json(await listAssignableUsers(res.locals.appModule as AppModule));
});

/** GET /api/apps/:appId/processes/options - active processes / invoice types linked to the app, [{ id, name }] (Process dropdown of the invoice list; any user of the app). */
router.get('/:appId/processes/options', requireAppAccess, async (_req, res) => {
  res.json(await listProcessOptions(res.locals.appModule as AppModule));
});

// List / create, then one invoice (/:invoiceId...) - invoices live in the app's own tables
router.use('/:appId/invoices', requireAppAccess, appInvoicesRoutes, invoiceRoutes, workflowInvoiceRoutes);
// Workflow configuration (teams, roles, statuses, transitions, field access): administrators only
router.use('/:appId/workflow', requireAppAccess, workflowAdminRoutes);
// Invoice list "View" filter: the built-in view, the user's own views and the app's public views
router.use('/:appId/invoice-views', requireAppAccess, invoiceViewRoutes);
router.use('/:appId/config', requireAppAccess, appConfigRoutes);
// Reports tab: any user of the application (public reports + the user's own)
router.use('/:appId/reports', requireAppAccess, reportRoutes);
// Inbox (D-023): received emails of the application's mailboxes; any user of the application
router.use('/:appId/mailbox-emails', requireAppAccess, mailboxEmailsRoutes);
router.use('/:appId/mailboxes', requireAppAccess, applicationMailboxesRoutes);

export default router;
