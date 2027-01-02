/**
 * The content store's schema, in one place, and the self-healing that applies it.
 *
 * Migrations in this repository are run by hand (`scripts/world-migrate.ts`),
 * which is fine for the world tables but not for a feature the owner is supposed
 * to use the day it deploys: if he has to remember a command before the admin
 * works, the admin is broken. So the same statements are shipped twice:
 *
 *   - `lib/world/migrations/0005_site_content.sql` for the hand-run path and for
 *     anyone reading the schema history;
 *   - `SCHEMA_STATEMENTS` below, which the admin applies itself on first use.
 *
 * Every statement is idempotent (`if not exists`), so running both is a no-op,
 * and two serverless instances starting at once queue on an advisory lock
 * instead of racing. A test asserts the file and this list say the same thing.
 */

export const CONTENT_SCHEMA_LOCK = 2027010201;

export const SCHEMA_STATEMENTS: readonly string[] = [
  `create table if not exists site_works (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (length(btrim(slug)) > 0),
  kind text not null default 'concept' check (kind in ('delivered', 'concept')),
  published boolean not null default false,
  sort_order integer not null default 0 check (sort_order >= 0),
  image_url text,
  live_url text,
  name_ar text not null,
  name_en text not null,
  category_ar text not null default '',
  category_en text not null default '',
  title_ar text not null,
  title_en text not null,
  challenge_ar text not null default '',
  challenge_en text not null default '',
  solution_ar text not null default '',
  solution_en text not null default '',
  tools_ar text not null default '',
  tools_en text not null default '',
  description_ar text not null,
  description_en text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
)`,
  `create index if not exists site_works_published_idx on site_works (published, sort_order)`,
  `create table if not exists site_people (
  employee_slug text primary key check (length(btrim(employee_slug)) > 0),
  published boolean not null default false,
  role_ar text not null default '',
  blurb_ar text not null default '',
  blurb_en text not null default '',
  sort_order integer not null default 0 check (sort_order >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
)`,
  `create index if not exists site_people_published_idx on site_people (published, sort_order)`,
];

export type SchemaQueryable = {
  query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
};

export type SchemaPool = SchemaQueryable & { connect(): Promise<SchemaQueryable & { release(): void }> };

/** True when the value is a pool (has `connect`) rather than a single client. */
function isPool(db: SchemaQueryable | SchemaPool): db is SchemaPool {
  return typeof (db as SchemaPool).connect === 'function';
}

/**
 * Apply the schema, once per process. One transaction, one advisory lock, every
 * statement idempotent: a second instance that arrives mid-way waits, then finds
 * nothing to do.
 */
export async function applySchema(db: SchemaQueryable | SchemaPool): Promise<void> {
  const ownsClient = isPool(db);
  const client = ownsClient ? await db.connect() : db;
  try {
    await client.query('begin');
    try {
      await client.query('select pg_advisory_xact_lock($1)', [CONTENT_SCHEMA_LOCK]);
      for (const statement of SCHEMA_STATEMENTS) await client.query(statement);
      await client.query('commit');
    } catch (error) {
      await client.query('rollback').catch(() => undefined);
      throw error;
    }
  } finally {
    if (ownsClient) (client as SchemaQueryable & { release(): void }).release();
  }
}
