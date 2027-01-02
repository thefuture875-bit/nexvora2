/**
 * The content store at the pool level: prepare it, read it for the admin, read
 * it for the public site.
 *
 * Two rules decide everything here.
 *
 *   1. The admin heals itself. Opening `/admin` creates the tables and, the very
 *      first time only, writes the starting entries. No command to remember.
 *   2. The public site never depends on the database being there. A missing
 *      connection string, a paused database or an empty table all fall back to
 *      the content already in `lib/content.ts`, so a customer never sees an
 *      error page because of a database.
 */

import { classifyContentDatabaseError, contentPool, databaseTarget } from './db.ts';
import * as repo from './repo.ts';
import type { Queryable } from './repo.ts';
import { applySchema, type SchemaPool } from './schema.ts';
import { seedWorks } from './seed.ts';
import { staticWork, staticWorks } from './static.ts';
import { toPublicWork, type PublicWork, type WorkRecord } from './works.ts';
import { toPublicPerson, type PersonRecord, type PublicPerson } from './people.ts';

export type StoreState =
  | { status: 'ready' }
  | { status: 'no-database' }
  | { status: 'error'; reason: 'unreachable' | 'refused' | 'schema'; target: string };

const ENSURED = Symbol.for('nexvora.cms.ensured');
type Ensured = { promise?: Promise<void>; url?: string };

/**
 * Create the tables if they are missing, and write the starting entries only
 * when this call is the one that created them. Deleting every entry later does
 * not bring them back.
 */
export async function ensureStore(pool: SchemaPool): Promise<{ created: boolean }> {
  const { rows } = await pool.query("select to_regclass('public.site_works') is not null as present");
  const present = rows[0]?.present === true || rows[0]?.present === 't';
  await applySchema(pool);
  if (!present) await repo.insertSeedWorks(pool, seedWorks());
  return { created: !present };
}

/** The same thing, once per process: every admin request would otherwise re-check the schema. */
export async function ensureStoreOnce(pool: SchemaPool): Promise<void> {
  const holder = ((globalThis as unknown as Record<symbol, Ensured>)[ENSURED] ??= {});
  const url = String((pool as unknown as { options?: { connectionString?: string } }).options?.connectionString ?? '');
  if (holder.promise && holder.url === url) return holder.promise;
  holder.url = url;
  holder.promise = ensureStore(pool).then(
    () => undefined,
    (error: unknown) => {
      holder.promise = undefined;
      throw error;
    },
  );
  return holder.promise;
}

export type Store<T> = { status: 'ready'; value: T } | { status: 'no-database' } | { status: 'error'; reason: 'unreachable' | 'refused' | 'schema'; target: string };

/** Everything the admin shows, or the reason it cannot be shown. */
export async function openStore<T>(read: (pool: NonNullable<ReturnType<typeof contentPool>>) => Promise<T>): Promise<Store<T>> {
  const pool = contentPool();
  if (!pool) return { status: 'no-database' };
  try {
    await ensureStoreOnce(pool);
    return { status: 'ready', value: await read(pool) };
  } catch (error) {
    return { status: 'error', reason: classifyContentDatabaseError(error), target: databaseTarget() };
  }
}

export type AdminWorks = { works: WorkRecord[] };
export type AdminPeople = { people: PersonRecord[] };

export function readAdminWorks(): Promise<Store<AdminWorks>> {
  return openStore(async (pool) => ({ works: await repo.listWorks(pool) }));
}

export function readAdminPeople(): Promise<Store<AdminPeople>> {
  return openStore(async (pool) => ({ people: await repo.listPeople(pool) }));
}

/** The pool for a write, or the reason there is none. Writes report failure instead of pretending. */
export function writablePool(): { pool: NonNullable<ReturnType<typeof contentPool>> } | { error: 'no-database' | 'unreachable' } {
  const pool = contentPool();
  return pool ? { pool } : { error: 'no-database' };
}

// ---------------------------------------------------------------- public reads

export type PublicWorks = { works: PublicWork[]; source: 'database' | 'static' };

/**
 * Published work for the public pages. The database wins whenever it answers
 * with at least one published entry; otherwise the static content is the page.
 */
export async function publicWorks(locale: 'ar' | 'en', options: { db?: Queryable | null } = {}): Promise<PublicWorks> {
  const pool = options.db === undefined ? contentPool() : options.db;
  if (pool) {
    try {
      const records = await repo.listPublishedWorks(pool);
      if (records.length > 0) return { works: records.map((record) => toPublicWork(record, locale)), source: 'database' };
    } catch {
      // A database that cannot answer is not a reason to show the customer nothing.
    }
  }
  return { works: staticWorks(locale), source: 'static' };
}

export async function publicWork(locale: 'ar' | 'en', slug: string, options: { db?: Queryable | null } = {}): Promise<PublicWork | null> {
  const pool = options.db === undefined ? contentPool() : options.db;
  if (pool) {
    try {
      const record = await repo.findWorkBySlug(pool, slug, { publishedOnly: true });
      if (record) return toPublicWork(record, locale);
      const total = await repo.countWorks(pool);
      if (total > 0) return null;
    } catch {
      // fall through to the static content
    }
  }
  return staticWork(locale, slug);
}

/** Published people, in the owner's order. An empty list means the section is not drawn at all. */
export async function publicPeople(locale: 'ar' | 'en', options: { db?: Queryable | null } = {}): Promise<PublicPerson[]> {
  const pool = options.db === undefined ? contentPool() : options.db;
  if (!pool) return [];
  try {
    const records = await repo.listPublishedPeople(pool);
    return records.map((record) => toPublicPerson(record, locale)).filter((person): person is PublicPerson => person !== null);
  } catch {
    return [];
  }
}
