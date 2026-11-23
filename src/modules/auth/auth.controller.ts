import { Router } from 'express';
import { z } from 'zod';
import { parse } from '../../core/http/validate.js';
import { authenticate } from './auth.middleware.js';
import { authOptions, currentUserProfile, login, logout, ssoLogin } from './auth.service.js';

// REST controller - mounted at /api/auth
const router = Router();

const loginSchema = z.object({
  username: z.string().trim().min(1),
  password: z.string().min(1),
  isAD: z.boolean().optional().default(false),
});

const ssoSchema = z.object({
  /** Entra ID access token for this API (MSAL acquireToken with the API scope). */
  accessToken: z.string().trim().min(20).max(16_384),
});

/** GET /api/auth/options -> which sign-in methods the login page shows + the inactivity timeout (public). */
router.get('/options', (_req, res) => {
  res.json(authOptions());
});

/** POST /api/auth/login -> user profile + JWT (shape expected by AuthContext). */
router.post('/login', async (req, res) => {
  const { username, password, isAD } = parse(loginSchema, req.body);
  res.json(await login(username, password, isAD));
});

/** POST /api/auth/sso -> validates the Microsoft Entra ID token, returns the same profile + JWT as /login. */
router.post('/sso', async (req, res) => {
  const { accessToken } = parse(ssoSchema, req.body);
  res.json(await ssoLogin(accessToken));
});

/** POST /api/auth/logout -> ends the server-side session; the token is rejected from now on. */
router.post('/logout', authenticate, (req, res) => {
  logout(req.sessionId!);
  res.json({ message: 'Signed out' });
});

/** GET /api/auth/me -> current user, lets the UI refresh permissions without re-login (also keeps the session alive). */
router.get('/me', authenticate, (req, res) => {
  res.json(currentUserProfile(req.user!));
});

export default router;
