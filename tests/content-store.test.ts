import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ensureStore, publicPeople, publicWork, publicWorks } from '../lib/cms/store.ts';
import { SCHEMA_STATEMENTS } from '../lib/cms/schema.ts';
import { getContent } from '../lib/content.ts';

/** A pool that answers the one question ensureStore asks and records every write. */
function fakePool(present: boolean) {
  const writes: string[] = [];
  const client = {
    query: async (sql: string) => {
      writes.push(sql.replace(/\s+/g, ' ').trim());
      return { rows: [] };
    },
    release: () => undefined,
  };
  const pool = {
    query: async (sql: string) => {
      if (/to_regclass/.test(sql)) return { rows: [{ present }] };
      writes.push(sql.replace(/\s+/g, ' ').trim());
      return { rows: [] };
    },
    connect: async () => client,
  };
  return { pool, writes };
}

test('the first use creates the tables and writes the starting entries', async () => {
  const { pool, writes } = fakePool(false);
  const result = await ensureStore(pool);
  assert.equal(result.created, true);
  assert.ok(writes.some((sql) => sql === SCHEMA_STATEMENTS[0].replace(/\s+/g, ' ').trim()));
  const inserts = writes.filter((sql) => sql.startsWith('insert into site_works'));
  assert.equal(inserts.length, 4, 'the salon and the three existing concepts');
  assert.ok(inserts.every((sql) => /on conflict \(slug\) do nothing/.test(sql)));
});

test('a store that already exists is not seeded again, so deleting work is final', async () => {
  const { pool, writes } = fakePool(true);
  const result = await ensureStore(pool);
  assert.equal(result.created, false);
  assert.equal(writes.filter((sql) => sql.startsWith('insert into site_works')).length, 0);
});

test('with no database, the public portfolio is the static content it always had', async () => {
  const { works, source } = await publicWorks('ar', { db: null });
  assert.equal(source, 'static');
  assert.deepEqual(works.map((work) => work.slug), getContent('ar').projects.map((project) => project.slug));
  assert.equal(works[0].kind, 'concept');
});

test('a database that throws is a fallback, not an error page', async () => {
  const broken = { query: async () => { throw new Error('ECONNREFUSED'); } };
  const { works, source } = await publicWorks('en', { db: broken });
  assert.equal(source, 'static');
  assert.equal(works.length, 3);
});

test('an empty table falls back to the static content', async () => {
  const empty = { query: async () => ({ rows: [] }) };
  const { works, source } = await publicWorks('en', { db: empty });
  assert.equal(source, 'static');
  assert.equal(works.length, 3);
});

test('published rows win, in the order the owner set', async () => {
  const db = {
    query: async () => ({
      rows: [
        { id: '1', slug: 'salon', kind: 'delivered', published: true, sort_order: 10, name_ar: 'صالون', name_en: 'Salon', title_ar: 'ع', title_en: 'T', category_ar: 'ب', category_en: 'S', challenge_ar: 'ت', challenge_en: 'C', solution_ar: 'ح', solution_en: 'S', tools_ar: 'أ', tools_en: 'T', description_ar: 'و', description_en: 'D', live_url: 'https://example.com', image_url: '/work/a.png', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
        { id: '2', slug: 'orbita', kind: 'concept', published: true, sort_order: 20, name_ar: 'أوربیتا', name_en: 'ORBITA', title_ar: 'ع', title_en: 'T', category_ar: 'ب', category_en: 'S', challenge_ar: 'ت', challenge_en: 'C', solution_ar: 'ح', solution_en: 'S', tools_ar: 'أ', tools_en: 'T', description_ar: 'و', description_en: 'D', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
      ],
    }),
  };
  const { works, source } = await publicWorks('en', { db });
  assert.equal(source, 'database');
  assert.deepEqual(works.map((work) => work.slug), ['salon', 'orbita']);
  assert.equal(works[0].name, 'Salon');
  assert.equal(works[0].image, '/work/a.png');
});

test('one work: from the database when it has work, from the static content when it does not', async () => {
  const row = { id: '1', slug: 'salon', kind: 'delivered', published: true, sort_order: 10, name_ar: 'صالون', name_en: 'Salon', title_ar: 'ع', title_en: 'T', category_ar: 'ب', category_en: 'S', challenge_ar: 'ت', challenge_en: 'C', solution_ar: 'ح', solution_en: 'S', tools_ar: 'أ', tools_en: 'T', description_ar: 'و', description_en: 'D', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' };
  const withRow = { query: async (sql: string) => (/count\(\*\)/.test(sql) ? { rows: [{ total: 1 }] } : { rows: [row] }) };
  assert.equal((await publicWork('en', 'salon', { db: withRow }))?.name, 'Salon');

  const empty = { query: async (sql: string) => (/count\(\*\)/.test(sql) ? { rows: [{ total: 0 }] } : { rows: [] }) };
  assert.equal((await publicWork('en', 'orbita', { db: empty }))?.name, 'ORBITA');

  const missing = { query: async (sql: string) => (/count\(\*\)/.test(sql) ? { rows: [{ total: 5 }] } : { rows: [] }) };
  assert.equal(await publicWork('en', 'orbita', { db: missing }), null);
});

test('the team is empty unless the owner published someone', async () => {
  assert.deepEqual(await publicPeople('ar', { db: null }), []);
  const db = {
    query: async () => ({
      rows: [
        { slug: 'cto', name: 'Karim', name_ar: 'كريم', role: 'CTO', role_ar: 'المدير التقني', department: 'Technology', language: 'en', status: 'active', published: true, blurb_ar: 'يقود التقنية', blurb_en: 'Leads technology', sort_order: 0 },
        { slug: 'cfo', name: 'Nadia', name_ar: 'نادية', role: 'CFO', role_ar: '', department: 'Finance', language: 'ar', status: 'active', published: false, blurb_ar: '', blurb_en: '', sort_order: 0 },
      ],
    }),
  };
  const people = await publicPeople('ar', { db });
  assert.deepEqual(people.map((person) => person.slug), ['cto']);
  assert.equal(people[0].role, 'المدير التقني');
});
