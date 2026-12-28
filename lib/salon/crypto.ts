import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

/**
 * Password hashing and session signing, with no framework imports, so the
 * seeding and migration scripts can use the same code the app does.
 */

export const MIN_PASSWORD_LENGTH = 8;
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };
const VERSION = 's1';

export type Role = 'platform' | 'chairman' | 'partner' | 'owner' | 'manager' | 'barber' | 'reception';
export type SalonUser = {
  id: string;
  salonId: string | null;
  username: string;
  displayName: string;
  role: Role;
  staffId: string | null;
};

export function hashPassword(password: string): string {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`the password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }
  const salt = randomBytes(16);
  const hash = scryptSync(password.normalize('NFKC'), salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64url'), hash.toString('base64url')].join('$');
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = (stored ?? '').trim().split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, n, r, p, salt, hash] = parts;
  const expected = Buffer.from(hash, 'base64url');
  if (!expected.length) return false;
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

/** A key of its own, derived from the site secret, so a cookie from one product is worthless in the other. */
export function sessionSecret(env: Record<string, string | undefined> = process.env): string {
  const own = (env.SALON_SESSION_SECRET || '').trim();
  if (own.length >= 32) return own;
  const base = (env.WORLD_SESSION_SECRET || '').trim();
  if (base.length < 16) return '';
  return createHmac('sha256', base).update('nexvora-salon-session').digest('base64url');
}

function sign(secret: string, payload: string): string {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

export function createSessionValue(user: SalonUser, options: { secret: string; now?: Date; ttlHours?: number }): { value: string; maxAge: number } {
  const ttlHours = options.ttlHours ?? 24 * 14;
  const expires = Math.floor((options.now ?? new Date()).getTime() / 1000) + ttlHours * 3600;
  const payload = [VERSION, expires, user.id, user.salonId ?? '-', user.role].join('.');
  return { value: `${payload}.${sign(options.secret, payload)}`, maxAge: ttlHours * 3600 };
}

export function readSessionValue(value: string | undefined | null, secret: string, now: Date = new Date()): SalonUser | null {
  if (!secret || !value) return null;
  const parts = value.split('.');
  if (parts.length !== 6 || parts[0] !== VERSION) return null;
  const [version, rawExpires, userId, salonId, role, signature] = parts;
  const payload = [version, rawExpires, userId, salonId, role].join('.');
  const expected = Buffer.from(sign(secret, payload));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  if (Number(rawExpires) * 1000 <= now.getTime()) return null;
  return { id: userId, salonId: salonId === '-' ? null : salonId, username: '', displayName: '', role: role as Role, staffId: null };
}

/**
 * Operational rank. A partner deliberately ranks at zero: they see money and
 * nothing else, so every operational check refuses them by default rather than
 * needing to remember they exist.
 */
const RANK: Record<Role, number> = { platform: 0, partner: 0, chairman: 5, owner: 4, manager: 3, reception: 2, barber: 1 };

export function can(user: SalonUser | null, minimum: Role): boolean {
  if (!user) return false;
  if (user.role === 'platform') return minimum === 'platform';
  return RANK[user.role] >= RANK[minimum];
}

export function isPlatform(user: SalonUser | null): boolean {
  return user?.role === 'platform';
}

/** Who may see money: the owners, the chairman, and the partners who own the money and nothing else. */
export function canSeeMoney(user: SalonUser | null): boolean {
  if (!user) return false;
  return ['owner', 'manager', 'chairman', 'partner'].includes(user.role);
}

/** A partner gets the numbers, not the customer list. */
export function canSeeClients(user: SalonUser | null): boolean {
  if (!user) return false;
  return user.role !== 'partner';
}

/** Partners cannot take money, void an invoice, change a price, edit staff or touch settings. */
export function isReadOnlyPartner(user: SalonUser | null): boolean {
  return user?.role === 'partner';
}
