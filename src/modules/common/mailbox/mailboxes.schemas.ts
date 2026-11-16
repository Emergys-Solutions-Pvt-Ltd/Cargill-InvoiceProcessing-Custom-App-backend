import { z } from 'zod';
import { paginationQuery } from '../../../core/http/pagination.js';

/**
 * Request shapes of /api/mailboxes (Settings > Email Configuration > Email Registration).
 * Unknown body keys (e.g. a deltaLink) are stripped, never passed on.
 */

/** Graph well-known folder names ("inbox") and folder ids; paths such as "Inbox/Invoices" are rejected (D-018e). */
export const FOLDER_PATTERN = /^[A-Za-z0-9=_+\-.]+$/;

export const idParam = z.object({ id: z.coerce.number().int().positive() });

export const listQuery = z.object({
  search: z.string().trim().max(255).default(''),
  ...paginationQuery,
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

/** Lowercased before saving, like user emails (D-018f); uniqueness stays case-insensitive in the DB. */
const address = z
  .string({ error: 'Address is required' })
  .trim()
  .toLowerCase()
  .pipe(z.email('Address must be a valid email address').max(255, 'Address must be at most 255 characters'));

const folder = z
  .string({ error: 'Folder is required' })
  .trim()
  .min(1, 'Folder is required')
  .max(255, 'Folder must be at most 255 characters')
  .regex(FOLDER_PATTERN, "Use a Graph folder name such as 'inbox' or a folder id (no '/')");

const moduleSlug = z
  .string({ error: 'Target application is required' })
  .trim()
  .min(1, 'Target application is required')
  .max(100);

/** POST: folder defaults to inbox, isActive to true. */
export const mailboxBody = z.object({
  address,
  folder: folder.default('inbox'),
  moduleSlug,
  isActive: z.boolean().default(true),
});

/** PUT is a full replace: every field is required (D-018c). */
export const mailboxUpdateBody = z.object({
  address,
  folder,
  moduleSlug,
  isActive: z.boolean({ error: 'isActive is required' }),
});

export type MailboxInput = z.infer<typeof mailboxBody>;
export type MailboxUpdate = z.infer<typeof mailboxUpdateBody>;
