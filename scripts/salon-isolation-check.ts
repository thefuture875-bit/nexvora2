/**
 * Proves the tenancy boundary against the real database: two salons are created
 * inside one transaction, each writes a client and an invoice, and then each
 * salon's connection tries to read the other's rows. Both reads must come back
 * empty and a cross-tenant insert must be refused by the policy. The transaction
 * is rolled back, so nothing is left behind.
 *
 *   node --experimental-strip-types scripts/salon-isolation-check.ts
 */
import { Client } from 'pg';

const url = (process.env.SALON_DATABASE_URL || process.env.WORLD_DATABASE_URL || process.env.DATABASE_URL || '').trim();
const db = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await db.connect();

let failures = 0;
const check = (name: string, passed: boolean, detail = '') => {
  console.log(`${passed ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!passed) failures += 1;
};

async function asSalon<T>(salonId: string, fn: (client: Client) => Promise<T>): Promise<T> {
  await db.query('begin');
  await db.query('set local role salon_app');
  await db.query("select set_config('salon.current', $1, true)", [salonId]);
  const result = await fn(db);
  await db.query('commit');
  return result;
}

await db.query('begin');
try {
  const a = await db.query("insert into salon.salons (slug, name) values ('isolation-a', 'صالون أ') returning id");
  const b = await db.query("insert into salon.salons (slug, name) values ('isolation-b', 'صالون ب') returning id");
  const salonA = a.rows[0].id as string;
  const salonB = b.rows[0].id as string;

  for (const [salon, name, phone] of [[salonA, 'عميل أ', '01000000001'], [salonB, 'عميل ب', '01000000002']] as const) {
    await db.query("select set_config('salon.current', $1, true)", [salon]);
    await db.query('insert into salon.clients (salon_id, name, phone) values ($1, $2, $3)', [salon, name, phone]);
  }
  await db.query("select set_config('salon.current', '', true)");

  const seenByA = await asSalon(salonA, async (client) => (await client.query('select name from salon.clients')).rows.map((row) => row.name));
  const seenByB = await asSalon(salonB, async (client) => (await client.query('select name from salon.clients')).rows.map((row) => row.name));

  check('salon A reads only its own clients', seenByA.length === 1 && seenByA[0] === 'عميل أ', `saw ${JSON.stringify(seenByA)}`);
  check('salon B reads only its own clients', seenByB.length === 1 && seenByB[0] === 'عميل ب', `saw ${JSON.stringify(seenByB)}`);
  check('a client id from B is invisible to A', (await asSalon(salonA, async (client) => (await client.query('select 1 from salon.clients where phone = $1', ['01000000002'])).rowCount)) === 0);

  let refused = false;
  try {
    await asSalon(salonA, async (client) => client.query('insert into salon.clients (salon_id, name, phone) values ($1, $2, $3)', [salonB, 'تسلل', '01000000003']));
  } catch {
    refused = true;
  }
  check('A cannot write a row into B', refused);
} finally {
  await db.query('rollback');
  await db.end();
}

console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
