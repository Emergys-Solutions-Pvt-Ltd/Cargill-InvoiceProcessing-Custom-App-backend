import type { AuthUser } from '../../modules/auth/auth.models.js';

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      /** Server-side session of the bearer token (set by authenticate). */
      sessionId?: string;
    }
  }
}

export {};
