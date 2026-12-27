import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { WorldError } from './errors.ts';

/**
 * Owner auth for a company of one.
 *
 * The password never lives in the database: only a scrypt hash sits in an
 * environment variable, so a database dump or a leaked connection string does
 * not hand anyone a login. Sessions are stateless signed cookies, so there is no
 * session table to leak either, and revoking every session is one env change.
 */

export const SESSION_COOKIE = 'world_session';
export const SESSION_VERSION = 'v1';
export const DEFAULT_TTL_HOURS = 24 * 7;
export const MIN_PASSWORD_LENGTH = 12;
export const MIN_SECRET_LENGTH = 32;

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

export class AuthConfigError extends WorldError {
  constructor(message: string) {
    super(message);
    this.name = 'AuthConfigError';
  }
}

/** `scrypt$N$r$p$salt$hash`, base64url, no padding. Put this in WORLD_OWNER_PASSWORD_HASH. */
export function hashPassword(password: string): string {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    throw new AuthConfigError(`the password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }
  const salt = randomBytes(16);
  const hash = scryptSync(password.normalize('NFKC'), salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64url'), hash.toString('base64url')].join('$');
}

/** Constant-time check of a password against a stored hash. A malformed hash is a config error, not a pass. */
export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.trim().split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, n, r, p, salt, hash] = parts;
  const expected = Buffer.from(hash, 'base64url');
  if (expected.length === 0) return false;
  try {
    const actual = scryptSync(password.normalize('NFKC'), Buffer.from(salt, 'base64url'), expected.length, {
      N: Number(n),
      r: Number(r),
      p: Number(p),
    });
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function sign(secret: string, payload: string): string {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

export type SessionCookie = { name: string; value: string; maxAge: number; expiresAt: Date };

/** A signed, expiring session value. Nothing secret is inside it: only the expiry. */
export function createSession(options: { secret: string; now?: Date; ttlHours?: number }): SessionCookie {
  const secret = options.secret?.trim() ?? '';
  if (secret.length < MIN_SECRET_LENGTH) {
    throw new AuthConfigError(`WORLD_SESSION_SECRET must be at least ${MIN_SECRET_LENGTH} characters`);
  }
  const now = options.now ?? new Date();
  const ttlHours = options.ttlHours ?? DEFAULT_TTL_HOURS;
  const expiresAt = new Date(now.getTime() + ttlHours * 3_600_000);
  const expires = Math.floor(expiresAt.getTime() / 1000);
  const payload = `${SESSION_VERSION}.${expires}`;
  return { name: SESSION_COOKIE, value: `${payload}.${sign(secret, payload)}`, maxAge: ttlHours * 3600, expiresAt };
}

export type SessionCheck = { valid: true; expiresAt: Date } | { valid: false; reason: 'missing' | 'malformed' | 'expired' | 'bad_signature' | 'unconfigured' };

/** Verify a cookie value: right shape, right signature, not expired. Any doubt is a refusal. */
export function verifySession(value: string | undefined | null, options: { secret: string; now?: Date }): SessionCheck {
  const secret = options.secret?.trim() ?? '';
  if (secret.length < MIN_SECRET_LENGTH) return { valid: false, reason: 'unconfigured' };
  if (!value) return { valid: false, reason: 'missing' };
  const parts = value.split('.');
  if (parts.length !== 3 || parts[0] !== SESSION_VERSION) return { valid: false, reason: 'malformed' };
  const [, rawExpires, signature] = parts;
  if (!/^\d+$/.test(rawExpires)) return { valid: false, reason: 'malformed' };
  const payload = `${SESSION_VERSION}.${rawExpires}`;
  const expected = Buffer.from(sign(secret, payload));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return { valid: false, reason: 'bad_signature' };
  const expiresAt = new Date(Number(rawExpires) * 1000);
  if (expiresAt.getTime() <= (options.now ?? new Date()).getTime()) return { valid: false, reason: 'expired' };
  return { valid: true, expiresAt };
}

export function parseCookieHeader(header: string | null | undefined): Record<string, string> {
  const jar: Record<string, string> = {};
  for (const part of (header ?? '').split(';')) {
    const index = part.indexOf('=');
    if (index < 1) continue;
    const name = part.slice(0, index).trim();
    if (!name) continue;
    jar[name] = part.slice(index + 1).trim();
  }
  return jar;
}

export function sessionFromRequest(request: Request): string | undefined {
  return parseCookieHeader(request.headers.get('cookie'))[SESSION_COOKIE];
}

/** The guard every world page and route runs. Returns the expiry or the reason it refused. */
export function requireSession(request: Request, options: { secret: string; now?: Date }): SessionCheck {
  return verifySession(sessionFromRequest(request), options);
}

/**
 * Failed logins per caller, held in memory. A serverless instance only throttles
 * its own traffic, which is enough to stop a script hammering one instance, and
 * it never blocks the owner permanently.
 */
export class LoginThrottle {
  private readonly hits = new Map<string, number[]>();
  private readonly max: number;
  private readonly windowMs: number;

  constructor(max = 5, windowMs = 15 * 60_000) {
    this.max = max;
    this.windowMs = windowMs;
  }

  private recent(key: string, now: number): number[] {
    return (this.hits.get(key) ?? []).filter((at) => now - at < this.windowMs);
  }

  blocked(key: string, now: number = Date.now()): boolean {
    return this.recent(key, now).length >= this.max;
  }

  fail(key: string, now: number = Date.now()): void {
    const recent = this.recent(key, now);
    recent.push(now);
    this.hits.set(key, recent);
  }

  clear(key: string): void {
    this.hits.delete(key);
  }
}

export function callerKey(request: Request): string {
  return request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
}

export type AuthConfig = { passwordHash: string | null; sessionSecret: string | null; ttlHours: number };

/** Read the owner's auth settings from the environment. Missing values are reported, never defaulted. */
export function authConfigFromEnv(env: Record<string, string | undefined> = process.env): AuthConfig {
  const ttl = Number(env.WORLD_SESSION_HOURS);
  return {
    passwordHash: env.WORLD_OWNER_PASSWORD_HASH?.trim() || null,
    sessionSecret: env.WORLD_SESSION_SECRET?.trim() || null,
    ttlHours: Number.isFinite(ttl) && ttl > 0 ? ttl : DEFAULT_TTL_HOURS,
  };
}
