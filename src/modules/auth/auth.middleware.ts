import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../../core/config/env.js';
import { HttpError } from '../../core/http/http-error.js';
import { findActiveAuthUser } from './users/users.service.js';
import { findAppModule } from '../common/apps/apps.service.js';
import { sessions, type AppTokenClaims } from './auth.service.js';

/**
 * Verifies the Bearer token (HS256 app JWT), checks its server-side session is still open (not signed out,
 * not idle longer than SESSION_IDLE_TIMEOUT_MINUTES) and reloads the user so suspensions and
 * app re-assignments take effect immediately, not only at next login.
 */
export const authenticate: RequestHandler = async (req, _res, next) => {
  const header = req.headers.authorization ?? '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) throw HttpError.unauthorized('Missing bearer token');

  let payload: AppTokenClaims;
  try {
    payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] }) as AppTokenClaims;
  } catch {
    throw HttpError.unauthorized('Invalid or expired token');
  }

  // Tokens without a session (issued before sessions existed) or of a signed-out / idle session are rejected
  if (typeof payload.sid !== 'string' || !sessions.touch(payload.sid, String(payload.sub))) {
    throw HttpError.unauthorized('Session expired or signed out');
  }

  const user = await findActiveAuthUser(payload.sub);
  if (!user) {
    sessions.revoke(payload.sid);
    throw HttpError.unauthorized('User is no longer active');
  }

  req.user = user;
  req.sessionId = payload.sid;
  next();
};

export const requireAdmin: RequestHandler = (req, _res, next) => {
  if (req.user?.role !== 'Admin') throw HttpError.forbidden('Administrator role required');
  next();
};

export const hasAppAccess = (user: Express.Request['user'], applicationCode: string) =>
  !!user && (user.role === 'Admin' || user.assignedApps.some((a) => a.toLowerCase() === applicationCode.toLowerCase()));

/** Resolves :appId (a module slug such as "gp-tool") and checks the user may use its parent application. */
export const requireAppAccess: RequestHandler = async (req, res, next) => {
  const slug = String(req.params.appId ?? '');
  const appModule = await findAppModule(slug);
  if (!appModule) throw HttpError.notFound(`Application '${slug}' not found`);
  if (!hasAppAccess(req.user, appModule.applicationCode)) {
    throw HttpError.forbidden(`No access to application '${appModule.applicationCode}'`);
  }
  res.locals.appModule = appModule;
  next();
};
