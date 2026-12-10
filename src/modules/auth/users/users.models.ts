import type { Role } from '../auth.models.js';

export type UserStatus = 'Active' | 'Suspended';

export interface UserListItem {
  id: string;
  username: string;
  name: string;
  email: string;
  role: Role;
  status: UserStatus;
  authProvider: 'LOCAL' | 'AD';
  assignedApps: string[];
  /** The user's single team (app.teams, Settings > Configuration > Teams); null = no team. */
  teamId: string | null;
  teamName: string | null;
}

export interface LoginUserRecord extends UserListItem {
  passwordHash: string | null;
}

export interface UserListFilters {
  search: string;
  appFilter: string;
  roleFilter: string;
  page: number;
  limit: number;
}

export interface CreateUserInput {
  username: string;
  name: string;
  email: string;
  role: Role;
  authProvider: 'LOCAL' | 'AD';
  passwordHash: string | null;
  appCodes: string[];
  teamId: string | null;
}

export interface UpdateUserInput {
  name?: string;
  email?: string;
  role?: Role;
  status?: UserStatus;
  /** Replaces the assigned applications when provided. */
  appCodes?: string[];
  /** A team id moves the user to that team, null removes the team, undefined keeps it. */
  teamId?: string | null;
}

/** UI preferences of a user (app_auth.users.preferences). */
export interface UserPreferences {
  /** Language of the screens. */
  language?: 'en' | 'es';
  /** Last invoice list view chosen per app module slug (the URL :appId) (missing = built-in "All Invoices"). */
  defaultViews?: Record<string, string>;
}

/** A change of some preferences: only the keys sent change; a null view forgets that app module's view. */
export interface UserPreferencesChanges {
  language?: 'en' | 'es';
  defaultViews?: Record<string, string | null>;
}
