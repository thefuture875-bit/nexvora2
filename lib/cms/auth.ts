/**
 * Owner sign-in for the content admin.
 *
 * The pattern is the world console's (`lib/world/auth.ts`), because it is the one
 * that fits a company of one: the password exists only as a scrypt hash in an
 * environment variable, the session is a signed cookie holding nothing but an
 * expiry, and revoking every session is one env change. The salon's login is the
 * other pattern in this repo and it is deliberately not used here: it needs a
 * users table, a tenant and roles, and the owner is one person with no tenants.
 *
 * The values are read from CONTENT_* first and fall back to the world console's
 * names, so an owner who already signed into /world can sign into /admin with the
 * same password without setting anything new. The cookie is separate, so signing
 * out of one does not sign out of the other.
 */

import { createSession, LoginThrottle, verifyPassword, verifySession } from '../world/auth.ts';

export const CONTENT_COOKIE = 'content_session';
export const CONTENT_LOGIN_PATH = '/admin/login';
export const CONTENT_HOME = '/admin';
export const DEFAULT_TTL_HOURS = 24 * 7;

export type ContentAuth = { passwordHash: string | null; sessionSecret: string | null; ttlHours: number };

export function contentAuthFromEnv(env: Record<string, string | undefined> = process.env): ContentAuth {
  const ttl = Number(env.CONTENT_SESSION_HOURS ?? env.WORLD_SESSION_HOURS);
  return {
    passwordHash: env.CONTENT_OWNER_PASSWORD_HASH?.trim() || env.WORLD_OWNER_PASSWORD_HASH?.trim() || null,
    sessionSecret: env.CONTENT_SESSION_SECRET?.trim() || env.WORLD_SESSION_SECRET?.trim() || null,
    ttlHours: Number.isFinite(ttl) && ttl > 0 ? ttl : DEFAULT_TTL_HOURS,
  };
}

/** True only for a cookie this deployment signed, unexpired. Any doubt is a no. */
export function sessionIsValid(value: string | undefined | null, auth: ContentAuth, now: Date = new Date()): boolean {
  return verifySession(value, { secret: auth.sessionSecret ?? '', now }).valid;
}

export function newSessionCookie(auth: ContentAuth): { name: string; value: string; maxAge: number } {
  const session = createSession({ secret: auth.sessionSecret ?? '', ttlHours: auth.ttlHours });
  return { name: CONTENT_COOKIE, value: session.value, maxAge: session.maxAge };
}

export function passwordMatches(password: string, auth: ContentAuth): boolean {
  if (!auth.passwordHash || !password) return false;
  return verifyPassword(password, auth.passwordHash);
}

/** Five wrong passwords per caller per fifteen minutes, held in this instance. */
export const loginThrottle = new LoginThrottle();
