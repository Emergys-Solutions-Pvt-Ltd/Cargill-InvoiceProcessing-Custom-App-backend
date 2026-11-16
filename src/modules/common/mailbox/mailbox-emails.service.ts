import { HttpError } from '../../../core/http/http-error.js';
import type { Paginated } from '../../../core/http/pagination.js';
import { verifyMailboxAttachmentSignature } from '../../../core/utils/file-url.js';
import type { AttachmentLocation } from '../attachments/storage/attachment-storage.service.js';
import type { ObjectContent } from '../attachments/storage/file-storage.js';
import { attachmentStorage } from '../attachments/storage/index.js';
import * as mailboxEmailsDal from './mailbox-emails.dal.js';
import {
  toMailboxEmailDetailDto,
  toMailboxEmailListItemDto,
  toMailboxOptionDto,
  type MailboxEmailDetailDto,
  type MailboxEmailListItemDto,
  type MailboxOptionDto,
} from './mailbox-emails.mapper.js';
import type { MailboxEmailListFilters, MailboxEmailStatusWrite } from './mailbox-emails.models.js';
import type { MailboxAttachment } from './mailbox.models.js';

/**
 * Application Inbox (D-020, D-021, D-023): received emails of every mailbox whose module belongs to
 * the application, Ignore / move back to New, and the signed PDF links. The DB functions hold the
 * rules (application scope, allowed status changes, CA400 / CA404 / CA409); any user with access to
 * the application may change a status.
 */
export interface MailboxEmailServiceDependencies {
  repo: Pick<
    typeof mailboxEmailsDal,
    'listEmails' | 'getEmail' | 'setEmailStatus' | 'listAttachments' | 'getAttachment' | 'listMailboxesForApplication'
  >;
  /** Streams a stored file (attachmentStorage.open in production). */
  openFile: (location: AttachmentLocation, range?: string) => Promise<ObjectContent>;
}

export const EMAIL_NOT_FOUND = 'Email not found.';

export class MailboxEmailService {
  constructor(private readonly deps: MailboxEmailServiceDependencies) {}

  async list(applicationCode: string, filters: MailboxEmailListFilters): Promise<Paginated<MailboxEmailListItemDto>> {
    const { rows, ...meta } = await this.deps.repo.listEmails(applicationCode, filters);
    return { data: rows.map(toMailboxEmailListItemDto), ...meta };
  }

  /** 404 when the email doesn't exist or belongs to another application. */
  async get(applicationCode: string, emailId: number): Promise<MailboxEmailDetailDto> {
    const email = await this.deps.repo.getEmail(applicationCode, emailId);
    if (!email) throw HttpError.notFound(EMAIL_NOT_FOUND);
    return toMailboxEmailDetailDto(email, await this.deps.repo.listAttachments(email.id));
  }

  /** Ignore (optional note) or move back to New; the DB raises CA400 / CA404 / CA409. */
  async setStatus(applicationCode: string, emailId: number, write: MailboxEmailStatusWrite): Promise<MailboxEmailDetailDto> {
    const email = await this.deps.repo.setEmailStatus(applicationCode, emailId, write);
    return toMailboxEmailDetailDto(email, await this.deps.repo.listAttachments(email.id));
  }

  async mailboxOptions(applicationCode: string): Promise<MailboxOptionDto[]> {
    return (await this.deps.repo.listMailboxesForApplication(applicationCode)).map(toMailboxOptionDto);
  }

  /**
   * GET /api/files/mailbox-attachments/:id - authorised by the signed link only (no Bearer token), like
   * invoice attachments. Only a mailbox signature is accepted, never an invoice one (D-023).
   */
  async openSignedAttachment(
    id: number,
    expires: number,
    sig: string,
    range?: string,
  ): Promise<{ attachment: MailboxAttachment; file: ObjectContent }> {
    if (!verifyMailboxAttachmentSignature(id, expires, sig)) throw HttpError.forbidden('Link is invalid or has expired');
    const attachment = await this.deps.repo.getAttachment(id);
    if (!attachment) throw HttpError.notFound('Attachment not found');
    return { attachment, file: await this.deps.openFile(attachment, range) };
  }
}

export const mailboxEmailService = new MailboxEmailService({
  repo: mailboxEmailsDal,
  openFile: (location, range) => attachmentStorage.open(location, range),
});
