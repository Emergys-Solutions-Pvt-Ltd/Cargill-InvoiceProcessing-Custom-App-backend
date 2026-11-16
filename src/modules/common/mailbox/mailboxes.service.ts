import { HttpError } from '../../../core/http/http-error.js';
import type { Paginated } from '../../../core/http/pagination.js';
import type { AppModule } from '../apps/apps.models.js';
import { findModuleBySlug } from '../apps/apps.dal.js';
import * as mailboxesDal from './mailboxes.dal.js';
import { toMailboxDto, type MailboxDto } from './mailboxes.mapper.js';
import type { MailboxListFilters } from './mailboxes.models.js';
import type { MailboxInput, MailboxUpdate } from './mailboxes.schemas.js';

/**
 * Settings > Email Configuration > Email Registration: registered mailboxes (admin only).
 * The DB functions hold the rules (validation, duplicates, D-013 delete block, D-016 / D-017);
 * the service only pre-checks the target module so that error comes back as a field error (D-018d).
 */
export interface MailboxServiceDependencies {
  repo: Pick<typeof mailboxesDal, 'listMailboxes' | 'getMailbox' | 'saveMailbox' | 'deleteMailbox'>;
  /** Active module of an active application, or null (app.usp_app_module_get_by_slug). */
  resolveModule: (slug: string) => Promise<AppModule | null>;
}

const unknownModule = (slug: string) =>
  HttpError.badRequest('Validation failed', {
    formErrors: [],
    fieldErrors: { moduleSlug: [`Unknown or inactive target application '${slug}'.`] },
  });

export class MailboxService {
  constructor(private readonly deps: MailboxServiceDependencies) {}

  async list(filters: MailboxListFilters): Promise<Paginated<MailboxDto>> {
    const { rows, ...meta } = await this.deps.repo.listMailboxes(filters);
    return { data: rows.map(toMailboxDto), ...meta };
  }

  async create(input: MailboxInput) {
    await this.checkModule(input.moduleSlug);
    return toMailboxDto(await this.deps.repo.saveMailbox({ id: null, ...input }));
  }

  /**
   * Full replace. D-016: keeping the mailbox's current module is always allowed (even when that
   * module is now inactive), so the pre-check only runs when the slug changes; the DB decides the rest.
   */
  async update(id: string, input: MailboxUpdate) {
    const current = await this.deps.repo.getMailbox(id);
    if (!current) throw HttpError.notFound('Mailbox not found.');
    if (input.moduleSlug !== current.moduleSlug) await this.checkModule(input.moduleSlug);
    return toMailboxDto(await this.deps.repo.saveMailbox({ id, ...input }));
  }

  /** The DB raises CA404 (unknown id) / CA409 (the mailbox has received emails: deactivate it instead). */
  async remove(id: string) {
    await this.deps.repo.deleteMailbox(id);
  }

  private async checkModule(slug: string) {
    if (!(await this.deps.resolveModule(slug))) throw unknownModule(slug);
  }
}

export const mailboxService = new MailboxService({ repo: mailboxesDal, resolveModule: findModuleBySlug });
