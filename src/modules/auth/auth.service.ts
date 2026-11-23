import bcrypt from 'bcryptjs';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../../core/config/env.js';
import { HttpError } from '../../core/http/http-error.js';
import type { AuthUser } from './auth.models.js';
import { createEntraVerifier, EntraTokenError, type EntraVerifier } from './entra-token.js';
import { SessionStore } from './session-store.js';
import type { LoginUserRecord } from './users/users.models.js';
import { findUserForLogin, touchLastLogin } from './users/users.dal.js';

// ---- Business rules of sign-in / sign-out ----

/** Claims of the app's own JWT (HS256, signed with JWT_SECRET). */
export interface AppTokenClaims {
  sub: string;
  role: string;
  /** Server-side session id: the token is only valid while this session exists (see SessionStore). */
  sid: string;
}

export const sessions = new SessionStore(env.SESSION_IDLE_TIMEOUT_MINUTES * 60_000);

let entraVerifier: EntraVerifier | undefined;
const getEntraVerifier = () =>
  (entraVerifier ??= createEntraVerifier({
    tenantId: env.AZURE_AD_TENANT_ID,
    audiences: env.azureAdAudiences,
    requiredScope: env.AZURE_AD_REQUIRED_SCOPE || undefined,
  }));

/** Tests swap in a verifier backed by a local key pair. */
export const setEntraVerifier = (verifier: EntraVerifier | undefined) => {
  entraVerifier = verifier;
};

// Compared against when the user does not exist so response timing does not reveal valid usernames.
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', 10);

/** Public sign-in options for the login page (no secrets). */
export const authOptions = () => ({
  passwordLoginEnabled: env.AUTH_PASSWORD_LOGIN_ENABLED,
  ssoEnabled: env.AZURE_AD_ENABLED,
  sessionIdleTimeoutMinutes: env.SESSION_IDLE_TIMEOUT_MINUTES,
});

/** Opens a server-side session and issues the app JWT; profile shape expected by the UI's AuthContext. */
const startSession = async (user: LoginUserRecord) => {
  await touchLastLogin(user.id);
  const session = sessions.create(user.id);
  const claims: AppTokenClaims = { sub: String(user.id), role: user.role, sid: session.id };
  const token = jwt.sign(claims, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
  });

  return {
    id: user.id,
    username: user.email,
    name: user.name,
    email: user.email,
    role: user.role.toLowerCase(),
    assignedApps: user.assignedApps,
    authProvider: user.authProvider,
    sessionIdleTimeoutMinutes: env.SESSION_IDLE_TIMEOUT_MINUTES,
    token,
  };
};

/** Email / username + password (LOCAL users). */
export const login = async (username: string, password: string, isAD: boolean) => {
  if (isAD) throw HttpError.badRequest('Use "Sign in with Microsoft" (POST /api/auth/sso) for Azure AD accounts');
  if (!env.AUTH_PASSWORD_LOGIN_ENABLED) throw HttpError.forbidden('Password sign-in is disabled; use Sign in with Microsoft');

  const user = await findUserForLogin(username);
  const passwordOk = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);

  if (!user || !user.passwordHash || !passwordOk) throw HttpError.unauthorized('Invalid credentials');
  if (user.status !== 'Active') throw HttpError.forbidden('User account is suspended');

  return startSession(user);
};

/**
 * Microsoft Entra ID single sign-on: validates the Entra token (signature, issuer, tenant, audience, expiry, scope),
 * then maps the signed-in account to an Active "AD" user of app_auth.users by email. Roles and app access come
 * from this application (Settings > Users), never from the Entra token.
 */
export const ssoLogin = async (entraToken: string) => {
  if (!env.AZURE_AD_ENABLED) throw new HttpError(501, 'Microsoft sign-in is not configured on this server');

  let identity;
  try {
    identity = await getEntraVerifier()(entraToken);
  } catch (err) {
    if (err instanceof EntraTokenError) {
      console.warn(`[auth] Microsoft token rejected: ${err.message}`);
      throw HttpError.unauthorized('Invalid or expired Microsoft sign-in token');
    }
    console.error('[auth] Microsoft token validation failed', err);
    throw new HttpError(503, 'Microsoft sign-in is temporarily unavailable');
  }

  const user = await findUserForLogin(identity.email);
  if (!user || user.authProvider !== 'AD') {
    throw HttpError.forbidden('Your Microsoft account has no access to this application. Ask an administrator to add you.');
  }
  if (user.status !== 'Active') throw HttpError.forbidden('User account is suspended');

  return startSession(user);
};

/** Ends the session: the token (and any copy of it) is rejected from now on. */
export const logout = (sessionId: string) => {
  sessions.revoke(sessionId);
};

/** The signed-in user as the UI expects it (lower-case role, username = email). */
export const currentUserProfile = (user: AuthUser) => ({
  ...user,
  username: user.email,
  role: user.role.toLowerCase(),
  sessionIdleTimeoutMinutes: env.SESSION_IDLE_TIMEOUT_MINUTES,
});
