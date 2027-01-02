/**
 * The SQL. Every function takes a queryable (a pool or a client), returns domain
 * records, and does no rendering, so the whole store can be exercised against a
 * fake in a test.
 */

import type { PersonInput, PersonRecord } from './people.ts';
import { toPersonRecord } from './people.ts';
import { nextSortOrder, orderWorks, toWorkRecord, type WorkInput, type WorkRecord } from './works.ts';

export type Queryable = {
  query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
};

const WORK_COLUMNS = `id, slug, kind, published, sort_order, image_url, live_url,
  name_ar, name_en, category_ar, category_en, title_ar, title_en,
  challenge_ar, challenge_en, solution_ar, solution_en, tools_ar, tools_en,
  description_ar, description_en, created_at, updated_at`;

const PERSON_COLUMNS = `e.slug, e.name, e.name_ar, e.role, e.department, e.language, e.status,
  coalesce(p.role_ar, '') as role_ar,
  coalesce(p.blurb_ar, '') as blurb_ar,
  coalesce(p.blurb_en, '') as blurb_en,
  coalesce(p.published, false) as published,
  coalesce(p.sort_order, 0) as sort_order`;

const WORK_VALUES = (input: WorkInput): unknown[] => [
  input.slug,
  input.kind,
  input.published,
  input.sortOrder,
  input.imageUrl,
  input.liveUrl,
  input.name.ar,
  input.name.en,
  input.category.ar,
  input.category.en,
  input.title.ar,
  input.title.en,
  input.challenge.ar,
  input.challenge.en,
  input.solution.ar,
  input.solution.en,
  input.tools.ar,
  input.tools.en,
  input.description.ar,
  input.description.en,
];

export async function listWorks(db: Queryable): Promise<WorkRecord[]> {
  const { rows } = await db.query(`select ${WORK_COLUMNS} from site_works order by sort_order asc, created_at asc`);
  return orderWorks(rows.map(toWorkRecord));
}

export async function listPublishedWorks(db: Queryable): Promise<WorkRecord[]> {
  const { rows } = await db.query(
    `select ${WORK_COLUMNS} from site_works where published = true order by sort_order asc, created_at asc`,
  );
  return orderWorks(rows.map(toWorkRecord));
}

export async function findWorkBySlug(db: Queryable, slug: string, options: { publishedOnly?: boolean } = {}): Promise<WorkRecord | null> {
  const { rows } = await db.query(
    `select ${WORK_COLUMNS} from site_works where slug = $1${options.publishedOnly ? ' and published = true' : ''} limit 1`,
    [slug],
  );
  return rows[0] ? toWorkRecord(rows[0]) : null;
}

export async function findWorkById(db: Queryable, id: string): Promise<WorkRecord | null> {
  const { rows } = await db.query(`select ${WORK_COLUMNS} from site_works where id = $1 limit 1`, [id]);
  return rows[0] ? toWorkRecord(rows[0]) : null;
}

export async function countWorks(db: Queryable): Promise<number> {
  const { rows } = await db.query('select count(*)::int as total from site_works');
  return Number(rows[0]?.total ?? 0);
}

/** Insert one work. `sort_order` is decided by the caller so a new entry lands last. */
export async function insertWork(db: Queryable, input: WorkInput): Promise<WorkRecord> {
  const { rows } = await db.query(
    `insert into site_works (slug, kind, published, sort_order, image_url, live_url,
       name_ar, name_en, category_ar, category_en, title_ar, title_en,
       challenge_ar, challenge_en, solution_ar, solution_en, tools_ar, tools_en,
       description_ar, description_en)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
     returning ${WORK_COLUMNS}`,
    WORK_VALUES(input),
  );
  return toWorkRecord(rows[0]);
}

export async function updateWork(db: Queryable, id: string, input: WorkInput): Promise<WorkRecord | null> {
  const { rows } = await db.query(
    `update site_works set slug = $2, kind = $3, published = $4, sort_order = $5, image_url = $6, live_url = $7,
       name_ar = $8, name_en = $9, category_ar = $10, category_en = $11, title_ar = $12, title_en = $13,
       challenge_ar = $14, challenge_en = $15, solution_ar = $16, solution_en = $17, tools_ar = $18, tools_en = $19,
       description_ar = $20, description_en = $21, updated_at = now()
     where id = $1
     returning ${WORK_COLUMNS}`,
    [id, ...WORK_VALUES(input)],
  );
  return rows[0] ? toWorkRecord(rows[0]) : null;
}

export async function setWorkPublished(db: Queryable, id: string, published: boolean): Promise<WorkRecord | null> {
  const { rows } = await db.query(
    `update site_works set published = $2, updated_at = now() where id = $1 returning ${WORK_COLUMNS}`,
    [id, published],
  );
  return rows[0] ? toWorkRecord(rows[0]) : null;
}

export async function deleteWork(db: Queryable, id: string): Promise<boolean> {
  const { rows } = await db.query('delete from site_works where id = $1 returning id', [id]);
  return rows.length > 0;
}

/**
 * Move an entry one place up or down by swapping its order with its neighbour.
 * Ordering is the owner's, so it is a plain pair of updates rather than a
 * renumbering pass: nothing else moves when one entry does.
 */
export async function moveWork(db: Queryable, id: string, direction: 'up' | 'down'): Promise<boolean> {
  const works = await listWorks(db);
  const index = works.findIndex((work) => work.id === id);
  if (index < 0) return false;
  const target = direction === 'up' ? index - 1 : index + 1;
  if (target < 0 || target >= works.length) return false;
  const current = works[index];
  const neighbour = works[target];
  const low = Math.min(current.sortOrder, neighbour.sortOrder);
  const high = Math.max(current.sortOrder, neighbour.sortOrder);
  // Equal orders happen when two rows were inserted with the same value; nudge one apart first.
  if (low === high) {
    await db.query('update site_works set sort_order = $2 where id = $1', [neighbour.id, high + 1]);
    await db.query('update site_works set sort_order = $2 where id = $1', [current.id, high]);
    return true;
  }
  await db.query('update site_works set sort_order = $2 where id = $1', [current.id, high]);
  await db.query('update site_works set sort_order = $2 where id = $1', [neighbour.id, low]);
  return true;
}

/** A new entry goes last: ten after the current highest order. */
export async function orderForNewWork(db: Queryable): Promise<number> {
  return nextSortOrder(await listWorks(db));
}

/** Every employee, with whatever the site has been told to show. Absent settings read as "not published". */
export async function listPeople(db: Queryable): Promise<PersonRecord[]> {
  const { rows } = await db.query(
    `select ${PERSON_COLUMNS}
     from world_employees e
     left join site_people p on p.employee_slug = e.slug
     where e.status <> 'archived'
     order by coalesce(p.sort_order, 0) asc, e.created_at asc`,
  );
  return rows.map(toPersonRecord);
}

export async function listPublishedPeople(db: Queryable): Promise<PersonRecord[]> {
  const { rows } = await db.query(
    `select ${PERSON_COLUMNS}
     from site_people p
     join world_employees e on e.slug = p.employee_slug
     where p.published = true and e.status = 'active'
     order by p.sort_order asc, e.created_at asc`,
  );
  return rows.map(toPersonRecord);
}

export async function savePerson(db: Queryable, slug: string, input: PersonInput): Promise<void> {
  await db.query(
    `insert into site_people (employee_slug, published, role_ar, blurb_ar, blurb_en)
     values ($1, $2, $3, $4, $5)
     on conflict (employee_slug) do update set
       published = excluded.published,
       role_ar = excluded.role_ar,
       blurb_ar = excluded.blurb_ar,
       blurb_en = excluded.blurb_en,
       updated_at = now()`,
    [slug, input.published, input.roleAr, input.blurbAr, input.blurbEn],
  );
}

/** Seed rows, written only when the table is first created. Conflicts are ignored, so two starts cannot double up. */
export async function insertSeedWorks(db: Queryable, inputs: readonly WorkInput[]): Promise<number> {
  let inserted = 0;
  for (const input of inputs) {
    const { rows } = await db.query(
      `insert into site_works (slug, kind, published, sort_order, image_url, live_url,
         name_ar, name_en, category_ar, category_en, title_ar, title_en,
         challenge_ar, challenge_en, solution_ar, solution_en, tools_ar, tools_en,
         description_ar, description_en)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
       on conflict (slug) do nothing
       returning id`,
      WORK_VALUES(input),
    );
    inserted += rows.length;
  }
  return inserted;
}
