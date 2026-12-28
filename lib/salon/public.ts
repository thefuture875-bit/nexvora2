import { randomBytes } from 'node:crypto';
import type { QueryResultRow } from 'pg';
import { getPool, many, one, withPlatform, withSalon } from './db.ts';
import { allocate, freeSlots, requiredKinds } from './availability.ts';

/**
 * The customer app. Every entry point starts from a salon slug or a booking
 * token, resolves it through a definer function that returns only public facts,
 * and then works inside that salon's tenant scope. Nothing here trusts a salon
 * id from the browser.
 */

export type PublicSalon = {
  id: string; slug: string; name: string; phone: string; address: string;
  tagline: string; hero_image: string; about: string; open_time: string; close_time: string; tax_enabled: boolean;
};

export type PublicService = { id: string; name_ar: string; name_en: string; category: string; price: string; duration_min: number; kind: string };
export type PublicPackage = { id: string; name_ar: string; name_en: string; price: string; services: string };

async function callDefiner<T extends QueryResultRow>(sql: string, values: unknown[]): Promise<T[]> {
  const client = await getPool().connect();
  try {
    await client.query('begin');
    await client.query('set local role salon_app');
    const { rows } = await client.query<T>(sql, values);
    await client.query('commit');
    return rows;
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function resolveSalon(slug: string): Promise<PublicSalon | null> {
  const rows = await callDefiner<PublicSalon>('select * from salon.public_salon($1)', [slug]);
  return rows[0] ?? null;
}

export async function salonServices(salonId: string): Promise<PublicService[]> {
  return withSalon(salonId, (client) =>
    many<PublicService>(
      client,
      `select s.id, s.name_ar, s.name_en, s.category, s.price, s.duration_min,
              coalesce((select string_agg(sr.kind, '+' order by sr.kind) from salon.service_resources sr where sr.service_id = s.id), '') as kind
         from salon.services s where s.active order by s.sort_order, s.name_ar`,
      [],
    ),
  );
}

export async function salonPackages(salonId: string): Promise<PublicPackage[]> {
  return withSalon(salonId, (client) =>
    many<PublicPackage>(
      client,
      `select p.id, p.name_ar, p.name_en, p.price,
              coalesce((select string_agg(s.name_ar, ' + ') from salon.package_items pi join salon.services s on s.id = pi.service_id where pi.package_id = p.id), '') as services
         from salon.packages p where p.active order by p.sort_order`,
      [],
    ),
  );
}

export async function serviceById(salonId: string, serviceId: string): Promise<PublicService | null> {
  return withSalon(salonId, (client) =>
    one<PublicService>(
      client,
      `select s.id, s.name_ar, s.name_en, s.category, s.price, s.duration_min,
              coalesce((select string_agg(sr.kind, '+' order by sr.kind) from salon.service_resources sr where sr.service_id = s.id), '') as kind
         from salon.services s where s.id = $1 and s.active`,
      [serviceId],
    ),
  );
}

export async function slotsFor(salon: PublicSalon, serviceId: string, day: string) {
  return withSalon(salon.id, (client) => freeSlots(client, { serviceId, day, openTime: salon.open_time, closeTime: salon.close_time }));
}

export type BookingResult = { ok: true; token: string } | { ok: false; error: 'slotTaken' | 'phoneInvalid' | 'required' | 'failed' };

export async function createPublicBooking(input: {
  slug: string;
  serviceId: string;
  start: string;
  name: string;
  phone: string;
}): Promise<BookingResult> {
  const salon = await resolveSalon(input.slug);
  if (!salon) return { ok: false, error: 'failed' };
  const name = input.name.trim();
  const phone = input.phone.trim();
  if (!name) return { ok: false, error: 'required' };
  if (!/^01\d{9}$/.test(phone)) return { ok: false, error: 'phoneInvalid' };

  return withSalon(salon.id, async (client) => {
    const service = await one<{ price: string; duration_min: number }>(client, 'select price, duration_min from salon.services where id = $1 and active', [input.serviceId]);
    if (!service) return { ok: false, error: 'failed' } as BookingResult;
    const branch = await one<{ id: string }>(client, 'select id from salon.branches where salon_id = $1 order by is_default desc limit 1', [salon.id]);
    if (!branch) return { ok: false, error: 'failed' } as BookingResult;

    const start = new Date(input.start);
    if (Number.isNaN(start.getTime()) || start.getTime() < Date.now()) return { ok: false, error: 'slotTaken' } as BookingResult;
    const end = new Date(start.getTime() + service.duration_min * 60000);
    const kinds = await requiredKinds(client, input.serviceId);
    if (!kinds.length) return { ok: false, error: 'failed' } as BookingResult;

    const chosen = await allocate(client, kinds, start, end);
    if (!chosen) return { ok: false, error: 'slotTaken' } as BookingResult;

    const existing = await one<{ id: string; name: string }>(client, 'select id, name from salon.clients where phone = $1', [phone]);
    const clientId = existing?.id ?? (await one<{ id: string }>(client, 'insert into salon.clients (salon_id, name, phone) values ($1,$2,$3) returning id', [salon.id, name, phone]))?.id;
    if (!clientId) return { ok: false, error: 'failed' } as BookingResult;

    const token = randomBytes(12).toString('base64url');
    const therapist = chosen.length && kinds.includes('therapist')
      ? await one<{ staff_id: string | null }>(client, 'select staff_id from salon.resources where id = $1', [chosen[kinds.indexOf('therapist')]])
      : null;

    const booking = await one<{ id: string }>(
      client,
      `insert into salon.bookings (salon_id, branch_id, client_id, staff_id, service_id, starts_at, ends_at, status, price, source, public_token)
       values ($1,$2,$3,$4,$5,$6,$7,'confirmed',$8,'phone',$9) returning id`,
      [salon.id, branch.id, clientId, therapist?.staff_id ?? null, input.serviceId, start.toISOString(), end.toISOString(), Number(service.price), token],
    );
    if (!booking) return { ok: false, error: 'failed' } as BookingResult;
    for (const resourceId of chosen) {
      await client.query('insert into salon.booking_resources (salon_id, booking_id, resource_id) values ($1,$2,$3) on conflict do nothing', [salon.id, booking.id, resourceId]);
    }
    return { ok: true, token } as BookingResult;
  });
}

export type PublicBooking = {
  id: string; salon_id: string; starts_at: string; ends_at: string; status: string;
  client_name: string; service_ar: string; service_en: string; price: string;
};

export async function bookingByToken(token: string): Promise<PublicBooking | null> {
  const rows = await callDefiner<PublicBooking>('select * from salon.public_booking($1)', [token]);
  return rows[0] ?? null;
}

export async function cancelByToken(token: string): Promise<{ ok: boolean; error?: string }> {
  const booking = await bookingByToken(token);
  if (!booking) return { ok: false, error: 'notFound' };
  if (booking.status !== 'confirmed') return { ok: false, error: 'notCancelable' };
  if (new Date(booking.starts_at).getTime() < Date.now()) return { ok: false, error: 'tooLate' };
  await withSalon(booking.salon_id, (client) =>
    client.query(
      "update salon.bookings set status = 'canceled', cancel_reason = 'إلغاء العميل من التطبيق', updated_at = now() where id = $1",
      [booking.id],
    ),
  );
  return { ok: true };
}

/** Public pages list a salon's people so the customer can pick one, or let the desk choose. */
export async function salonTherapists(salonId: string): Promise<Array<{ id: string; name: string }>> {
  return withSalon(salonId, (client) =>
    many<{ id: string; name: string }>(client, "select id, name from salon.staff where active order by created_at", []),
  );
}
