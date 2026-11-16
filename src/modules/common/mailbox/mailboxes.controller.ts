import { Router } from 'express';
import { parse } from '../../../core/http/validate.js';
import { idParam, listQuery, mailboxBody, mailboxUpdateBody } from './mailboxes.schemas.js';
import { mailboxService, type MailboxService } from './mailboxes.service.js';

/**
 * /api/mailboxes - Settings > Email Configuration > Email Registration (mounted behind
 * authenticate + requireAdmin). Built by a factory so tests can mount it with a fake repository.
 */
export const createMailboxesRouter = (service: MailboxService) => {
  const router = Router();

  /** GET /api/mailboxes?search=&page=&limit= - paged, ordered by address, folder */
  router.get('/', async (req, res) => {
    res.json(await service.list(parse(listQuery, req.query)));
  });

  /** POST /api/mailboxes - register a mailbox (folder defaults to inbox) */
  router.post('/', async (req, res) => {
    const data = await service.create(parse(mailboxBody, req.body));
    res.status(201).json({ message: `Mailbox ${data.address} added`, data });
  });

  /** PUT /api/mailboxes/:id - full replace (also the Active toggle) */
  router.put('/:id', async (req, res) => {
    const { id } = parse(idParam, req.params);
    const data = await service.update(id, parse(mailboxUpdateBody, req.body));
    res.json({ message: `Mailbox ${data.address} saved`, data });
  });

  /** DELETE /api/mailboxes/:id - 409 once the mailbox has received emails (set it to Inactive instead) */
  router.delete('/:id', async (req, res) => {
    const { id } = parse(idParam, req.params);
    await service.remove(id);
    res.json({ message: 'Mailbox deleted', data: { id } });
  });

  return router;
};

export default createMailboxesRouter(mailboxService);
