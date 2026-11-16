import type { MailboxSettings } from './mailboxes.models.js';

/** API representation of a registered mailbox. No module id, no Graph cursor (D-012). */
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

export const toMailboxDto = (m: MailboxSettings) => ({
  id: m.id,
  address: m.address,
  folder: m.folder,
  moduleSlug: m.moduleSlug,
  moduleName: m.moduleName,
  isActive: m.isActive,
  lastPolledAt: iso(m.lastPolledAt),
  lastError: m.lastError,
  createdAt: iso(m.createdAt),
  updatedAt: iso(m.updatedAt),
});

export type MailboxDto = ReturnType<typeof toMailboxDto>;
