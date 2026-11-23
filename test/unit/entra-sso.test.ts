import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { AddressInfo } from 'node:net';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose';
import { env } from '../../src/core/config/env.js';
import { errorHandler } from '../../src/core/http/error-handler.js';
import { createEntraVerifier, EntraTokenError } from '../../src/modules/auth/entra-token.js';
import { SessionStore } from '../../src/modules/auth/session-store.js';
import authController from '../../src/modules/auth/auth.controller.js';
import { sessions, setEntraVerifier } from '../../src/modules/auth/auth.service.js';

/**
 * Microsoft Entra ID sign-in: token validation against a local key pair standing in for the tenant's JWKS,
 * server-side sessions (sign-out and 30-minute idle timeout) and the /api/auth routes that need no database.
 */
const TENANT = '11111111-2222-3333-4444-555555555555';
const OTHER_TENANT = '99999999-2222-3333-4444-555555555555';
const API_CLIENT = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const AUDIENCE = `api://${API_CLIENT}`;

let signingKey: CryptoKey;
let otherKey: CryptoKey;
let verify: ReturnType<typeof createEntraVerifier>;

const entraToken = (claims: JWTPayload = {}, opts: { key?: CryptoKey; kid?: string; exp?: string | number; alg?: string } = {}) =>
  new SignJWT({
    tid: TENANT,
    oid: 'oid-1',
    scp: 'access_as_user',
    preferred_username: 'Jane.Doe@Contoso.com',
    name: 'Jane Doe',
    ...claims,
  })
    .setProtectedHeader({ alg: opts.alg ?? 'RS256', kid: opts.kid ?? 'key-1' })
    .setIssuer((claims.iss as string) ?? `https://login.microsoftonline.com/${TENANT}/v2.0`)
    .setAudience((claims.aud as string) ?? AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(opts.exp ?? '1h')
    .sign(opts.key ?? signingKey);

before(async () => {
  const pair = await generateKeyPair('RS256');
  signingKey = pair.privateKey;
  otherKey = (await generateKeyPair('RS256')).privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'key-1', alg: 'RS256', use: 'sig' };
  verify = createEntraVerifier({
    tenantId: TENANT,
    audiences: [AUDIENCE, API_CLIENT],
    requiredScope: 'access_as_user',
    keys: createLocalJWKSet({ keys: [jwk] }),
  });
});

describe('Entra ID token validation', () => {
  it('accepts a valid v2.0 access token and returns the lower-cased sign-in name', async () => {
    const identity = await verify(await entraToken());
    assert.deepEqual(identity, { email: 'jane.doe@contoso.com', objectId: 'oid-1', tenantId: TENANT, name: 'Jane Doe' });
  });

  it('accepts a v1.0 token (sts.windows.net issuer, upn claim)', async () => {
    const token = await entraToken({ iss: `https://sts.windows.net/${TENANT}/`, preferred_username: undefined, upn: 'jane@contoso.com' });
    assert.equal((await verify(token)).email, 'jane@contoso.com');
  });

  const rejected: [string, () => Promise<string>][] = [
    ['signed by an unknown key', () => entraToken({}, { key: otherKey })],
    ['an unknown key id', () => entraToken({}, { kid: 'other' })],
    ['expired', () => entraToken({}, { exp: Math.floor(Date.now() / 1000) - 3_600 })],
    ['for another API (audience)', () => entraToken({ aud: 'api://someone-else' })],
    ['from another issuer', () => entraToken({ iss: 'https://evil.example.com/v2.0' })],
    ['from another tenant (tid)', () => entraToken({ tid: OTHER_TENANT })],
    ['without the required scope (app-only token)', () => entraToken({ scp: undefined, roles: ['Invoices.Read'] })],
    ['without a user sign-in name', () => entraToken({ preferred_username: undefined })],
    ['without an object id', () => entraToken({ oid: undefined })],
  ];
  for (const [label, make] of rejected) {
    it(`rejects a token ${label}`, async () => {
      await assert.rejects(verify(await make()), EntraTokenError);
    });
  }

  it('rejects an unsigned (alg none) token', async () => {
    const [, p] = (await entraToken()).split('.');
    const none = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    await assert.rejects(verify(`${none}.${p}.`), EntraTokenError);
  });
});

describe('SessionStore', () => {
  it('ends a session after the idle timeout and keeps an active one alive', () => {
    let now = 0;
    const store = new SessionStore(30 * 60_000, () => now);
    const a = store.create('u1');
    const b = store.create('u1');

    now = 29 * 60_000;
    assert.equal(store.touch(a.id, 'u1'), true, 'activity at 29 min keeps a alive');
    now = 31 * 60_000;
    assert.equal(store.touch(b.id, 'u1'), false, 'b idle for 31 min');
    assert.equal(store.touch(a.id, 'u1'), true, 'a idle for only 2 min');
    now = 62 * 60_000;
    assert.equal(store.sweep(), 1);
    assert.equal(store.size, 0);
  });

  it('rejects a revoked session and a session id used with another user', () => {
    const store = new SessionStore(60_000);
    const s = store.create('u1');
    assert.equal(store.touch(s.id, 'u2'), false);
    assert.equal(store.revoke(s.id), true);
    assert.equal(store.touch(s.id, 'u1'), false);
    store.create('u3');
    store.create('u3');
    assert.equal(store.revokeUser('u3'), 2);
  });
});

describe('/api/auth routes (no database)', () => {
  let base = '';
  let server: ReturnType<ReturnType<typeof express>['listen']>;
  const saved = { enabled: env.AZURE_AD_ENABLED };

  before(async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/auth', authController);
    app.use(errorHandler);
    server = app.listen(0);
    await new Promise((r) => server.once('listening', r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/auth`;
  });
  after(() => {
    env.AZURE_AD_ENABLED = saved.enabled;
    setEntraVerifier(undefined);
    server.close();
  });

  const post = (path: string, body: unknown, token?: string) =>
    fetch(base + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });

  it('GET /options reports the sign-in methods and the idle timeout', async () => {
    const res = await fetch(base + '/options');
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.sessionIdleTimeoutMinutes, env.SESSION_IDLE_TIMEOUT_MINUTES);
    assert.equal(typeof body.ssoEnabled, 'boolean');
  });

  it('POST /sso answers 501 when Microsoft sign-in is not configured', async () => {
    env.AZURE_AD_ENABLED = false;
    const res = await post('/sso', { accessToken: await entraToken() });
    assert.equal(res.status, 501);
  });

  it('POST /sso answers 401 for an invalid Microsoft token (validated before any user lookup)', async () => {
    env.AZURE_AD_ENABLED = true;
    setEntraVerifier(verify);
    const res = await post('/sso', { accessToken: await entraToken({}, { key: otherKey }) });
    assert.equal(res.status, 401);
    assert.match((await res.json()).message, /Microsoft/);
  });

  it('rejects the token of a signed-out session (what POST /logout does)', async () => {
    const userId = '00000000-0000-4000-8000-000000000001';
    const session = sessions.create(userId);
    const token = jwt.sign({ sub: userId, role: 'User', sid: session.id }, env.JWT_SECRET, { expiresIn: '1h' });

    // The success path of /logout needs the user lookup (DB); logout() is sessions.revoke(sid)
    sessions.revoke(session.id);
    const res = await post('/logout', {}, token);
    assert.equal(res.status, 401);
    assert.match((await res.json()).message, /signed out/i);
  });

  it('rejects app tokens without a session id and tokens signed with another algorithm', async () => {
    const noSid = jwt.sign({ sub: 'x', role: 'User' }, env.JWT_SECRET, { expiresIn: '1h' });
    assert.equal((await post('/logout', {}, noSid)).status, 401);
    const hs512 = jwt.sign({ sub: 'x', role: 'User', sid: 'y' }, env.JWT_SECRET, { algorithm: 'HS512', expiresIn: '1h' });
    assert.equal((await post('/logout', {}, hs512)).status, 401);
  });
});
