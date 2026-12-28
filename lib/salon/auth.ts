import { cookies } from 'next/headers';
import { getPool, loginLookup, withSalon, type LoginRow } from './db.ts';
import {
  createSessionValue,
  readSessionValue,
  sessionSecret,
  verifyPassword,
  type Role,
  type SalonUser,
} from './crypto.ts';

/**
 * Sign-in for the salon product: one account, and the salon comes from the
 * account. The cookie is signed and carries the tenant id, so a session can
 * never be pointed at a salon its user does not belong to.
 */

export const SALON_COOKIE = 'salon_session';
export { hashPassword, can, isPlatform, sessionSecret, verifyPassword, MIN_PASSWORD_LENGTH } from './crypto.ts';
export type { Role, SalonUser } from './crypto.ts';

export type SignInResult = { ok: true; user: SalonUser } | { ok: false; reason: 'invalid' | 'suspended' | 'unconfigured' };

export async function signIn(username: string, password: string): Promise<SignInResult> {
  const secret = sessionSecret();
  if (!secret) return { ok: false, reason: 'unconfigured' };
  const row: LoginRow | null = await loginLookup(username.trim());
  if (!row) return { ok: false, reason: 'invalid' };
  if (!row.active) return { ok: false, reason: 'suspended' };
  if (!verifyPassword(password, row.password_hash)) return { ok: false, reason: 'invalid' };
  const user: SalonUser = {
    id: row.id,
    salonId: row.salon_id,
    username: row.username,
    displayName: row.display_name,
    role: row.role,
    staffId: row.staff_id,
  };
  if (user.salonId) {
    await withSalon(user.salonId, (client) => client.query('update salon.users set last_login_at = now() where id = $1', [user.id]));
  }
  return { ok: true, user };
}

/** The signed-in user, re-read from the database so a deactivated account stops working at once. */
export async function currentUser(): Promise<SalonUser | null> {
  const jar = await cookies();
  const session = readSessionValue(jar.get(SALON_COOKIE)?.value, sessionSecret());
  if (!session) return null;
  const row = await lookupById(session.id);
  if (!row || !row.active) return null;
  if (row.role === 'platform' && session.salonId) return null;
  if (row.role !== 'platform' && row.salonId !== session.salonId) return null;
  return row;
}

async function lookupById(id: string): Promise<(SalonUser & { active: boolean }) | null> {
  const client = await getPool().connect();
  try {
    await client.query('begin');
    await client.query('set local role salon_app');
    const { rows } = await client.query<{
      id: string;
      salon_id: string | null;
      username: string;
      display_name: string;
      role: Role;
      staff_id: string | null;
      active: boolean;
    }>('select * from salon.login_lookup_by_id($1)', [id]);
    await client.query('commit');
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      salonId: row.salon_id,
      username: row.username,
      displayName: row.display_name,
      role: row.role,
      staffId: row.staff_id,
      active: row.active,
    };
  } catch {
    await client.query('rollback').catch(() => undefined);
    return null;
  } finally {
    client.release();
  }
}

export function sessionCookie(user: SalonUser): { name: string; value: string; maxAge: number } {
  const { value, maxAge } = createSessionValue(user, { secret: sessionSecret() });
  return { name: SALON_COOKIE, value, maxAge };
}
