/**
 * Applies the salon migrations and seeds the first tenant with a working day of
 * data, so the system looks alive the first time it is opened. Safe to run
 * twice: migrations are tracked, and seeding is skipped when the tenant exists.
 *
 *   node --experimental-strip-types scripts/salon-setup.ts
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client, type PoolClient } from 'pg';
import { hashPassword } from '../lib/salon/crypto.ts';
import { provisionSalon } from '../lib/salon/provision.ts';
import { withSalon } from '../lib/salon/db.ts';

const url = (process.env.SALON_DATABASE_URL || process.env.WORLD_DATABASE_URL || process.env.DATABASE_URL || '').trim();
if (!url) throw new Error('no database url');

const client = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await client.connect();

// 1. migrations
await client.query(`create schema if not exists salon;
create table if not exists salon.schema_migrations (version text primary key, name text not null, applied_at timestamptz not null default now())`);
const dir = join(import.meta.dirname, '..', 'lib', 'salon', 'migrations');
const applied = new Set((await client.query<{ version: string }>('select version from salon.schema_migrations')).rows.map((row) => row.version));
for (const file of readdirSync(dir).sort()) {
  const match = /^(\d{3,})_([a-z0-9_]+)\.sql$/.exec(file);
  if (!match || applied.has(match[1])) continue;
  process.stdout.write(`applying ${file} ... `);
  await client.query('begin');
  await client.query(readFileSync(join(dir, file), 'utf8'));
  await client.query('insert into salon.schema_migrations (version, name) values ($1, $2)', [match[1], match[2]]);
  await client.query('commit');
  console.log('done');
}

// 2. the platform account (NEXVORA) that sells the product
const platform = await client.query("select id from salon.users where username = 'admin'");
if (!platform.rowCount) {
  await client.query(
    `insert into salon.users (salon_id, username, password_hash, display_name, role) values (null, 'admin', $1, 'NEXVORA', 'platform')`,
    [hashPassword('Nexvora@2026')],
  );
  console.log('platform account created: admin / Nexvora@2026');
}

// 3. the first tenant
const existing = await client.query<{ id: string }>("select id from salon.salons where slug = 'ahmed-youssef'");
let salonId = existing.rows[0]?.id;
let branchId: string;
if (!salonId) {
  const provisioned = await provisionSalon(client as unknown as PoolClient, {
    slug: 'ahmed-youssef',
    name: 'صالون أحمد يوسف',
    address: '٢٧ شارع مصطفى النحاس، مدينة نصر، القاهرة',
    phone: '0222674510',
    ownerUsername: 'ahmed',
    ownerPassword: 'Ahmed@2026',
    ownerName: 'أحمد يوسف',
    subscriptionState: 'active',
  });
  salonId = provisioned.salonId;
  branchId = provisioned.branchId;
  console.log(`salon created: صالون أحمد يوسف (${salonId})`);
} else {
  branchId = (await client.query<{ id: string }>('select id from salon.branches where salon_id = $1 order by is_default desc limit 1', [salonId])).rows[0].id;
  console.log('salon already exists, seeding demo data only');
}

// 4. demo day
const seeded = await client.query('select count(*)::int as n from salon.clients where salon_id = $1', [salonId]);
await client.end();

if ((seeded.rows[0]?.n ?? 0) > 0) {
  console.log('clients already present, nothing to seed');
} else {
  await seedDemo(salonId, branchId);
}

async function seedDemo(salon: string, branch: string): Promise<void> {
  const services = (await withSalon(salon, (c) => c.query<{ id: string; name_ar: string; name_en: string; price: string; duration_min: number; category: string }>(
    'select id, name_ar, name_en, price, duration_min, category from salon.services order by sort_order',
  ))).rows;
  const products = (await withSalon(salon, (c) => c.query<{ id: string; name_ar: string; name_en: string; price: string }>(
    'select id, name_ar, name_en, price from salon.products order by name_ar',
  ))).rows;
  const staff = (await withSalon(salon, (c) => c.query<{ id: string; name: string }>('select id, name from salon.staff order by created_at'))).rows;
  const staffServices = (await withSalon(salon, (c) => c.query<{ staff_id: string; service_id: string }>(
    'select staff_id, service_id from salon.staff_services',
  ))).rows;
  const reception = (await withSalon(salon, (c) => c.query<{ id: string }>("select id from salon.users where role = 'reception' limit 1"))).rows[0];
  const owner = (await withSalon(salon, (c) => c.query<{ id: string }>("select id from salon.users where role = 'owner' limit 1"))).rows[0];

  const NAMES = [
    'محمد عبد الرحمن', 'أحمد سمير', 'خالد فتحي', 'عمرو مصطفى', 'طارق حسن', 'شريف عادل', 'وليد نبيل',
    'حسام الدين', 'ياسر عبد العال', 'مينا عاطف', 'كريم شعبان', 'إسلام رأفت', 'أيمن صلاح', 'هشام رمضان',
    'سامح جابر', 'زياد مراد', 'عمر الشريف', 'بلال سعد', 'رامي مجدي', 'فادي وليم', 'سيد إبراهيم',
    'عادل نصار', 'مروان حاتم', 'تامر عبد الله', 'نادر ياسين', 'أشرف كمال', 'حازم رشدي', 'علاء الدين',
  ];

  let seed = 20261228;
  const rnd = (): number => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const pick = <T,>(list: T[]): T => list[Math.floor(rnd() * list.length)];
  const between = (lo: number, hi: number): number => lo + Math.floor(rnd() * (hi - lo + 1));

  await withSalon(salon, async (c) => {
    const clients: Array<{ id: string; name: string }> = [];
    for (const [index, name] of NAMES.entries()) {
      const phone = `01${[0, 1, 2, 5][index % 4]}${String(20000000 + index * 137311).slice(0, 8)}`;
      const row = await c.query<{ id: string }>(
        'insert into salon.clients (salon_id, name, phone, notes) values ($1, $2, $3, $4) returning id',
        [salon, name, phone, index % 5 === 0 ? 'يفضل الحلاقة بالموس، بشرة حساسة' : index % 7 === 0 ? 'بيجي دايمًا الخميس بعد العصر' : ''],
      );
      clients.push({ id: row.rows[0].id, name });
    }

    const numberFor = async (): Promise<number> => {
      const row = await c.query<{ value: number }>(
        `insert into salon.counters (salon_id, name, value) values ($1, 'invoice', 1)
         on conflict (salon_id, name) do update set value = salon.counters.value + 1 returning value`,
        [salon],
      );
      return row.rows[0].value;
    };

    const invoice = async (when: Date, cashier: string): Promise<void> => {
      const items: Array<{ kind: 'service' | 'product'; ref: string; ar: string; en: string; price: number; staff: string | null }> = [];
      const serviceCount = between(1, 2);
      const used = new Set<string>();
      for (let i = 0; i < serviceCount; i += 1) {
        const service = pick(services.filter((s) => s.category === 'حلاقة'));
        if (used.has(service.id)) continue;
        used.add(service.id);
        const barber = staffServices.find((link) => link.service_id === service.id);
        items.push({ kind: 'service', ref: service.id, ar: service.name_ar, en: service.name_en, price: Number(service.price), staff: barber?.staff_id ?? staff[0].id });
      }
      if (rnd() > 0.78) {
        const product = pick(products);
        items.push({ kind: 'product', ref: product.id, ar: product.name_ar, en: product.name_en, price: Number(product.price), staff: null });
      }
      const subtotal = items.reduce((sum, item) => sum + item.price, 0);
      const discountPercent = rnd() > 0.86 ? 10 : 0;
      const discountAmount = Math.round((subtotal * discountPercent) / 100);
      const total = subtotal - discountAmount;
      const client = pick(clients);
      const method = rnd() > 0.55 ? 'cash' : 'card';
      const number = await numberFor();
      const created = await c.query<{ id: string }>(
        `insert into salon.invoices (salon_id, branch_id, number, client_id, client_name, staff_id, subtotal,
           discount_type, discount_value, discount_amount, total, payment_method, status, cashier_id, created_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'paid', $13, $14) returning id`,
        [salon, branch, number, client.id, client.name, items[0].staff, subtotal,
          discountPercent ? 'percent' : 'none', discountPercent, discountAmount, total, method, cashier, when.toISOString()],
      );
      for (const item of items) {
        await c.query(
          `insert into salon.invoice_items (salon_id, invoice_id, kind, ref_id, name_ar, name_en, unit_price, qty, line_total, staff_id)
           values ($1, $2, $3, $4, $5, $6, $7, 1, $8, $9)`,
          [salon, created.rows[0].id, item.kind, item.ref, item.ar, item.en, item.price, item.price, item.staff],
        );
      }
      if (rnd() > 0.94) {
        await c.query(
          `insert into salon.refunds (salon_id, invoice_id, amount, method, reason, user_id, created_at)
           values ($1, $2, $3, $4, $5, $6, $7)`,
          [salon, created.rows[0].id, Math.round(total * 0.5), method, 'الخدمة لم تكتمل', owner.id, when.toISOString()],
        );
        await c.query("update salon.invoices set status = 'partially_refunded' where id = $1", [created.rows[0].id]);
      }
    };

    // 30 days of takings, so reports and history are not empty on day one
    const now = new Date();
    for (let back = 30; back >= 1; back -= 1) {
      const day = new Date(now.getTime() - back * 86400000);
      const count = between(7, 13);
      for (let i = 0; i < count; i += 1) {
        const when = new Date(day);
        when.setUTCHours(8 + between(0, 11), between(0, 59), 0, 0);
        await invoice(when, reception.id);
      }
    }
    // today, up to the current hour
    const todayCount = between(4, 7);
    for (let i = 0; i < todayCount; i += 1) {
      const when = new Date(now.getTime() - between(1, 5) * 3600000);
      await invoice(when, reception.id);
    }

    // today's bookings across the barbers
    const slots = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21];
    const statuses = ['done', 'done', 'done', 'checked_in', 'confirmed', 'confirmed', 'confirmed', 'no_show', 'canceled'];
    for (const [staffIndex, person] of staff.entries()) {
      const theirServices = staffServices.filter((link) => link.staff_id === person.id).map((link) => services.find((s) => s.id === link.service_id)!).filter(Boolean);
      if (!theirServices.length) continue;
      for (const hour of slots.filter((_, index) => (index + staffIndex) % 2 === 0)) {
        const service = pick(theirServices);
        const start = new Date(now);
        start.setUTCHours(hour - 2, 0, 0, 0);
        if (start.getTime() < now.getTime() - 3 * 3600000) continue;
        const end = new Date(start.getTime() + service.duration_min * 60000);
        const client = pick(clients);
        const status = start.getTime() < now.getTime() - 30 * 60000 ? (rnd() > 0.9 ? 'no_show' : 'done') : pick(statuses.slice(3));
        await c.query(
          `insert into salon.bookings (salon_id, branch_id, client_id, staff_id, service_id, starts_at, ends_at, status, price, created_by)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [salon, branch, client.id, person.id, service.id, start.toISOString(), end.toISOString(), status, Number(service.price), reception.id],
        );
      }
    }

    // tomorrow, so the day view has something ahead
    for (const [staffIndex, person] of staff.entries()) {
      const theirServices = staffServices.filter((link) => link.staff_id === person.id).map((link) => services.find((s) => s.id === link.service_id)!).filter(Boolean);
      if (!theirServices.length) continue;
      for (const hour of [11, 13, 16, 18].slice(0, 2 + (staffIndex % 3))) {
        const service = pick(theirServices);
        const start = new Date(now.getTime() + 86400000);
        start.setUTCHours(hour - 2, 0, 0, 0);
        const end = new Date(start.getTime() + service.duration_min * 60000);
        const client = pick(clients);
        await c.query(
          `insert into salon.bookings (salon_id, branch_id, client_id, staff_id, service_id, starts_at, ends_at, status, price, created_by)
           values ($1, $2, $3, $4, $5, $6, $7, 'confirmed', $8, $9)`,
          [salon, branch, client.id, person.id, service.id, start.toISOString(), end.toISOString(), Number(service.price), reception.id],
        );
      }
    }

    // the drawer is open for today's shift
    await c.query(
      `insert into salon.shifts (salon_id, branch_id, user_id, opened_at, opening_float, status)
       values ($1, $2, $3, $4, 500, 'open')`,
      [salon, branch, reception.id, new Date(now.getTime() - 6 * 3600000).toISOString()],
    );
  });
  console.log('demo data seeded');
}
