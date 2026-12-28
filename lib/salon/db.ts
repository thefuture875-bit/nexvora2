import { Pool, type PoolClient, type QueryResultRow } from 'pg';

/**
 * The salon product is multi-tenant, so every tenant read and write runs inside
 * `withSalon`: one transaction that switches into the `salon_app` role and sets
 * `salon.current`. The policies in migration 0001 do the rest, which means a
 * query that forgets its salon filter returns nothing instead of someone else's
 * clients. The platform helpers do the same with `salon.platform` for the salon
 * registry only.
 */

let shared: Pool | null = null;

export function salonDatabaseUrl(env: Record<string, string | undefined> = process.env): string {
  return (env.SALON_DATABASE_URL || env.WORLD_DATABASE_URL || env.DATABASE_URL || '').trim();
}

export function getPool(): Pool {
  if (shared) return shared;
  const connectionString = salonDatabaseUrl();
  if (!connectionString) throw new Error('salon: no database configured (SALON_DATABASE_URL / WORLD_DATABASE_URL / DATABASE_URL)');
  shared = new Pool({ connectionString, max: 6, idleTimeoutMillis: 20_000, connectionTimeoutMillis: 10_000 });
  return shared;
}

async function begin(client: PoolClient, settings: Array<[string, string]>): Promise<void> {
  await client.query('begin');
  await client.query('set local role salon_app');
  for (const [key, value] of settings) await client.query('select set_config($1, $2, true)', [key, value]);
}

export async function withSalon<T>(salonId: string, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await begin(client, [['salon.current', salonId]]);
    const result = await fn(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** The platform (NEXVORA) side: the salon registry, and nothing inside a salon's books. */
export async function withPlatform<T>(fn: (client: PoolClient) => Promise<T>, salonId?: string): Promise<T> {
  const client = await getPool().connect();
  try {
    const settings: Array<[string, string]> = [['salon.platform', 'on']];
    if (salonId) settings.push(['salon.current', salonId]);
    await begin(client, settings);
    const result = await fn(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Sign-in happens before a salon is known, so it uses the narrow definer function. */
export type LoginRow = {
  id: string;
  salon_id: string | null;
  username: string;
  password_hash: string;
  role: 'platform' | 'owner' | 'manager' | 'barber' | 'reception';
  display_name: string;
  active: boolean;
  staff_id: string | null;
};

export async function loginLookup(username: string): Promise<LoginRow | null> {
  const client = await getPool().connect();
  try {
    await client.query('begin');
    await client.query('set local role salon_app');
    const { rows } = await client.query<LoginRow>('select * from salon.login_lookup($1)', [username]);
    await client.query('commit');
    return rows[0] ?? null;
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function one<T extends QueryResultRow>(client: PoolClient, sql: string, values: unknown[] = []): Promise<T | null> {
  const { rows } = await client.query<T>(sql, values);
  return rows[0] ?? null;
}

export async function many<T extends QueryResultRow>(client: PoolClient, sql: string, values: unknown[] = []): Promise<T[]> {
  const { rows } = await client.query<T>(sql, values);
  return rows;
}
