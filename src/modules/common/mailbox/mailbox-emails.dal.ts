import { callFunction, callFunctionSingle, toPageMeta, type PageColumns } from '../../../core/db/procedures.js';
import type { MailboxAttachment, MailboxEmailStatus } from './mailbox.models.js';
import type {
  MailboxEmailDetail,
  MailboxEmailListFilters,
  MailboxEmailListItem,
  MailboxEmailStatusWrite,
  MailboxOption,
} from './mailbox-emails.models.js';

/**
 * Application Inbox persistence (D-023): app.usp_mailbox_email_list / _get_by_id / _set_status,
 * app.usp_mailbox_attachment_list / _get_by_id, app.usp_mailbox_list_for_application.
 * p_application_code scopes every email call: an email of another application is "not found".
 */

// app.udt_mailbox_email_list_result (without the paging columns)
interface MailboxEmailListResult {
  id: string;
  mailbox_id: string;
  mailbox_address: string;
  module_slug: string;
  module_name: string;
  from_name: string | null;
  from_address: string | null;
  subject: string | null;
  received_at: Date;
  attachment_count: number | null;
  status: MailboxEmailStatus;
  status_note: string | null;
  invoice_id: string | null;
}

// app.udt_mailbox_email_detail_result
interface MailboxEmailDetailResult extends MailboxEmailListResult {
  to_addresses: string | null;
  cc_addresses: string | null;
  body_text: string | null;
  created_at: Date;
  updated_at: Date;
}

// app.udt_mailbox_attachment_result
interface MailboxAttachmentResult {
  id: string;
  mailbox_email_id: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  storage_path: string;
  is_inline: boolean;
  created_at: Date;
  storage_provider: 'local' | 's3' | null;
  storage_bucket: string | null;
  content_sha256: string | null;
  storage_etag: string | null;
}

// Row of app.usp_mailbox_list_for_application
interface MailboxOptionResult {
  id: string;
  address: string;
  folder: string;
  module_slug: string;
  module_name: string;
}

const toListItem = (r: MailboxEmailListResult): MailboxEmailListItem => ({
  id: r.id,
  mailboxId: r.mailbox_id,
  mailboxAddress: r.mailbox_address,
  moduleSlug: r.module_slug,
  moduleName: r.module_name,
  fromName: r.from_name,
  fromAddress: r.from_address,
  subject: r.subject ?? '',
  receivedAt: r.received_at,
  attachmentCount: Number(r.attachment_count ?? 0),
  status: r.status,
  statusNote: r.status_note,
  invoiceId: r.invoice_id,
});

const toDetail = (r: MailboxEmailDetailResult): MailboxEmailDetail => ({
  ...toListItem(r),
  toAddresses: r.to_addresses,
  ccAddresses: r.cc_addresses,
  bodyText: r.body_text,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/** Same mapping as the poller's DAL (mailbox.dal.ts), kept separate so the poller files stay untouched. */
const toAttachment = (r: MailboxAttachmentResult): MailboxAttachment => ({
  id: r.id,
  mailboxEmailId: r.mailbox_email_id,
  fileName: r.file_name,
  mimeType: r.mime_type,
  sizeBytes: Number(r.size_bytes),
  storagePath: r.storage_path,
  isInline: r.is_inline,
  createdAt: r.created_at,
  storageProvider: r.storage_provider ?? 'local',
  storageBucket: r.storage_bucket ?? null,
  contentSha256: r.content_sha256 ? r.content_sha256.trim() : null,
  storageEtag: r.storage_etag ?? null,
});

const toOption = (r: MailboxOptionResult): MailboxOption => ({
  id: r.id,
  address: r.address,
  folder: r.folder,
  moduleSlug: r.module_slug,
  moduleName: r.module_name,
});

/** One page of the application's emails, newest first; search matches subject and sender. */
export const listEmails = async (applicationCode: string, f: MailboxEmailListFilters) => {
  const rows = await callFunction<MailboxEmailListResult & PageColumns>('usp_mailbox_email_list', {
    p_application_code: applicationCode,
    p_status: f.status,
    p_mailbox_id: f.mailboxId,
    p_search: f.search || null,
    p_page: f.page,
    p_page_size: f.limit,
  });
  return { rows: rows.map(toListItem), ...toPageMeta(rows[0], f.limit) };
};

/** null when the email doesn't exist or belongs to another application. */
export const getEmail = async (applicationCode: string, emailId: string): Promise<MailboxEmailDetail | null> => {
  const [row] = await callFunction<MailboxEmailDetailResult>('usp_mailbox_email_get_by_id', {
    p_application_code: applicationCode,
    p_email_id: emailId,
  });
  return row ? toDetail(row) : null;
};

/**
 * Ignore / move back to New. Raises CA400 (status not New / Ignored, note too long), CA404 'Email not found.',
 * CA409 (linked to an invoice / Processed; a Failed email can only be ignored).
 */
export const setEmailStatus = async (applicationCode: string, emailId: string, w: MailboxEmailStatusWrite): Promise<MailboxEmailDetail> =>
  toDetail(
    await callFunctionSingle<MailboxEmailDetailResult>('usp_mailbox_email_set_status', {
      p_application_code: applicationCode,
      p_email_id: emailId,
      p_status: w.status,
      p_note: w.note,
    }),
  );

/** Files saved from one email. Not application-scoped: call it only for an email already loaded with getEmail. */
export const listAttachments = async (emailId: string): Promise<MailboxAttachment[]> =>
  (await callFunction<MailboxAttachmentResult>('usp_mailbox_attachment_list', { p_email_id: emailId })).map(toAttachment);

/** One saved file (for the signed file route). */
export const getAttachment = async (attachmentId: string): Promise<MailboxAttachment | null> => {
  const [row] = await callFunction<MailboxAttachmentResult>('usp_mailbox_attachment_get_by_id', { p_attachment_id: attachmentId });
  return row ? toAttachment(row) : null;
};

/** Mailboxes whose module belongs to the application (Inbox mailbox filter). */
export const listMailboxesForApplication = async (applicationCode: string): Promise<MailboxOption[]> =>
  (await callFunction<MailboxOptionResult>('usp_mailbox_list_for_application', { p_application_code: applicationCode })).map(toOption);
