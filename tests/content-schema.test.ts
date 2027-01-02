import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SCHEMA_STATEMENTS, applySchema, CONTENT_SCHEMA_LOCK } from '../lib/cms/schema.ts';

const file = readFileSync(new URL('../lib/world/migrations/0005_site_content.sql', import.meta.url), 'utf8');

/** Split on semicolons, drop comments and blank lines: the migration and the code must say the same thing. */
function statements(sql: string): string[] {
  return sql
    .replace(/--[^\n]*/g, '')
    .split(';')
    .map((statement) => statement.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

test('the migration file and the self-healing statements are the same schema', () => {
  const fromFile = statements(file);
  const fromCode = SCHEMA_STATEMENTS.map((statement) => statement.replace(/\s+/g, ' ').trim());
  assert.deepEqual(fromFile, fromCode);
});

test('the schema declares the two content tables and their keys', () => {
  for (const table of ['site_works', 'site_people']) {
    assert.match(file, new RegExp(`create table if not exists ${table}`), table);
  }
  for (const column of ['slug text not null unique', 'kind text not null', 'published boolean not null', 'sort_order integer not null', 'image_url text', 'live_url text']) {
    assert.match(file, new RegExp(column.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), column);
  }
  for (const column of ['name_ar', 'name_en', 'title_ar', 'title_en', 'description_ar', 'description_en']) {
    assert.match(file, new RegExp(`\\b${column}\\b`), column);
  }
  assert.match(file, /employee_slug text primary key/);
  assert.match(file, /kind in \('delivered', 'concept'\)/);
  assert.match(file, /create index if not exists site_works_published_idx/);
});

test('every statement is idempotent, so the migration and the first admin request cannot collide', () => {
  for (const statement of SCHEMA_STATEMENTS) {
    assert.match(statement, /^create (table|index) if not exists/, statement.slice(0, 60));
  }
});

test('applying the schema takes one transaction and one advisory lock', async () => {
  const seen: string[] = [];
  const client = {
    query: async (sql: string) => {
      seen.push(sql.replace(/\s+/g, ' ').trim());
      return { rows: [] };
    },
    release: () => seen.push('release'),
  };
  await applySchema({ query: client.query, connect: async () => client });
  assert.equal(seen[0], 'begin');
  assert.match(seen[1], /pg_advisory_xact_lock/);
  assert.ok(seen.includes('commit'));
  assert.equal(seen.at(-1), 'release');
  for (const statement of SCHEMA_STATEMENTS) {
    assert.ok(seen.some((line) => line === statement.replace(/\s+/g, ' ').trim()), statement.slice(0, 40));
  }
  assert.equal(typeof CONTENT_SCHEMA_LOCK, 'number');
});

test('a failure rolls back instead of leaving half a schema', async () => {
  const seen: string[] = [];
  const client = {
    query: async (sql: string) => {
      const line = sql.replace(/\s+/g, ' ').trim();
      seen.push(line);
      if (line.startsWith('create table if not exists site_people')) throw new Error('permission denied');
      return { rows: [] };
    },
    release: () => seen.push('release'),
  };
  await assert.rejects(() => applySchema({ query: client.query, connect: async () => client }), /permission denied/);
  assert.ok(seen.includes('rollback'));
  assert.ok(!seen.includes('commit'));
});
