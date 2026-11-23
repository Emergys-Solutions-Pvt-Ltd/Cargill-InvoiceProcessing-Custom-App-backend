import { randomUUID } from 'node:crypto';

/**
 * Server-side sessions behind the app's JWTs. A token is accepted only while its session (the "sid" claim) exists:
 *  - sign-out deletes the session, so the token stops working at once (even though it is not expired yet)
 *  - a session with no API activity for idleTimeoutMs is ended (30 minutes by default)
 *
 * Kept in memory: a restart signs everyone out, and with several API replicas each replica only knows its own
 * sessions - run a single replica, use sticky sessions, or replace this with a shared store (DB / Redis).
 */
export interface Session {
  id: string;
  userId: string;
  createdAt: number;
  lastSeenAt: number;
}

export class SessionStore {
  private readonly sessions = new Map<string, Session>();
  private sweeper?: NodeJS.Timeout;

  constructor(
    private readonly idleTimeoutMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  create(userId: string): Session {
    const at = this.now();
    const session = { id: randomUUID(), userId, createdAt: at, lastSeenAt: at };
    this.sessions.set(session.id, session);
    this.ensureSweeper();
    return session;
  }

  /** Records activity. False (and the session is removed) when it is unknown, signed out or idle too long. */
  touch(sessionId: string, userId: string): boolean {
    const session = this.sessions.get(sessionId);
    if (!session || session.userId !== userId) return false;
    const at = this.now();
    if (at - session.lastSeenAt > this.idleTimeoutMs) {
      this.sessions.delete(sessionId);
      return false;
    }
    session.lastSeenAt = at;
    return true;
  }

  revoke(sessionId: string): boolean {
    return this.sessions.delete(sessionId);
  }

  /** Ends every session of a user (e.g. after suspension). */
  revokeUser(userId: string): number {
    let count = 0;
    for (const [id, s] of this.sessions) if (s.userId === userId && this.sessions.delete(id)) count++;
    return count;
  }

  /** Removes idle sessions; returns how many. */
  sweep(): number {
    const at = this.now();
    let count = 0;
    for (const [id, s] of this.sessions) if (at - s.lastSeenAt > this.idleTimeoutMs && this.sessions.delete(id)) count++;
    return count;
  }

  get size() {
    return this.sessions.size;
  }

  private ensureSweeper() {
    if (this.sweeper) return;
    this.sweeper = setInterval(() => this.sweep(), 60_000);
    this.sweeper.unref();
  }
}
