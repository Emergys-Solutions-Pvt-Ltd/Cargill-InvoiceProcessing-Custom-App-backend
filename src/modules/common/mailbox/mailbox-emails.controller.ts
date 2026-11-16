import { Router } from 'express';
import { parse } from '../../../core/http/validate.js';
import type { AppModule } from '../apps/apps.models.js';
import { emailIdParam, emailListQuery, emailStatusBody } from './mailbox-emails.schemas.js';
import { mailboxEmailService, type MailboxEmailService } from './mailbox-emails.service.js';

/**
 * Application Inbox (D-023), mounted in apps.controller.ts behind authenticate + requireAppAccess,
 * which puts the resolved module in res.locals.appModule. Every call is scoped to its applicationCode.
 * Built by factories so tests can mount them with a fake repository.
 */
const applicationCodeOf = (locals: Record<string, unknown>) => (locals.appModule as AppModule).applicationCode;

/** /api/apps/:appId/mailbox-emails */
export const createMailboxEmailsRouter = (service: MailboxEmailService) => {
  const router = Router();

  /** GET /api/apps/:appId/mailbox-emails?status=&mailboxId=&search=&page=&limit= - newest first */
  router.get('/', async (req, res) => {
    const q = parse(emailListQuery, req.query);
    res.json(
      await service.list(applicationCodeOf(res.locals), {
        status: q.status ?? null,
        mailboxId: q.mailboxId ?? null,
        search: q.search,
        page: q.page,
        limit: q.limit,
      }),
    );
  });

  /** GET /api/apps/:appId/mailbox-emails/:emailId - header, to / cc, plain-text body, signed PDF links */
  router.get('/:emailId', async (req, res) => {
    const { emailId } = parse(emailIdParam, req.params);
    res.json(await service.get(applicationCodeOf(res.locals), emailId));
  });

  /** PATCH /api/apps/:appId/mailbox-emails/:emailId/status - { status: New | Ignored, note? } */
  router.patch('/:emailId/status', async (req, res) => {
    const { emailId } = parse(emailIdParam, req.params);
    const write = parse(emailStatusBody, req.body ?? {});
    const data = await service.setStatus(applicationCodeOf(res.locals), emailId, write);
    res.json({ message: data.status === 'Ignored' ? 'Email ignored' : 'Email moved back to New', data });
  });

  return router;
};

/** /api/apps/:appId/mailboxes - mailbox filter of the Inbox (non-admins can't use /api/mailboxes) */
export const createApplicationMailboxesRouter = (service: MailboxEmailService) => {
  const router = Router();

  /** GET /api/apps/:appId/mailboxes - [{ id, address, folder, moduleSlug, moduleName }] */
  router.get('/', async (_req, res) => {
    res.json(await service.mailboxOptions(applicationCodeOf(res.locals)));
  });

  return router;
};

export const mailboxEmailsRoutes = createMailboxEmailsRouter(mailboxEmailService);
export const applicationMailboxesRoutes = createApplicationMailboxesRouter(mailboxEmailService);
