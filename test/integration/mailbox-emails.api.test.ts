import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { Readable } from 'node:stream';
import { after, before, beforeEach, describe, it } from 'node:test';
import express, { type RequestHandler } from 'express';
import { errorHandler } from '../../src/core/http/error-handler.js';
import { HttpError } from '../../src/core/http/http-error.js';
import { signedAttachmentUrl, signedMailboxAttachmentUrl } from '../../src/core/utils/file-url.js';
import { hasAppAccess } from '../../src/modules/auth/auth.middleware.js';
import type { AppModule } from '../../src/modules/common/apps/apps.models.js';
import type { AttachmentLocation } from '../../src/modules/common/attachments/storage/attachment-storage.service.js';
import { createApplicationMailboxesRouter, createMailboxEmailsRouter } from '../../src/modules/common/mailbox/mailbox-emails.controller.js';
import type {
  MailboxEmailDetail,
  MailboxEmailListFilters,
  MailboxEmailStatusWrite,
  MailboxOption,
} from '../../src/modules/common/mailbox/mailbox-emails.models.js';
import { MailboxEmailService } from '../../src/modules/common/mailbox/mailbox-emails.service.js';
import type { MailboxAttachment } from '../../src/modules/common/mailbox/mailbox.models.js';
import { uid } from '../support/fakes.js';

/**
 * /api/apps/:appId/mailbox-emails and /api/apps/:appId/mailboxes (application Inbox, D-023) through the
 * real routers and error handler, with an in-memory repository that copies the rules of the
 * app.usp_mailbox_email_* functions (application scope, CA400 / CA404 / CA409 messages).
 * requireAppAccess needs the database, so a stand-in with the same logic (hasAppAccess) is mounted.
 */
const dbError = (code: string, message: string) => Object.assign(new Error(message), { code });

const MODULES: Record<string, AppModule> = {
  GP: { moduleId: uid(101), slug: 'GP', name: 'GP', invoicePrefix: 'GP', applicationId: uid(201), applicationCode: 'GP', appSchema: 'gpp' },
  'gp-tool': { moduleId: uid(102), slug: 'gp-tool', name: 'GP Tool', invoicePrefix: 'GPT', applicationId: uid(201), applicationCode: 'GP', appSchema: 'gpp' },
  sjo: { moduleId: uid(105), slug: 'sjo', name: 'SJO', invoicePrefix: 'SJO', applicationId: uid(202), applicationCode: 'sjo', appSchema: 'sjo' },
};

interface FakeEmail extends MailboxEmailDetail {
  applicationCode: string;
}

const email = (n: number, over: Partial<FakeEmail> = {}): FakeEmail => ({
  id: uid(n),
  mailboxId: uid(1),
  mailboxAddress: 'gp-invoices@cargill.com',
  moduleSlug: 'gp-tool',
  moduleName: 'GP Tool',
  fromName: 'ACME Billing',
  fromAddress: 'billing@acme.com',
  subject: `Invoice ${n}`,
  receivedAt: new Date(`2026-11-0${n}T08:00:00Z`),
  attachmentCount: 0,
  status: 'New',
  statusNote: null,
  invoiceId: null,
  toAddresses: 'gp-invoices@cargill.com',
  ccAddresses: null,
  bodyText: 'Please find the invoice attached.',
  createdAt: new Date('2026-11-01T08:00:01Z'),
  updatedAt: new Date('2026-11-01T08:00:01Z'),
  applicationCode: 'GP',
  ...over,
});

class InMemoryInboxRepo {
  emails = new Map<string, FakeEmail>();
  attachments: MailboxAttachment[] = [];
  mailboxes: (MailboxOption & { applicationCode: string })[] = [
    { id: uid(1), address: 'gp-invoices@cargill.com', folder: 'inbox', moduleSlug: 'gp-tool', moduleName: 'GP Tool', applicationCode: 'GP' },
    { id: uid(2), address: 'freight@cargill.com', folder: 'inbox', moduleSlug: 'GP', moduleName: 'GP', applicationCode: 'GP' },
    { id: uid(3), address: 'sjo@cargill.com', folder: 'inbox', moduleSlug: 'sjo', moduleName: 'SJO', applicationCode: 'sjo' },
  ];
  listCalls: { applicationCode: string; filters: MailboxEmailListFilters }[] = [];
  statusCalls: { applicationCode: string; emailId: string; write: MailboxEmailStatusWrite }[] = [];

  private strip = ({ applicationCode: _a, ...rest }: FakeEmail): MailboxEmailDetail => ({ ...rest });

  listEmails = async (applicationCode: string, f: MailboxEmailListFilters) => {
    this.listCalls.push({ applicationCode, filters: f });
    const needle = f.search.toLowerCase();
    const all = [...this.emails.values()]
      .filter((e) => e.applicationCode === applicationCode)
      .filter((e) => !f.status || e.status === f.status)
      .filter((e) => !f.mailboxId || e.mailboxId === f.mailboxId)
      .filter((e) => !needle || [e.subject, e.fromName ?? '', e.fromAddress ?? ''].some((v) => v.toLowerCase().includes(needle)))
      .sort((a, b) => b.receivedAt.getTime() - a.receivedAt.getTime() || b.id.localeCompare(a.id));
    const totalPages = Math.max(1, Math.ceil(all.length / f.limit));
    const page = Math.min(Math.max(f.page, 1), totalPages);
    const rows = all.slice((page - 1) * f.limit, page * f.limit).map(this.strip);
    return { rows, totalItems: all.length, totalPages, page, limit: f.limit };
  };

  getEmail = async (applicationCode: string, emailId: string) => {
    const e = this.emails.get(emailId);
    return e && e.applicationCode === applicationCode ? this.strip(e) : null;
  };

  /** Copies app.usp_mailbox_email_set_status. */
  setEmailStatus = async (applicationCode: string, emailId: string, write: MailboxEmailStatusWrite) => {
    this.statusCalls.push({ applicationCode, emailId, write });
    if (!['New', 'Ignored'].includes(write.status)) throw dbError('CA400', 'Status must be New or Ignored.');
    if ((write.note ?? '').length > 1000) throw dbError('CA400', 'Note must be at most 1000 characters.');
    const e = this.emails.get(emailId);
    if (!e || e.applicationCode !== applicationCode) throw dbError('CA404', 'Email not found.');
    if (e.status === 'Processed' || e.invoiceId !== null) throw dbError('CA409', "This email is linked to an invoice and can't be changed.");
    if (e.status === 'Failed' && write.status !== 'Ignored') throw dbError('CA409', 'A failed email can only be ignored.');
    Object.assign(e, { status: write.status, statusNote: write.note, updatedAt: new Date('2026-11-05T12:00:00Z') });
    return this.strip(e);
  };

  listAttachments = async (emailId: string) => this.attachments.filter((a) => a.mailboxEmailId === emailId);

  getAttachment = async (id: string) => this.attachments.find((a) => a.id === id) ?? null;

  listMailboxesForApplication = async (applicationCode: string) =>
    this.mailboxes.filter((m) => m.applicationCode === applicationCode).map(({ applicationCode: _a, ...m }) => m);
}

const attachment = (n: number, e: number, over: Partial<MailboxAttachment> = {}): MailboxAttachment => ({
  id: uid(n),
  mailboxEmailId: uid(e),
  fileName: `INV-${n}.pdf`,
  mimeType: 'application/pdf',
  sizeBytes: 250_880,
  storagePath: `Inbox/2026/Nov/${e}/uuid-${n}.pdf`,
  isInline: false,
  createdAt: new Date('2026-11-01T08:00:02Z'),
  storageProvider: 's3',
  storageBucket: 'cargill-attachments',
  contentSha256: 'a'.repeat(64),
  storageEtag: '"etag"',
  ...over,
});

const LIST_KEYS = [
  'attachmentCount', 'fromAddress', 'fromName', 'id', 'invoiceId', 'mailboxAddress', 'mailboxId', 'moduleName', 'moduleSlug',
  'receivedAt', 'status', 'statusNote', 'subject',
];
const DETAIL_KEYS = [...LIST_KEYS, 'attachments', 'body', 'cc', 'createdAt', 'to', 'updatedAt'].sort();

describe('/api/apps/:appId/mailbox-emails and /mailboxes (Inbox)', () => {
  let base = '';
  let server: ReturnType<express.Express['listen']>;
  let repo: InMemoryInboxRepo;
  const service = () => new MailboxEmailService({ repo, openFile: async () => { throw new Error('not used'); } });

  /** x-test-apps: comma-separated assigned application codes of a "User". */
  const call = async (method: string, path: string, user: { role: string; apps?: string } | null, body?: unknown) => {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(user ? { 'x-test-role': user.role, 'x-test-apps': user.apps ?? '' } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, text, json: text ? JSON.parse(text) : null };
  };
  const gpUser = { role: 'User', apps: 'GP' };

  before(() => {
    const app = express();
    app.use(express.json());
    // Stand-in for authenticate (JWT + DB lookup)
    app.use((req, _res, next) => {
      const role = req.header('x-test-role');
      if (!role) throw HttpError.unauthorized('Missing bearer token');
      const assignedApps = (req.header('x-test-apps') ?? '').split(',').filter(Boolean);
      req.user = { id: uid(1007), email: 'user@cargill.com', name: 'User', role: role as 'Admin' | 'User', assignedApps };
      next();
    });
    // Stand-in for requireAppAccess (module lookup is a DB call); same access rule
    const requireAppAccess: RequestHandler = (req, res, next) => {
      const appModule = MODULES[String(req.params.appId)];
      if (!appModule) throw HttpError.notFound(`Application '${req.params.appId}' not found`);
      if (!hasAppAccess(req.user, appModule.applicationCode)) throw HttpError.forbidden(`No access to application '${appModule.applicationCode}'`);
      res.locals.appModule = appModule;
      next();
    };
    app.use('/api/apps/:appId/mailbox-emails', requireAppAccess, (req, res, next) => createMailboxEmailsRouter(service())(req, res, next));
    app.use('/api/apps/:appId/mailboxes', requireAppAccess, (req, res, next) => createApplicationMailboxesRouter(service())(req, res, next));
    app.use(errorHandler);
    server = app.listen(0);
    base = `http://localhost:${(server.address() as AddressInfo).port}/api/apps`;
  });

  after(() => {
    server.close();
  });

  beforeEach(() => {
    repo = new InMemoryInboxRepo();
    repo.emails.set(uid(1), email(1, { attachmentCount: 2, toAddresses: ' a@cargill.com, ,b@cargill.com ,', ccAddresses: 'c@cargill.com' }));
    repo.emails.set(uid(2), email(2, { mailboxId: uid(2), mailboxAddress: 'freight@cargill.com', moduleSlug: 'GP', moduleName: 'GP', subject: 'Freight bill', status: 'Ignored', statusNote: 'spam' }));
    repo.emails.set(uid(3), email(3, { status: 'Processed', invoiceId: uid(42) }));
    repo.emails.set(uid(4), email(4, { status: 'Failed', statusNote: 'INV.pdf is not a real PDF' }));
    repo.emails.set(uid(9), email(9, { applicationCode: 'sjo', mailboxId: uid(3), moduleSlug: 'sjo', moduleName: 'SJO', subject: 'SJO invoice' }));
    repo.attachments = [attachment(11, 1), attachment(12, 1, { sizeBytes: 512 }), attachment(91, 9)];
  });

  it('requires authentication and access to the application', async () => {
    assert.equal((await call('GET', '/GP/mailbox-emails', null)).status, 401);
    assert.equal((await call('GET', '/GP/mailboxes', null)).status, 401);
    const sjoUser = { role: 'User', apps: 'sjo' };
    for (const [method, path, body] of [
      ['GET', '/GP/mailbox-emails', undefined],
      ['GET', `/gp-tool/mailbox-emails/${uid(1)}`, undefined],
      ['PATCH', `/GP/mailbox-emails/${uid(1)}/status`, { status: 'Ignored' }],
      ['GET', '/GP/mailboxes', undefined],
    ] as const) {
      const res = await call(method, path, sjoUser, body);
      assert.equal(res.status, 403, `${method} ${path}`);
    }
    assert.equal(repo.statusCalls.length, 0);
    assert.equal((await call('GET', '/unknown/mailbox-emails', gpUser)).status, 404);
    assert.equal((await call('GET', '/GP/mailbox-emails', { role: 'Admin' })).status, 200);
  });

  it('lists the application emails with the exact item shape and default paging', async () => {
    const res = await call('GET', '/gp-tool/mailbox-emails', gpUser);
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(Object.keys(res.json).sort(), ['data', 'limit', 'page', 'totalItems', 'totalPages']);
    assert.equal(res.json.limit, 10);
    assert.equal(res.json.page, 1);
    assert.equal(res.json.totalItems, 4, 'only GP emails, every status when status is omitted');
    assert.deepEqual(res.json.data.map((e: { id: string }) => e.id), [uid(4), uid(3), uid(2), uid(1)]);
    const item = res.json.data[3];
    assert.deepEqual(Object.keys(item).sort(), LIST_KEYS);
    assert.equal(item.receivedAt, '2026-11-01T08:00:00.000Z');
    assert.equal(item.attachmentCount, 2);
    assert.equal(item.mailboxAddress, 'gp-invoices@cargill.com');
    assert.deepEqual(repo.listCalls[0], { applicationCode: 'GP', filters: { status: null, mailboxId: null, search: '', page: 1, limit: 10 } });
  });

  it('passes status, mailboxId, search, page and limit through; empty values mean "all"', async () => {
    let res = await call('GET', `/GP/mailbox-emails?status=Ignored&mailboxId=${uid(2)}&search=%20freight%20&page=1&limit=5`, gpUser);
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(repo.listCalls.at(-1), { applicationCode: 'GP', filters: { status: 'Ignored', mailboxId: uid(2), search: 'freight', page: 1, limit: 5 } });
    assert.deepEqual(res.json.data.map((e: { id: string }) => e.id), [uid(2)]);

    res = await call('GET', '/GP/mailbox-emails?status=&mailboxId=', gpUser);
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(repo.listCalls.at(-1)!.filters, { status: null, mailboxId: null, search: '', page: 1, limit: 10 });
  });

  it('rejects an invalid query with 400 and field errors', async () => {
    for (const [query, field] of [
      ['status=Deleted', 'status'],
      ['status=new', 'status'],
      ['limit=101', 'limit'],
      ['limit=0', 'limit'],
      ['page=0', 'page'],
      ['mailboxId=0', 'mailboxId'],
      ['mailboxId=abc', 'mailboxId'],
      ['mailboxId=123', 'mailboxId'],
    ]) {
      const res = await call('GET', `/GP/mailbox-emails?${query}`, gpUser);
      assert.equal(res.status, 400, query);
      assert.equal(res.json.message, 'Validation failed');
      assert.ok(res.json.details.fieldErrors[field], `${query}: ${res.text}`);
    }
    assert.equal(repo.listCalls.length, 0);
  });

  it('returns the detail: to / cc split, body, ISO dates, signed mailbox attachment links', async () => {
    const res = await call('GET', `/GP/mailbox-emails/${uid(1)}`, gpUser);
    assert.equal(res.status, 200, res.text);
    const d = res.json;
    assert.deepEqual(Object.keys(d).sort(), DETAIL_KEYS);
    assert.deepEqual(d.to, ['a@cargill.com', 'b@cargill.com']);
    assert.deepEqual(d.cc, ['c@cargill.com']);
    assert.equal(d.body, 'Please find the invoice attached.');
    assert.equal(d.createdAt, '2026-11-01T08:00:01.000Z');
    assert.equal(d.attachments.length, 2);
    assert.deepEqual(Object.keys(d.attachments[0]).sort(), ['fileName', 'id', 'size', 'url']);
    assert.deepEqual({ ...d.attachments[1], url: undefined }, { id: uid(12), fileName: 'INV-12.pdf', size: '512 B', url: undefined });
    assert.equal(d.attachments[0].size, '245 KB');
    assert.match(d.attachments[0].url, new RegExp(`^/api/files/mailbox-attachments/${uid(11)}\\?expires=\\d+&sig=[\\w-]+$`));
    assert.ok(!res.text.includes('Inbox/2026'), 'storage paths are never exposed');
    assert.ok(!res.text.includes('cargill-attachments'), 'buckets are never exposed');
  });

  it('detail: empty to / cc / body become [] / [] / ""', async () => {
    repo.emails.set(uid(5), email(5, { toAddresses: null, ccAddresses: '', bodyText: null }));
    const res = await call('GET', `/GP/mailbox-emails/${uid(5)}`, gpUser);
    assert.equal(res.status, 200, res.text);
    assert.deepEqual([res.json.to, res.json.cc, res.json.body, res.json.attachments], [[], [], '', []]);
  });

  it('detail: 404 "Email not found." for an unknown email or one of another application; 400 for a bad id', async () => {
    for (const path of [`/GP/mailbox-emails/${uid(999)}`, `/GP/mailbox-emails/${uid(9)}`]) {
      const res = await call('GET', path, gpUser);
      assert.equal(res.status, 404, path);
      assert.equal(res.json.message, 'Email not found.');
    }
    assert.equal((await call('GET', `/sjo/mailbox-emails/${uid(9)}`, { role: 'User', apps: 'sjo' })).status, 200);
    assert.equal((await call('GET', '/GP/mailbox-emails/abc', gpUser)).status, 400);
  });

  it('a numeric (non-uuid) email id is rejected with 400 before the DB is called (D-025)', async () => {
    const get = await call('GET', '/GP/mailbox-emails/123', gpUser);
    assert.equal(get.status, 400);
    assert.equal(get.json.message, 'Validation failed');
    assert.ok(get.json.details.fieldErrors.emailId, get.text);
    const patch = await call('PATCH', '/GP/mailbox-emails/123/status', gpUser, { status: 'Ignored' });
    assert.equal(patch.status, 400);
    assert.ok(patch.json.details.fieldErrors.emailId, patch.text);
    assert.equal(repo.statusCalls.length, 0);
  });

  it('PATCH status: ignore with a note, then move back to New', async () => {
    let res = await call('PATCH', `/GP/mailbox-emails/${uid(1)}/status`, gpUser, { status: 'Ignored', note: '  duplicate of #2  ' });
    assert.equal(res.status, 200, res.text);
    assert.equal(res.json.message, 'Email ignored');
    assert.deepEqual(Object.keys(res.json.data).sort(), DETAIL_KEYS);
    assert.equal(res.json.data.status, 'Ignored');
    assert.equal(res.json.data.statusNote, 'duplicate of #2');
    assert.equal(res.json.data.attachments.length, 2);
    assert.deepEqual(repo.statusCalls.at(-1), { applicationCode: 'GP', emailId: uid(1), write: { status: 'Ignored', note: 'duplicate of #2' } });

    res = await call('PATCH', `/GP/mailbox-emails/${uid(1)}/status`, gpUser, { status: 'New' });
    assert.equal(res.status, 200, res.text);
    assert.equal(res.json.message, 'Email moved back to New');
    assert.equal(res.json.data.status, 'New');
    assert.deepEqual(repo.statusCalls.at(-1)!.write, { status: 'New', note: null });

    res = await call('PATCH', `/GP/mailbox-emails/${uid(4)}/status`, gpUser, { status: 'Ignored', note: '' });
    assert.equal(res.status, 200, 'a Failed email can be ignored');
    assert.deepEqual(repo.statusCalls.at(-1)!.write, { status: 'Ignored', note: null });
  });

  it('PATCH status: 400 for an invalid body, without calling the DB', async () => {
    for (const [body, field] of [
      [{}, 'status'],
      [{ status: 'Processed' }, 'status'],
      [{ status: 'Failed' }, 'status'],
      [{ status: 'Ignored', note: 'x'.repeat(1001) }, 'note'],
      [{ status: 'Ignored', note: 5 }, 'note'],
    ] as const) {
      const res = await call('PATCH', `/GP/mailbox-emails/${uid(1)}/status`, gpUser, body);
      assert.equal(res.status, 400, JSON.stringify(body));
      assert.ok(res.json.details.fieldErrors[field], res.text);
    }
    assert.equal(repo.statusCalls.length, 0);
  });

  it('PATCH status: passes the DB 404 / 409 messages through', async () => {
    const cases: [string, unknown, number, string][] = [
      [`/GP/mailbox-emails/${uid(999)}/status`, { status: 'Ignored' }, 404, 'Email not found.'],
      [`/GP/mailbox-emails/${uid(9)}/status`, { status: 'Ignored' }, 404, 'Email not found.'],
      [`/GP/mailbox-emails/${uid(3)}/status`, { status: 'Ignored' }, 409, "This email is linked to an invoice and can't be changed."],
      [`/GP/mailbox-emails/${uid(4)}/status`, { status: 'New' }, 409, 'A failed email can only be ignored.'],
    ];
    for (const [path, body, status, message] of cases) {
      const res = await call('PATCH', path, gpUser, body);
      assert.equal(res.status, status, path);
      assert.equal(res.json.message, message);
    }
    assert.equal(repo.emails.get(uid(9))!.status, 'New', 'another application\'s email is untouched');
  });

  it('GET /mailboxes lists the application mailboxes as options', async () => {
    const res = await call('GET', '/gp-tool/mailboxes', gpUser);
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(res.json, [
      { id: uid(1), address: 'gp-invoices@cargill.com', folder: 'inbox', moduleSlug: 'gp-tool', moduleName: 'GP Tool' },
      { id: uid(2), address: 'freight@cargill.com', folder: 'inbox', moduleSlug: 'GP', moduleName: 'GP' },
    ]);
  });
});

describe('MailboxEmailService.openSignedAttachment (GET /api/files/mailbox-attachments/:id)', () => {
  const query = (url: string) => {
    const u = new URL(url, 'http://x');
    return { expires: Number(u.searchParams.get('expires')), sig: u.searchParams.get('sig')! };
  };

  const setup = () => {
    const repo = new InMemoryInboxRepo();
    repo.attachments = [attachment(11, 1)];
    const opened: { location: AttachmentLocation; range?: string }[] = [];
    const service = new MailboxEmailService({
      repo,
      openFile: async (location, range) => {
        opened.push({ location, range });
        return { body: Readable.from(['%PDF-']), contentType: 'application/pdf', contentLength: 5, contentRange: null, etag: null };
      },
    });
    return { service, opened };
  };

  it('opens the stored file of a validly signed link, honouring a Range', async () => {
    const { service, opened } = setup();
    const { expires, sig } = query(signedMailboxAttachmentUrl(uid(11)));
    const { attachment: att, file } = await service.openSignedAttachment(uid(11), expires, sig, 'bytes=0-4');
    assert.equal(att.fileName, 'INV-11.pdf');
    assert.equal(file.contentLength, 5);
    assert.equal(opened.length, 1);
    assert.equal(opened[0].range, 'bytes=0-4');
    assert.equal(opened[0].location.storageProvider, 's3');
    assert.equal(opened[0].location.storageBucket, 'cargill-attachments');
    assert.equal(opened[0].location.storagePath, 'Inbox/2026/Nov/1/uuid-11.pdf');
  });

  it('403 for an invoice link, a link of another id, an expired or tampered link; 404 for a missing row', async () => {
    const { service, opened } = setup();
    const invoice = query(signedAttachmentUrl('gpp', uid(11)));
    const other = query(signedMailboxAttachmentUrl(uid(12)));
    const valid = query(signedMailboxAttachmentUrl(uid(11)));
    for (const [expires, sig] of [
      [invoice.expires, invoice.sig],
      [other.expires, other.sig],
      [valid.expires, `${valid.sig.slice(0, -1)}${valid.sig.endsWith('A') ? 'B' : 'A'}`],
      [Math.floor(Date.now() / 1000) - 1, valid.sig],
    ] as const) {
      await assert.rejects(service.openSignedAttachment(uid(11), expires, sig), (err: HttpError) => err.status === 403);
    }
    const missing = query(signedMailboxAttachmentUrl(uid(77)));
    await assert.rejects(service.openSignedAttachment(uid(77), missing.expires, missing.sig), (err: HttpError) => err.status === 404 && err.message === 'Attachment not found');
    assert.equal(opened.length, 0);
  });
});
