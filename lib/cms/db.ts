/**
 * One pool for the content store, resolved from the same connection string the
 * rest of the site uses (`WORLD_DATABASE_URL`, then `DATABASE_URL`).
 *
 * The pool hangs off `globalThis` because Next reloads modules in development,
 * and a pool per reload would leak connections.
 */
import pg from 'pg';
import { databaseUrlFromEnv } from '../world/env.ts';

type Holder = { pool?: pg.Pool; url?: string };
const KEY = Symbol.for('nexvora.cms.pool');

export function contentDatabaseUrl(env: Record<string, string | undefined> = process.env): string | null {
  return databaseUrlFromEnv(env);
}

/** The pool, or null when no database is configured. Null is a state the admin explains, not a crash. */
export function contentPool(env: Record<string, string | undefined> = process.env): pg.Pool | null {
  const url = contentDatabaseUrl(env);
  if (!url) return null;
  const store = globalThis as unknown as Record<symbol, Holder>;
  const holder = (store[KEY] ??= {});
  if (!holder.pool || holder.url !== url) {
    holder.pool = new pg.Pool({ connectionString: url, max: 3, connectionTimeoutMillis: 10_000, idleTimeoutMillis: 30_000 });
    holder.url = url;
  }
  return holder.pool;
}

export function databaseTarget(env: Record<string, string | undefined> = process.env): string {
  const url = contentDatabaseUrl(env);
  if (!url) return '';
  try {
    const parsed = new URL(url);
    return `${parsed.hostname}${parsed.port ? `:${parsed.port}` : ''}${parsed.pathname}`;
  } catch {
    return '(unreadable connection string)';
  }
}

/** A short, honest classification for the admin panel: no credentials, no stack trace. */
export function classifyContentDatabaseError(error: unknown): 'unreachable' | 'refused' | 'schema' {
  const message = error instanceof Error ? error.message : String(error ?? '');
  if (/ECONNREFUSED|ENOTFOUND|ETIMEDOUT|timeout|terminated|no pg_hba|does not exist/i.test(message)) {
    return /password|authentication|role|pg_hba/i.test(message) ? 'refused' : 'unreachable';
  }
  if (/permission denied|must be owner|read-only/i.test(message)) return 'schema';
  return 'unreachable';
}
