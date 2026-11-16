import type { MailboxEmailStatus } from './mailbox.models.js';

/**
 * Received emails as seen by an application's Inbox page (/api/apps/:appId/mailbox-emails, D-020, D-023).
 * Separate from the poller's MailboxEmail (mailbox.models.ts): these types carry what the screen
 * shows, never the Graph ids.
 */
export interface MailboxEmailListItem {
  id: number;
  mailboxId: number;
  mailboxAddress: string;
  moduleSlug: string;
  moduleName: string;
  fromName: string | null;
  fromAddress: string | null;
  subject: string;
  receivedAt: Date;
  attachmentCount: number;
  status: MailboxEmailStatus;
  statusNote: string | null;
  invoiceId: number | null;
}

export interface MailboxEmailDetail extends MailboxEmailListItem {
  /** Comma separated, as stored by the poller. */
  toAddresses: string | null;
  ccAddresses: string | null;
  /** Plain text only (the poller never stores HTML). */
  bodyText: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface MailboxEmailListFilters {
  /** null = every status. */
  status: MailboxEmailStatus | null;
  /** null = every mailbox of the application. */
  mailboxId: number | null;
  search: string;
  page: number;
  limit: number;
}

/** The only statuses a user may set (D-021): Ignore, or move back to New. */
export type MailboxEmailUserStatus = Extract<MailboxEmailStatus, 'New' | 'Ignored'>;

export interface MailboxEmailStatusWrite {
  status: MailboxEmailUserStatus;
  note: string | null;
}

/** Mailbox filter of the Inbox page: mailboxes whose module belongs to the application. */
export interface MailboxOption {
  id: number;
  address: string;
  folder: string;
  moduleSlug: string;
  moduleName: string;
}
