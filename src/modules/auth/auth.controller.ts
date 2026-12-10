import { Router } from 'express';
import { z } from 'zod';
import { parse } from '../../core/http/validate.js';
import { authenticate } from './auth.middleware.js';
import { authOptions, currentUserProfile, login, logout, ssoLogin } from './auth.service.js';
import { getUserPreferences, updateUserPreferences } from './users/users.dal.js';

// REST controller - mounted at /api/auth
const router = Router();

const loginSchema = z.object({
  username: z.string().trim().min(1),
  password: z.string().min(1),
  isAD: z.boolean().optional().default(false),
});

/** PUT /me/preferences: only the keys sent change; a null view forgets that app module's view ("All Invoices"). */
export const preferencesSchema = z.object({
  language: z.enum(['en', 'es']).optional(),
  defaultViews: z.record(z.string().trim().min(1).max(100), z.uuid().nullable())
    .refine((views) => Object.keys(views).length <= 20, 'At most 20 app modules')
    .optional(),
}).strict();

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

/** GET /api/auth/me/preferences -> the signed-in user's UI preferences { language?, defaultViews? }. */
router.get('/me/preferences', authenticate, async (req, res) => {
  res.json(await getUserPreferences(req.user!.id));
});

/** PUT /api/auth/me/preferences  { language?, defaultViews?: { <app code>: viewId | null } } -> every preference after the change. */
router.put('/me/preferences', authenticate, async (req, res) => {
  const preferences = await updateUserPreferences(req.user!.id, parse(preferencesSchema, req.body));
  res.json({ message: 'Preferences saved', data: preferences });
});

export default router;
