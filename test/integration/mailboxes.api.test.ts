import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, describe, it } from 'node:test';
import express from 'express';
import { errorHandler } from '../../src/core/http/error-handler.js';
import { HttpError } from '../../src/core/http/http-error.js';
import { requireAdmin } from '../../src/modules/auth/auth.middleware.js';
import { createAppModulesRouter } from '../../src/modules/common/apps/app-modules.controller.js';
import type { AppModule } from '../../src/modules/common/apps/apps.models.js';
import { createMailboxesRouter } from '../../src/modules/common/mailbox/mailboxes.controller.js';
import type { MailboxListFilters, MailboxSettings, MailboxWrite } from '../../src/modules/common/mailbox/mailboxes.models.js';
import { MailboxService } from '../../src/modules/common/mailbox/mailboxes.service.js';
import { uid } from '../support/fakes.js';

/**
 * /api/mailboxes and /api/app-modules through the real routers, admin guard and error handler,
 * with an in-memory repository that copies the rules of the app.usp_mailbox_* functions:
 * CA400 unknown / inactive module (an update may keep its current one, D-016), CA404, CA409 duplicate
 * address + folder (case-insensitive), D-017 (address / folder change clears cursor and poll status),
 * D-013 (no delete once emails were received).
 */
interface FakeModule {
  id: string;
  slug: string;
  name: string;
  applicationCode: string;
  active: boolean;
}

/** A row of app.mailboxes, incl. the Graph cursor that the settings API must never expose. */
interface FakeMailboxRow extends MailboxSettings {
  deltaLink: string | null;
}

const dbError = (code: string, message: string) => Object.assign(new Error(message), { code });

class InMemoryMailboxRepo {
  modules: FakeModule[] = [
    { id: uid(1), slug: 'gp-tool', name: 'GP Tool', applicationCode: 'GP', active: true },
    { id: uid(5), slug: 'sjo-invoice-processing', name: 'SJO Invoice Processing', applicationCode: 'sjo', active: true },
    { id: uid(9), slug: 'old-app', name: 'Old App', applicationCode: 'GP', active: false },
  ];
  rows = new Map<string, FakeMailboxRow>();
  /** Mailbox ids that have rows in app.mailbox_emails. */
  withEmails = new Set<string>();
  writes: MailboxWrite[] = [];
  seq = 1;

  private toSettings = ({ deltaLink: _deltaLink, ...rest }: FakeMailboxRow): MailboxSettings => ({ ...rest });

  /** Stand-in for app.usp_app_module_get_by_slug: active modules only. */
  resolveModule = async (slug: string): Promise<AppModule | null> => {
    const m = this.modules.find((x) => x.slug === slug && x.active);
    return m
      ? { moduleId: m.id, slug: m.slug, name: m.name, invoicePrefix: 'X', applicationId: uid(100), applicationCode: m.applicationCode, appSchema: 'gpp' }
      : null;
  };

  listMailboxes = async (f: MailboxListFilters) => {
    const needle = f.search.toLowerCase();
    const all = [...this.rows.values()]
      .filter((r) => !needle || [r.address, r.folder, r.moduleName].some((v) => v.toLowerCase().includes(needle)))
      .sort((a, b) => a.address.toLowerCase().localeCompare(b.address.toLowerCase()) || a.folder.toLowerCase().localeCompare(b.folder.toLowerCase()) || a.id.localeCompare(b.id));
    const totalPages = Math.max(1, Math.ceil(all.length / f.limit));
    const page = Math.min(Math.max(f.page, 1), totalPages);
    const rows = all.slice((page - 1) * f.limit, page * f.limit).map(this.toSettings);
    return { rows, totalItems: all.length, totalPages, page, limit: f.limit };
  };

  getMailbox = async (id: string) => {
    const row = this.rows.get(id);
    return row ? this.toSettings(row) : null;
  };

  saveMailbox = async (w: MailboxWrite) => {
    this.writes.push(w);
    const current = w.id === null ? null : this.rows.get(w.id);
    if (w.id !== null && !current) throw dbError('CA404', 'Mailbox not found.');
    const module = this.modules.find((m) => m.slug === w.moduleSlug);
    if (!module || (!module.active && (!current || module.id !== current.moduleId))) {
      throw dbError('CA400', `Unknown or inactive target application '${w.moduleSlug}'.`);
    }
    const duplicate = [...this.rows.values()].some(
      (r) => r.address.toLowerCase() === w.address.toLowerCase() && r.folder.toLowerCase() === w.folder.toLowerCase() && r.id !== w.id,
    );
    if (duplicate) throw dbError('CA409', 'A mailbox with this address and folder already exists.');

    const now = new Date();
    const locationChanged = !!current && (current.address !== w.address || current.folder !== w.folder);
    const row: FakeMailboxRow = {
      id: current?.id ?? uid(this.seq++),
      address: w.address,
      folder: w.folder,
      moduleId: module.id,
      moduleSlug: module.slug,
      moduleName: module.name,
      isActive: w.isActive,
      deltaLink: current && !locationChanged ? current.deltaLink : null,
      lastPolledAt: current && !locationChanged ? current.lastPolledAt : null,
      lastError: current && !locationChanged ? current.lastError : null,
      createdAt: current?.createdAt ?? now,
      updatedAt: now,
    };
    this.rows.set(row.id, row);
    return this.toSettings(row);
  };

  deleteMailbox = async (id: string) => {
    if (!this.rows.has(id)) throw dbError('CA404', 'Mailbox not found.');
    if (this.withEmails.has(id)) throw dbError('CA409', "This mailbox has received emails and can't be deleted. Set it to Inactive instead.");
    this.rows.delete(id);
    return 1;
  };

  /** What the poller would have written after a run. */
  markPolled(id: string, error: string | null = null) {
    const row = this.rows.get(id)!;
    Object.assign(row, { deltaLink: 'https://graph.microsoft.com/delta?token=abc', lastPolledAt: new Date('2026-11-01T10:00:00Z'), lastError: error });
  }
}

const DTO_KEYS = ['address', 'createdAt', 'folder', 'id', 'isActive', 'lastError', 'lastPolledAt', 'moduleName', 'moduleSlug', 'updatedAt'];

describe('/api/mailboxes and /api/app-modules', () => {
  let base = '';
  let server: ReturnType<express.Express['listen']>;
  let repo: InMemoryMailboxRepo;

  const call = async (method: string, path: string, role: string | null, body?: unknown) => {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(role ? { 'x-test-role': role } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, text, json: text ? JSON.parse(text) : null };
  };

  const create = (body: Record<string, unknown>) => call('POST', '/mailboxes', 'Admin', body);

  before(() => {
    const app = express();
    app.use(express.json());
    // Stand-in for authenticate (JWT + DB lookup): the role comes from a test header
    app.use((req, _res, next) => {
      const role = req.header('x-test-role');
      if (!role) throw HttpError.unauthorized('Missing bearer token');
      req.user = { id: uid(1000), email: 'admin@cargill.com', name: 'Admin', role: role as 'Admin' | 'User', assignedApps: ['GP'] };
      next();
    });
    app.use('/api/mailboxes', requireAdmin, (req, res, next) =>
      createMailboxesRouter(new MailboxService({ repo, resolveModule: repo.resolveModule }))(req, res, next),
    );
    app.use('/api/app-modules', requireAdmin, (req, res, next) =>
      createAppModulesRouter(async () =>
        repo.modules.filter((m) => m.active).map((m) => ({ slug: m.slug, name: m.name, applicationCode: m.applicationCode })),
      )(req, res, next),
    );
    app.use(errorHandler);
    server = app.listen(0);
    base = `http://localhost:${(server.address() as AddressInfo).port}/api`;
  });

  after(() => {
    server.close();
  });

  beforeEach(() => {
    repo = new InMemoryMailboxRepo();
  });

  it('requires authentication and the Admin role for every operation', async () => {
    assert.equal((await call('GET', '/mailboxes', null)).status, 401);
    assert.equal((await call('GET', '/app-modules', null)).status, 401);
    for (const [method, path] of [['GET', '/mailboxes'], ['POST', '/mailboxes'], ['PUT', `/mailboxes/${uid(1)}`], ['DELETE', `/mailboxes/${uid(1)}`], ['GET', '/app-modules']] as const) {
      const res = await call(method, path, 'User', method === 'GET' || method === 'DELETE' ? undefined : {});
      assert.equal(res.status, 403, `${method} ${path}`);
    }
    assert.equal(repo.writes.length, 0);
  });

  it('GET /app-modules returns { slug, name, applicationCode } of active modules only', async () => {
    const res = await call('GET', '/app-modules', 'Admin');
    assert.equal(res.status, 200);
    assert.deepEqual(res.json, [
      { slug: 'gp-tool', name: 'GP Tool', applicationCode: 'GP' },
      { slug: 'sjo-invoice-processing', name: 'SJO Invoice Processing', applicationCode: 'sjo' },
    ]);
  });

  it('creates a mailbox: address trimmed + lowercased, folder defaults to inbox, exact DTO without internals', async () => {
    const res = await create({ address: '  Invoices@Cargill.COM ', moduleSlug: 'gp-tool', deltaLink: 'injected', moduleId: 9 });
    assert.equal(res.status, 201, res.text);
    assert.match(res.json.message, /invoices@cargill\.com/);
    const data = res.json.data;
    assert.deepEqual(Object.keys(data).sort(), DTO_KEYS);
    assert.equal(data.address, 'invoices@cargill.com');
    assert.equal(data.folder, 'inbox');
    assert.equal(data.moduleSlug, 'gp-tool');
    assert.equal(data.moduleName, 'GP Tool');
    assert.equal(data.isActive, true);
    assert.equal(data.lastPolledAt, null);
    assert.equal(data.lastError, null);
    assert.ok(!Number.isNaN(Date.parse(data.createdAt)) && data.createdAt.endsWith('Z'));
    assert.ok(!/deltaLink|delta_link|moduleId/.test(res.text));
    assert.deepEqual(repo.writes[0], { id: null, address: 'invoices@cargill.com', folder: 'inbox', moduleSlug: 'gp-tool', isActive: true });
  });

  it('validates input with field errors (address, folder pattern, moduleSlug) before touching the DB', async () => {
    const bad = await create({ address: 'not-an-email', folder: 'Inbox/Invoices', moduleSlug: '' });
    assert.equal(bad.status, 400);
    assert.equal(bad.json.message, 'Validation failed');
    for (const field of ['address', 'folder', 'moduleSlug']) assert.ok(field in bad.json.details.fieldErrors, field);

    for (const folder of ['inbox', 'AAMkAGI2TAAA=', 'Archive_2026-11.x+y']) {
      assert.equal((await create({ address: `${repo.seq}@cargill.com`, folder, moduleSlug: 'gp-tool' })).status, 201, folder);
    }
    assert.equal((await create({ address: 'a@cargill.com', folder: 'Inbox Invoices', moduleSlug: 'gp-tool' })).status, 400);
  });

  it('unknown or inactive module on create -> 400 details.fieldErrors.moduleSlug (pre-check, no save)', async () => {
    for (const moduleSlug of ['nope', 'old-app']) {
      const res = await create({ address: 'ap@cargill.com', moduleSlug });
      assert.equal(res.status, 400, moduleSlug);
      assert.deepEqual(res.json.details.fieldErrors.moduleSlug, [`Unknown or inactive target application '${moduleSlug}'.`]);
    }
    assert.equal(repo.writes.length, 0);
  });

  it('duplicate address + folder (case-insensitive) -> 409 with the DB message', async () => {
    assert.equal((await create({ address: 'ap@cargill.com', folder: 'inbox', moduleSlug: 'gp-tool' })).status, 201);
    const dup = await create({ address: 'AP@cargill.com', folder: 'INBOX', moduleSlug: 'sjo-invoice-processing' });
    assert.equal(dup.status, 409);
    assert.equal(dup.json.message, 'A mailbox with this address and folder already exists.');
    assert.equal((await create({ address: 'ap@cargill.com', folder: 'archive', moduleSlug: 'gp-tool' })).status, 201);
  });

  it('lists a page { data, totalItems, totalPages, page, limit }: default limit 10, max 100, search, order by address', async () => {
    for (const a of ['c', 'a', 'b']) await create({ address: `${a}@cargill.com`, moduleSlug: a === 'b' ? 'sjo-invoice-processing' : 'gp-tool' });
    const all = await call('GET', '/mailboxes', 'Admin');
    assert.equal(all.status, 200);
    assert.deepEqual(Object.keys(all.json).sort(), ['data', 'limit', 'page', 'totalItems', 'totalPages']);
    assert.equal(all.json.limit, 10);
    assert.deepEqual(all.json.data.map((m: { address: string }) => m.address), ['a@cargill.com', 'b@cargill.com', 'c@cargill.com']);
    assert.ok(!/deltaLink|moduleId/.test(all.text));

    const paged = await call('GET', '/mailboxes?page=2&limit=2', 'Admin');
    assert.deepEqual([paged.json.totalItems, paged.json.totalPages, paged.json.page, paged.json.limit, paged.json.data.length], [3, 2, 2, 2, 1]);

    const searched = await call('GET', '/mailboxes?search=SJO', 'Admin');
    assert.deepEqual(searched.json.data.map((m: { address: string }) => m.address), ['b@cargill.com']);

    assert.equal((await call('GET', '/mailboxes?limit=101', 'Admin')).status, 400);
    assert.equal((await call('GET', '/mailboxes?page=0', 'Admin')).status, 400);
  });

  it('PUT is a full replace: every field required, unknown id -> 404, bad id -> 400', async () => {
    const { json } = await create({ address: 'ap@cargill.com', moduleSlug: 'gp-tool' });
    assert.match(json.data.id, /^[0-9a-f-]{36}$/, 'ids are uuid strings (D-025)');
    const partial = await call('PUT', `/mailboxes/${json.data.id}`, 'Admin', { isActive: false });
    assert.equal(partial.status, 400);
    for (const field of ['address', 'folder', 'moduleSlug']) assert.ok(field in partial.json.details.fieldErrors, field);
    const noActive = await call('PUT', `/mailboxes/${json.data.id}`, 'Admin', { address: 'ap@cargill.com', folder: 'inbox', moduleSlug: 'gp-tool' });
    assert.ok('isActive' in noActive.json.details.fieldErrors);

    const full = { address: 'ap@cargill.com', folder: 'inbox', moduleSlug: 'gp-tool', isActive: false };
    const missing = await call('PUT', `/mailboxes/${uid(999)}`, 'Admin', full);
    assert.equal(missing.status, 404);
    assert.equal(missing.json.message, 'Mailbox not found.');
    assert.equal((await call('PUT', '/mailboxes/abc', 'Admin', full)).status, 400);
    const numeric = await call('PUT', '/mailboxes/123', 'Admin', full);
    assert.equal(numeric.status, 400, 'a numeric id is no longer accepted (D-025)');
    assert.ok('id' in numeric.json.details.fieldErrors);
    assert.equal((await call('DELETE', '/mailboxes/123', 'Admin')).status, 400);
    assert.equal(repo.writes.length, 1, 'only the create reached the DB');

    const toggled = await call('PUT', `/mailboxes/${json.data.id}`, 'Admin', full);
    assert.equal(toggled.status, 200, toggled.text);
    assert.match(toggled.json.message, /saved/);
    assert.equal(toggled.json.data.isActive, false);
  });

  it('D-017: an address or folder change clears cursor and poll status; an Active toggle keeps them', async () => {
    const { json } = await create({ address: 'ap@cargill.com', moduleSlug: 'gp-tool' });
    const id = json.data.id;
    repo.markPolled(id, 'Mailbox not found');

    const toggled = await call('PUT', `/mailboxes/${id}`, 'Admin', { address: 'ap@cargill.com', folder: 'inbox', moduleSlug: 'sjo-invoice-processing', isActive: false });
    assert.equal(toggled.json.data.lastPolledAt, '2026-11-01T10:00:00.000Z');
    assert.equal(toggled.json.data.lastError, 'Mailbox not found');
    assert.ok(repo.rows.get(id)!.deltaLink);

    const moved = await call('PUT', `/mailboxes/${id}`, 'Admin', { address: 'AP2@cargill.com', folder: 'inbox', moduleSlug: 'sjo-invoice-processing', isActive: true });
    assert.equal(moved.status, 200, moved.text);
    assert.equal(moved.json.data.address, 'ap2@cargill.com');
    assert.equal(moved.json.data.lastPolledAt, null);
    assert.equal(moved.json.data.lastError, null);
    assert.equal(repo.rows.get(id)!.deltaLink, null);
  });

  it('D-016: keeping the current (now inactive) module is not blocked; switching to an unknown or inactive one -> 400', async () => {
    const { json } = await create({ address: 'ap@cargill.com', moduleSlug: 'sjo-invoice-processing' });
    const id = json.data.id;
    repo.modules.find((m) => m.slug === 'sjo-invoice-processing')!.active = false;

    const kept = await call('PUT', `/mailboxes/${id}`, 'Admin', { address: 'ap@cargill.com', folder: 'archive', moduleSlug: 'sjo-invoice-processing', isActive: false });
    assert.equal(kept.status, 200, kept.text);
    assert.equal(kept.json.data.moduleSlug, 'sjo-invoice-processing');
    assert.equal(kept.json.data.folder, 'archive');

    for (const moduleSlug of ['unknown-x', 'old-app']) {
      const switched = await call('PUT', `/mailboxes/${id}`, 'Admin', { address: 'ap@cargill.com', folder: 'archive', moduleSlug, isActive: false });
      assert.equal(switched.status, 400, moduleSlug);
      assert.deepEqual(switched.json.details.fieldErrors.moduleSlug, [`Unknown or inactive target application '${moduleSlug}'.`]);
    }
    assert.equal(repo.writes.length, 2, 'rejected switches never reach the DB');
  });

  it('DELETE removes a mailbox without emails; 409 once it has emails; 404 when unknown', async () => {
    const a = (await create({ address: 'a@cargill.com', moduleSlug: 'gp-tool' })).json.data.id;
    const b = (await create({ address: 'b@cargill.com', moduleSlug: 'gp-tool' })).json.data.id;
    repo.withEmails.add(b);

    const ok = await call('DELETE', `/mailboxes/${a}`, 'Admin');
    assert.equal(ok.status, 200);
    assert.deepEqual(ok.json, { message: 'Mailbox deleted', data: { id: a } });
    assert.ok(!repo.rows.has(a));

    const blocked = await call('DELETE', `/mailboxes/${b}`, 'Admin');
    assert.equal(blocked.status, 409);
    assert.equal(blocked.json.message, "This mailbox has received emails and can't be deleted. Set it to Inactive instead.");
    assert.ok(repo.rows.has(b));

    assert.equal((await call('DELETE', `/mailboxes/${a}`, 'Admin')).status, 404);
  });
});
