import { callFunction, callFunctionSingle, toPageMeta, type PageColumns } from '../../../core/db/procedures.js';
import type { MailboxListFilters, MailboxSettings, MailboxWrite } from './mailboxes.models.js';

/** Settings > Email Registration persistence (app.usp_mailbox_list / _get_by_id / _save / _delete). */

// app.udt_mailbox_detail_result (+ paging columns for app.udt_mailbox_list_result)
interface MailboxDetailResult {
  id: number;
  address: string;
  folder: string;
  module_id: number;
  module_slug: string;
  module_name: string;
  is_active: boolean;
  last_polled_at: Date | null;
  last_error: string | null;
  created_at: Date;
  updated_at: Date;
}

const toMailboxSettings = (r: MailboxDetailResult): MailboxSettings => ({
  id: r.id,
  address: r.address,
  folder: r.folder,
  moduleId: r.module_id,
  moduleSlug: r.module_slug,
  moduleName: r.module_name,
  isActive: r.is_active,
  lastPolledAt: r.last_polled_at,
  lastError: r.last_error,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/** One page, ordered lower(address), lower(folder), id. Raises CA400 for a page size outside 1..100. */
export const listMailboxes = async (f: MailboxListFilters) => {
  const rows = await callFunction<MailboxDetailResult & PageColumns>('usp_mailbox_list', {
    p_search: f.search || null,
    p_page: f.page,
    p_page_size: f.limit,
  });
  return { rows: rows.map(toMailboxSettings), ...toPageMeta(rows[0], f.limit) };
};

export const getMailbox = async (id: number): Promise<MailboxSettings | null> => {
  const [row] = await callFunction<MailboxDetailResult>('usp_mailbox_get_by_id', { p_mailbox_id: id });
  return row ? toMailboxSettings(row) : null;
};

/**
 * Create (id null) or full replace. Raises CA400 (invalid address / folder, unknown or inactive
 * module - an update may keep its current module, D-016), CA404 (unknown id), CA409 (duplicate
 * address + folder). An address / folder change clears the poll cursor and status (D-017).
 */
export const saveMailbox = async (w: MailboxWrite): Promise<MailboxSettings> =>
  toMailboxSettings(
    await callFunctionSingle<MailboxDetailResult>('usp_mailbox_save', {
      p_mailbox_id: w.id,
      p_address: w.address,
      p_folder: w.folder,
      p_module_slug: w.moduleSlug,
      p_is_active: w.isActive,
    }),
  );

/** Raises CA404 (unknown id) and CA409 when the mailbox has received emails (D-013). */
export const deleteMailbox = async (id: number): Promise<number> =>
  (await callFunctionSingle<{ rows_affected: number }>('usp_mailbox_delete', { p_mailbox_id: id })).rows_affected;
