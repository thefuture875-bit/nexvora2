import type { PoolClient } from 'pg';
import { hashPassword } from './crypto.ts';

/**
 * Everything a brand new salon needs to be usable the minute it is created:
 * a branch, the four logins, a real service list with Egyptian prices, a
 * product shelf, and barbers with the services they actually do. Nothing here
 * is shared between salons: every row is written with the new salon's id.
 */

export type CatalogService = { ar: string; en: string; category: string; price: number; duration: number };
export type CatalogProduct = { ar: string; en: string; price: number; cost: number; qty: number; low: number };
export type CatalogStaff = { name: string; phone: string; days: number[]; start: string; end: string; color: string; services: 'hair' | 'all' | 'colour' };

export const SERVICE_CATALOG: CatalogService[] = [
  { ar: 'حلاقة شعر', en: 'Haircut', category: 'حلاقة', price: 120, duration: 30 },
  { ar: 'حلاقة شعر ولحية', en: 'Haircut & beard', category: 'حلاقة', price: 170, duration: 45 },
  { ar: 'حلاقة لحية', en: 'Beard trim', category: 'حلاقة', price: 70, duration: 20 },
  { ar: 'تحديد وتنظيف', en: 'Line-up', category: 'حلاقة', price: 60, duration: 15 },
  { ar: 'حلاقة أطفال', en: 'Kids haircut', category: 'حلاقة', price: 90, duration: 25 },
  { ar: 'حلاقة بالموس', en: 'Razor shave', category: 'حلاقة', price: 100, duration: 20 },
  { ar: 'صبغة شعر', en: 'Hair colour', category: 'صبغة', price: 400, duration: 60 },
  { ar: 'هاي لايت', en: 'Highlights', category: 'صبغة', price: 550, duration: 75 },
  { ar: 'كيراتين', en: 'Keratin', category: 'علاج', price: 1200, duration: 120 },
  { ar: 'بروتين', en: 'Protein treatment', category: 'علاج', price: 900, duration: 90 },
  { ar: 'تنظيف بشرة', en: 'Facial', category: 'عناية', price: 300, duration: 45 },
  { ar: 'ماسك طين', en: 'Clay mask', category: 'عناية', price: 150, duration: 20 },
  { ar: 'إزالة شعر بالشمع', en: 'Waxing', category: 'عناية', price: 120, duration: 20 },
  { ar: 'تشقير', en: 'Bleach', category: 'عناية', price: 80, duration: 15 },
  { ar: 'مساج رأس', en: 'Head massage', category: 'عناية', price: 140, duration: 25 },
  { ar: 'حمام بخار', en: 'Steam bath', category: 'عناية', price: 180, duration: 30 },
  { ar: 'تنظيف أذن', en: 'Ear cleaning', category: 'عناية', price: 50, duration: 10 },
];

export const PRODUCT_CATALOG: CatalogProduct[] = [
  { ar: 'جل شعر', en: 'Hair gel', price: 70, cost: 45, qty: 24, low: 6 },
  { ar: 'شامبو', en: 'Shampoo', price: 130, cost: 90, qty: 12, low: 5 },
  { ar: 'زيت شعر', en: 'Hair oil', price: 110, cost: 70, qty: 4, low: 6 },
  { ar: 'ماسك شعر', en: 'Hair mask', price: 160, cost: 110, qty: 5, low: 4 },
  { ar: 'واكس شعر', en: 'Hair wax', price: 90, cost: 60, qty: 18, low: 5 },
  { ar: 'كريم حلاقة', en: 'Shaving cream', price: 60, cost: 38, qty: 30, low: 8 },
  { ar: 'عطر رجالي', en: 'Cologne', price: 280, cost: 200, qty: 6, low: 3 },
  { ar: 'أمشاط', en: 'Combs', price: 35, cost: 18, qty: 40, low: 10 },
];

export const STAFF_CATALOG: CatalogStaff[] = [
  { name: 'أحمد يوسف', phone: '01001234567', days: [0, 1, 2, 3, 4], start: '10:00', end: '22:00', color: '#0f766e', services: 'all' },
  { name: 'محمود سيد', phone: '01102345678', days: [0, 1, 2, 3, 4, 6], start: '11:00', end: '23:00', color: '#b45309', services: 'hair' },
  { name: 'كريم عبد الله', phone: '01203456789', days: [1, 2, 3, 4, 5], start: '12:00', end: '23:00', color: '#1d4ed8', services: 'colour' },
  { name: 'مصطفى حسن', phone: '01004567890', days: [0, 2, 3, 4, 5, 6], start: '10:00', end: '21:00', color: '#7e22ce', services: 'hair' },
  { name: 'يوسف إبراهيم', phone: '01505678901', days: [0, 1, 3, 4, 5, 6], start: '13:00', end: '23:00', color: '#be123c', services: 'all' },
];

export type ProvisionInput = {
  slug: string;
  name: string;
  address: string;
  phone: string;
  ownerUsername: string;
  ownerPassword: string;
  ownerName?: string;
  subscriptionState?: 'trial' | 'active' | 'grace' | 'suspended';
};

export type Provisioned = { salonId: string; branchId: string; staffIds: string[]; serviceIds: string[] };

function servicesFor(kind: CatalogStaff['services']): number[] {
  return SERVICE_CATALOG.map((service, index) => ({ service, index }))
    .filter(({ service }) => {
      if (kind === 'all') return true;
      if (kind === 'hair') return service.category === 'حلاقة';
      return service.category === 'حلاقة' || service.category === 'صبغة' || service.category === 'علاج';
    })
    .map(({ index }) => index);
}

/**
 * Writes a complete, usable salon. Runs on the platform connection and sets
 * salon.current to the salon it just created, so every following insert passes
 * the tenant policy for that salon and for no other.
 */
export async function provisionSalon(client: PoolClient, input: ProvisionInput): Promise<Provisioned> {
  const salon = await client.query<{ id: string }>(
    `insert into salon.salons (slug, name, address, phone, subscription_state, subscription_price, subscription_renews_on)
     values ($1, $2, $3, $4, $5, 1500, current_date + 30) returning id`,
    [input.slug, input.name, input.address, input.phone, input.subscriptionState ?? 'trial'],
  );
  const salonId = salon.rows[0].id;
  await client.query('select set_config($1, $2, true)', ['salon.current', salonId]);

  const branch = await client.query<{ id: string }>(
    `insert into salon.branches (salon_id, code, name, address, phone, open_time, close_time, is_default)
     values ($1, 'BR-01', $2, $3, $4, '10:00', '23:00', true) returning id`,
    [salonId, input.name, input.address, input.phone],
  );
  const branchId = branch.rows[0].id;

  const serviceIds: string[] = [];
  for (const [index, service] of SERVICE_CATALOG.entries()) {
    const row = await client.query<{ id: string }>(
      `insert into salon.services (salon_id, name_ar, name_en, category, price, duration_min, sort_order)
       values ($1, $2, $3, $4, $5, $6, $7) returning id`,
      [salonId, service.ar, service.en, service.category, service.price, service.duration, index],
    );
    serviceIds.push(row.rows[0].id);
  }

  for (const product of PRODUCT_CATALOG) {
    await client.query(
      `insert into salon.products (salon_id, name_ar, name_en, price, cost, qty, low_threshold)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [salonId, product.ar, product.en, product.price, product.cost, product.qty, product.low],
    );
  }

  const staffIds: string[] = [];
  for (const person of STAFF_CATALOG) {
    const row = await client.query<{ id: string }>(
      `insert into salon.staff (salon_id, name, phone, weekly_days, start_time, end_time, color)
       values ($1, $2, $3, $4, $5, $6, $7) returning id`,
      [salonId, person.name, person.phone, person.days, person.start, person.end, person.color],
    );
    const staffId = row.rows[0].id;
    staffIds.push(staffId);
    for (const index of servicesFor(person.services)) {
      await client.query('insert into salon.staff_services (salon_id, staff_id, service_id) values ($1, $2, $3)', [salonId, staffId, serviceIds[index]]);
    }
  }

  const accounts: Array<[string, string, string, 'owner' | 'manager' | 'reception' | 'barber', string | null]> = [
    [input.ownerUsername, input.ownerPassword, input.ownerName ?? 'صاحب الصالون', 'owner', null],
    [`${input.slug}-manager`, 'Manager@2026', 'مدير الفرع', 'manager', null],
    [`${input.slug}-reception`, 'Reception@2026', 'موظف الاستقبال', 'reception', null],
    [`${input.slug}-barber`, 'Barber@2026', 'محمود سيد', 'barber', staffIds[1] ?? staffIds[0]],
  ];
  for (const [username, password, displayName, role, staffId] of accounts) {
    await client.query(
      `insert into salon.users (salon_id, username, password_hash, display_name, role, staff_id)
       values ($1, $2, $3, $4, $5, $6)`,
      [salonId, username, hashPassword(password), displayName, role, staffId],
    );
  }

  return { salonId, branchId, staffIds, serviceIds };
}
