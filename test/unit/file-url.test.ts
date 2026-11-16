import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import { env } from '../../src/core/config/env.js';
import {
  signedAttachmentUrl,
  signedMailboxAttachmentUrl,
  verifyAttachmentSignature,
  verifyMailboxAttachmentSignature,
} from '../../src/core/utils/file-url.js';

/**
 * Signed file links (no Bearer token). Invoice and mailbox links use HMAC inputs that can never be
 * equal, so an Inbox link can't open an invoice attachment with the same id and vice versa (D-023).
 */
const parts = (url: string) => {
  const u = new URL(url, 'http://x');
  return { path: u.pathname, expires: Number(u.searchParams.get('expires')), sig: u.searchParams.get('sig')! };
};
const now = () => Math.floor(Date.now() / 1000);

describe('file-url: mailbox attachment signatures', () => {
  it('builds /api/files/mailbox-attachments/:id links that verify until they expire', () => {
    const { path, expires, sig } = parts(signedMailboxAttachmentUrl(42));
    assert.equal(path, '/api/files/mailbox-attachments/42');
    assert.ok(expires > now() && expires <= now() + env.FILE_URL_TTL_SECONDS);
    assert.equal(verifyMailboxAttachmentSignature(42, expires, sig), true);
    assert.equal(verifyMailboxAttachmentSignature(43, expires, sig), false, 'another id');
    assert.equal(verifyMailboxAttachmentSignature(42, expires + 1, sig), false, 'changed expiry');
    assert.equal(verifyMailboxAttachmentSignature(42, expires, 'x'), false, 'wrong length');
    assert.equal(verifyMailboxAttachmentSignature(42, Number.NaN, sig), false);
  });

  it('rejects an expired link even when the signature matches', () => {
    const expired = now() - 1;
    const sig = crypto.createHmac('sha256', env.FILE_URL_SECRET).update(`mailbox|42|${expired}`).digest('base64url');
    assert.equal(verifyMailboxAttachmentSignature(42, expired, sig), false);
    assert.equal(verifyMailboxAttachmentSignature(42, now() + 60, crypto.createHmac('sha256', env.FILE_URL_SECRET).update(`mailbox|42|${now() + 60}`).digest('base64url')), true);
  });

  it('an invoice link never verifies as a mailbox link, and vice versa (same id)', () => {
    for (const app of ['gpp', 'sjo', 'rospbu', 'mailbox']) {
      const invoice = parts(signedAttachmentUrl(app, 42));
      assert.equal(verifyAttachmentSignature(app, 42, invoice.expires, invoice.sig), true, `${app} invoice link itself is valid`);
      assert.equal(verifyMailboxAttachmentSignature(42, invoice.expires, invoice.sig), false, `${app} invoice link as mailbox`);
    }
    const mailbox = parts(signedMailboxAttachmentUrl(42));
    for (const app of ['gpp', 'sjo', 'rospbu', 'mailbox']) {
      assert.equal(verifyAttachmentSignature(app, 42, mailbox.expires, mailbox.sig), false, `mailbox link as ${app} invoice`);
    }
  });
});
