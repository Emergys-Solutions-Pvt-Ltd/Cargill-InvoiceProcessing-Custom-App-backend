import { z } from 'zod';
import { paginationQuery } from '../../../core/http/pagination.js';

/**
 * Request shapes of /api/apps/:appId/mailbox-emails (application Inbox, D-023).
 * An empty query value (`?status=`, `?mailboxId=`) means "not filtered", like an omitted one.
 */
export const MAILBOX_EMAIL_STATUSES = ['New', 'Processed', 'Ignored', 'Failed'] as const;
export const USER_SETTABLE_STATUSES = ['New', 'Ignored'] as const;
export const STATUS_NOTE_MAX = 1000;

const emptyToUndefined = (v: unknown) => (v === '' ? undefined : v);

export const emailIdParam = z.object({ emailId: z.coerce.number().int().positive() });

export const emailListQuery = z.object({
  status: z.preprocess(emptyToUndefined, z.enum(MAILBOX_EMAIL_STATUSES).optional()),
  mailboxId: z.preprocess(emptyToUndefined, z.coerce.number().int().positive().optional()),
  search: z.string().trim().max(255).default(''),
  ...paginationQuery,
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

/** Ignore (optional note) or move back to New. Unknown keys are stripped. */
export const emailStatusBody = z.object({
  status: z.enum(USER_SETTABLE_STATUSES, { error: "Status must be 'New' or 'Ignored'" }),
  note: z
    .string()
    .trim()
    .max(STATUS_NOTE_MAX, `Note must be at most ${STATUS_NOTE_MAX} characters`)
    .nullish()
    .transform((v) => v || null),
});

export type EmailListQuery = z.infer<typeof emailListQuery>;
export type EmailStatusBody = z.infer<typeof emailStatusBody>;
