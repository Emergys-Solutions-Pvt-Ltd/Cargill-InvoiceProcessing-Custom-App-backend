import crypto from 'node:crypto';
import { env } from '../config/env.js';

/**
 * Attachment PDFs are rendered by the browser in an <iframe>/<a download>, which cannot
 * send the Bearer token. Instead every API response hands out a short-lived HMAC-signed URL.
 * Attachment ids are unique per app, so the URL names the app schema (gpp, sjo, rospbu) too.
 *
 * Two kinds of signed links, with HMAC inputs that can never be equal:
 *   invoice attachments  `<appSchema>:<id>:<expires>`   -> /api/files/attachments/:app/:id
 *   mailbox attachments  `mailbox|<id>|<expires>`        -> /api/files/mailbox-attachments/:id
 * The mailbox input contains no ':' (an invoice input always has two), so an Inbox link can
 * never open an invoice attachment and vice versa (D-023).
 */
const hmac = (input: string) => crypto.createHmac('sha256', env.FILE_URL_SECRET).update(input).digest('base64url');

const sign = (appSchema: string, attachmentId: string, expires: number) => hmac(`${appSchema}:${attachmentId}:${expires}`);

const signMailbox = (attachmentId: string, expires: number) => hmac(`mailbox|${attachmentId}|${expires}`);

const newExpiry = () => Math.floor(Date.now() / 1000) + env.FILE_URL_TTL_SECONDS;

const matches = (expected: string, expires: number, sig: string): boolean => {
  if (!Number.isFinite(expires) || expires < Math.floor(Date.now() / 1000)) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(sig);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

export const signedAttachmentUrl = (appSchema: string, attachmentId: string): string => {
  const expires = newExpiry();
  return `/api/files/attachments/${appSchema}/${attachmentId}?expires=${expires}&sig=${sign(appSchema, attachmentId, expires)}`;
};

export const verifyAttachmentSignature = (appSchema: string, attachmentId: string, expires: number, sig: string): boolean =>
  Number.isFinite(expires) && matches(sign(appSchema, attachmentId, expires), expires, sig);

/** Signed link to a PDF saved from a mailbox email (app.mailbox_attachments) - used by the Inbox detail. */
export const signedMailboxAttachmentUrl = (attachmentId: string): string => {
  const expires = newExpiry();
  return `/api/files/mailbox-attachments/${attachmentId}?expires=${expires}&sig=${signMailbox(attachmentId, expires)}`;
};

export const verifyMailboxAttachmentSignature = (attachmentId: string, expires: number, sig: string): boolean =>
  Number.isFinite(expires) && matches(signMailbox(attachmentId, expires), expires, sig);
