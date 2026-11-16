import { pipeline } from 'node:stream/promises';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { parse } from '../../../core/http/validate.js';
import { mailboxEmailService } from '../mailbox/mailbox-emails.service.js';
import { openSignedAttachment } from './attachments.service.js';
import type { ObjectContent } from './storage/file-storage.js';

// REST controller - mounted at /api/files - authorised by signed URL instead of the Bearer token
const router = Router();

const signedQuery = z.object({ expires: z.coerce.number().int(), sig: z.string().min(1), download: z.string().optional() });

const rangeOf = (req: Request) => (typeof req.headers.range === 'string' ? req.headers.range : undefined);

/** Same headers for every signed file: type, Range support, short private cache, inline or download. */
const sendFile = async (res: Response, meta: { fileName: string; mimeType: string }, file: ObjectContent, download?: string) => {
  res.status(file.contentRange ? 206 : 200);
  res.type(meta.mimeType || file.contentType || 'application/octet-stream');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, max-age=300');
  if (file.contentLength !== null) res.setHeader('Content-Length', String(file.contentLength));
  if (file.contentRange) res.setHeader('Content-Range', file.contentRange);
  if (download) res.attachment(meta.fileName);
  else res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(meta.fileName)}"`);

  try {
    await pipeline(file.body, res);
  } catch {
    // Client went away or the storage stream broke mid-way: headers are sent, just close
    res.destroy();
  }
};

/**
 * GET /api/files/attachments/:app/:id?expires=&sig=[&download=1]  (:app = gpp | sjo | rospbu)
 * Streams the file from wherever its row says it lives (S3 bucket or local disk) through the
 * attachment storage service; the bucket is never exposed to browsers. Supports HTTP Range
 * (PDF viewers fetch large documents in parts).
 */
router.get('/attachments/:app/:id', async (req, res) => {
  const { app, id } = parse(z.object({ app: z.string().max(20), id: z.coerce.number().int().positive() }), req.params);
  const { expires, sig, download } = parse(signedQuery, req.query);
  const { attachment, file } = await openSignedAttachment(app, id, expires, sig, rangeOf(req));
  await sendFile(res, attachment, file, download);
});

/**
 * GET /api/files/mailbox-attachments/:id?expires=&sig=[&download=1]
 * A PDF saved from a mailbox email (application Inbox, D-023). Same streaming / Range / headers as
 * invoice attachments; only a mailbox signature opens it (an invoice link can't, and vice versa).
 */
router.get('/mailbox-attachments/:id', async (req, res) => {
  const { id } = parse(z.object({ id: z.coerce.number().int().positive() }), req.params);
  const { expires, sig, download } = parse(signedQuery, req.query);
  const { attachment, file } = await mailboxEmailService.openSignedAttachment(id, expires, sig, rangeOf(req));
  await sendFile(res, attachment, file, download);
});

export default router;
