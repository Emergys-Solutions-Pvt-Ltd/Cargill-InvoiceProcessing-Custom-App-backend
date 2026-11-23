import { createRemoteJWKSet, errors as joseErrors, jwtVerify, type JWTVerifyGetKey } from 'jose';

/**
 * Validation of Microsoft Entra ID (Azure AD) tokens sent by the SPA after MSAL sign-in.
 *
 * Checks, all of which must pass:
 *  - signature against the tenant's published signing keys (JWKS, cached; refreshed when a new key id appears)
 *  - RS256 only, issuer = this tenant (v2.0 or v1.0 endpoint), audience = this API, not expired / not before
 *  - tid = the configured tenant, oid present (a real directory object)
 *  - scp contains the required delegated scope (when configured): rejects app-only tokens and tokens for other APIs
 */

export interface EntraIdentity {
  /** Sign-in name / email used to find the user in app_auth.users (lower-cased). */
  email: string;
  /** Entra object id of the user. */
  objectId: string;
  tenantId: string;
  name?: string;
}

export interface EntraVerifierOptions {
  tenantId: string;
  audiences: string[];
  /** Delegated scope that must appear in the scp claim; empty = not checked (e.g. ID tokens). */
  requiredScope?: string;
  /** Key source; defaults to the tenant's JWKS endpoint. Tests pass a local key set. */
  keys?: JWTVerifyGetKey;
  clockToleranceSeconds?: number;
}

/** Reason a token was rejected (logged; the client only gets a generic 401). */
export class EntraTokenError extends Error {}

export type EntraVerifier = (token: string) => Promise<EntraIdentity>;

export const createEntraVerifier = (options: EntraVerifierOptions): EntraVerifier => {
  const { tenantId, audiences, requiredScope } = options;
  const keys =
    options.keys ??
    createRemoteJWKSet(new URL(`https://login.microsoftonline.com/${tenantId}/discovery/v2.0/keys`), {
      timeoutDuration: 5_000,
      cooldownDuration: 30_000,
      cacheMaxAge: 6 * 60 * 60 * 1_000,
    });
  const issuers = [`https://login.microsoftonline.com/${tenantId}/v2.0`, `https://sts.windows.net/${tenantId}/`];

  return async (token) => {
    let payload;
    try {
      ({ payload } = await jwtVerify(token, keys, {
        issuer: issuers,
        audience: audiences,
        algorithms: ['RS256'],
        clockTolerance: options.clockToleranceSeconds ?? 60,
        requiredClaims: ['exp', 'iat', 'tid', 'oid'],
      }));
    } catch (err) {
      if (err instanceof joseErrors.JOSEError) throw new EntraTokenError(`${err.code}: ${err.message}`);
      throw err;
    }

    if (String(payload.tid).toLowerCase() !== tenantId.toLowerCase()) throw new EntraTokenError('Token is from another tenant');

    if (requiredScope) {
      const scopes = typeof payload.scp === 'string' ? payload.scp.split(' ') : [];
      if (!scopes.includes(requiredScope)) throw new EntraTokenError(`Token lacks the "${requiredScope}" scope`);
    }

    // v2.0 tokens: preferred_username (UPN / email); v1.0: upn or unique_name; guests may only have email
    const email = [payload.preferred_username, payload.email, payload.upn, payload.unique_name].find(
      (v): v is string => typeof v === 'string' && v.includes('@'),
    );
    if (!email) throw new EntraTokenError('Token has no user sign-in name');

    return {
      email: email.trim().toLowerCase(),
      objectId: String(payload.oid),
      tenantId: String(payload.tid),
      name: typeof payload.name === 'string' ? payload.name : undefined,
    };
  };
};
