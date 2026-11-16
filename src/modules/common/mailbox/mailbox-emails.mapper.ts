import { signedMailboxAttachmentUrl } from '../../../core/utils/file-url.js';
import { formatSize } from '../attachments/attachments.mapper.js';
import type { MailboxAttachment } from './mailbox.models.js';
import type { MailboxEmailDetail, MailboxEmailListItem, MailboxOption } from './mailbox-emails.models.js';

/** API representation of the application Inbox (D-023). ISO dates; no Graph ids, no storage paths. */
const iso = (d: Date) => d.toISOString();

/** "a@x.com, b@y.com" -> ["a@x.com", "b@y.com"] (trimmed, empties dropped). */
export const splitAddresses = (value: string | null): string[] =>
  (value ?? '').split(',').map((a) => a.trim()).filter(Boolean);

export const toMailboxEmailListItemDto = (e: MailboxEmailListItem) => ({
  id: e.id,
  mailboxId: e.mailboxId,
  mailboxAddress: e.mailboxAddress,
  moduleSlug: e.moduleSlug,
  moduleName: e.moduleName,
  fromName: e.fromName,
  fromAddress: e.fromAddress,
  subject: e.subject,
  receivedAt: iso(e.receivedAt),
  attachmentCount: e.attachmentCount,
  status: e.status,
  statusNote: e.statusNote,
  invoiceId: e.invoiceId,
});

/** Signed, short-lived link: the browser opens it in an <iframe> without the Bearer token. */
export const toMailboxAttachmentLinkDto = (a: MailboxAttachment) => ({
  id: a.id,
  fileName: a.fileName,
  size: formatSize(a.sizeBytes),
  url: signedMailboxAttachmentUrl(a.id),
});

export const toMailboxEmailDetailDto = (e: MailboxEmailDetail, attachments: MailboxAttachment[]) => ({
  ...toMailboxEmailListItemDto(e),
  to: splitAddresses(e.toAddresses),
  cc: splitAddresses(e.ccAddresses),
  body: e.bodyText ?? '',
  createdAt: iso(e.createdAt),
  updatedAt: iso(e.updatedAt),
  attachments: attachments.map(toMailboxAttachmentLinkDto),
});

export const toMailboxOptionDto = (m: MailboxOption) => ({
  id: m.id,
  address: m.address,
  folder: m.folder,
  moduleSlug: m.moduleSlug,
  moduleName: m.moduleName,
});

export type MailboxEmailListItemDto = ReturnType<typeof toMailboxEmailListItemDto>;
export type MailboxEmailDetailDto = ReturnType<typeof toMailboxEmailDetailDto>;
export type MailboxOptionDto = ReturnType<typeof toMailboxOptionDto>;
