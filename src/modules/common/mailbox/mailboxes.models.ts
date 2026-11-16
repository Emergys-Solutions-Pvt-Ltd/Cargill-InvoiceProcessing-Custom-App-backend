/**
 * Registered mailboxes as seen by Settings > Email Configuration > Email Registration (/api/mailboxes).
 * Separate from mailbox.models.ts (the poller's Mailbox): the Graph cursor (delta_link) is never
 * part of these types (D-012).
 */
export interface MailboxSettings {
  id: number;
  address: string;
  folder: string;
  /** Internal; not part of the API DTO. */
  moduleId: number;
  moduleSlug: string;
  moduleName: string;
  isActive: boolean;
  lastPolledAt: Date | null;
  lastError: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface MailboxListFilters {
  search: string;
  page: number;
  limit: number;
}

/** Input of app.usp_mailbox_save: id null = create, otherwise a full replace. */
export interface MailboxWrite {
  id: number | null;
  address: string;
  folder: string;
  moduleSlug: string;
  isActive: boolean;
}
