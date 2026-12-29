import { randomBytes, randomUUID } from 'node:crypto';
import type { QueryResultRow } from 'pg';
import { getPool, many, one, withPlatform, withSalon } from './db.ts';
import { allocate, freeSlots, freeSlotsForPackage, packageComponents, packageMinutes, planPackage, requiredKinds } from './availability.ts';
import { confirmationBody, confirmationParams } from './notify.ts';
import { enqueue } from './outbox.ts';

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
export type PublicPackageDetail = PublicPackage & { duration_min: number };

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

export async function packageById(salonId: string, packageId: string): Promise<PublicPackageDetail | null> {
  return withSalon(salonId, async (client) => {
    const pack = await one<PublicPackageDetail>(
      client,
      `select p.id, p.name_ar, p.name_en, p.price,
              coalesce((select string_agg(s.name_ar, ' + ' order by s.sort_order) from salon.package_items pi join salon.services s on s.id = pi.service_id where pi.package_id = p.id), '') as services
         from salon.packages p where p.id = $1 and p.active`,
      [packageId],
    );
    if (!pack) return null;
    const components = await packageComponents(client, pack.id);
    if (!components.length) return null;
    return { ...pack, duration_min: packageMinutes(components) };
  });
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

export async function slotsForPackage(salon: PublicSalon, packageId: string, day: string) {
  return withSalon(salon.id, async (client) => {
    const components = await packageComponents(client, packageId);
    if (!components.length) return [];
    return freeSlotsForPackage(client, { components, day, openTime: salon.open_time, closeTime: salon.close_time });
  });
}

export type BookingResult = { ok: true; token: string } | { ok: false; error: 'slotTaken' | 'phoneInvalid' | 'required' | 'failed' };

/** The specialist a chosen therapist resource belongs to, if the booking holds one. */
async function therapistFor(client: Parameters<typeof allocate>[0], kinds: string[], resources: string[]): Promise<string | null> {
  const index = kinds.indexOf('therapist');
  if (index >= 0) {
    const row = await one<{ staff_id: string | null }>(client, 'select staff_id from salon.resources where id = $1', [resources[index]]);
    if (row?.staff_id) return row.staff_id;
  }
  // A jacuzzi or a sauna holds no specialist, but the booking still belongs to
  // someone on the rota, so the desk's day view can show who is attending.
  const fallback = await one<{ id: string }>(client, 'select id from salon.staff where active order by created_at limit 1', []);
  return fallback?.id ?? null;
}

export async function createPublicBooking(input: {
  slug: string;
  serviceId?: string;
  packageId?: string;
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
  if (!input.serviceId && !input.packageId) return { ok: false, error: 'failed' };

  return withSalon(salon.id, async (client) => {
    const start = new Date(input.start);
    if (Number.isNaN(start.getTime()) || start.getTime() < Date.now()) return { ok: false, error: 'slotTaken' } as BookingResult;
    const branch = await one<{ id: string }>(client, 'select id from salon.branches where salon_id = $1 order by is_default desc limit 1', [salon.id]);
    if (!branch) return { ok: false, error: 'failed' } as BookingResult;

    const existing = await one<{ id: string; name: string }>(client, 'select id, name from salon.clients where phone = $1', [phone]);
    const clientId = existing?.id ?? (await one<{ id: string }>(client, 'insert into salon.clients (salon_id, name, phone) values ($1,$2,$3) returning id', [salon.id, name, phone]))?.id;
    if (!clientId) return { ok: false, error: 'failed' } as BookingResult;

    const token = randomBytes(12).toString('base64url');

    // A package books every component it names, back to back, or it does not book at all.
    if (input.packageId) {
      const pack = await one<{ id: string; name_ar: string; price: string }>(client, 'select id, name_ar, price from salon.packages where id = $1 and active', [input.packageId]);
      if (!pack) return { ok: false, error: 'failed' } as BookingResult;
      const components = await packageComponents(client, pack.id);
      if (!components.length) return { ok: false, error: 'failed' } as BookingResult;
      const plan = await planPackage(client, components, start);
      if (!plan) return { ok: false, error: 'slotTaken' } as BookingResult;

      const listTotal = components.reduce((total, component) => total + component.price, 0) || 1;
      const packagePrice = Number(pack.price);
      const groupId = randomUUID();
      const lines: Array<{ serviceId: string; startsAt: Date; minutes: number; name: string }> = [];
      let assigned = 0;
      for (const [index, line] of plan.entries()) {
        const component = components[index];
        const last = index === plan.length - 1;
        const price = last ? Math.round((packagePrice - assigned) * 100) / 100 : Math.round(packagePrice * (component.price / listTotal) * 100) / 100;
        assigned = Math.round((assigned + price) * 100) / 100;
        const staffId = await therapistFor(client, component.kinds, line.resources);
        if (!staffId) return { ok: false, error: 'failed' } as BookingResult;
        const booking = await one<{ id: string }>(
          client,
          `insert into salon.bookings (salon_id, branch_id, client_id, staff_id, service_id, starts_at, ends_at, status, price, source, public_token, package_id, group_id)
           values ($1,$2,$3,$4,$5,$6,$7,'confirmed',$8,'phone',$9,$10,$11) returning id`,
          [salon.id, branch.id, clientId, staffId, component.serviceId, line.start.toISOString(), line.end.toISOString(), price, index === 0 ? token : null, pack.id, groupId],
        );
        if (!booking) return { ok: false, error: 'failed' } as BookingResult;
        for (const resourceId of line.resources) {
          await client.query('insert into salon.booking_resources (salon_id, booking_id, resource_id) values ($1,$2,$3) on conflict do nothing', [salon.id, booking.id, resourceId]);
        }
        lines.push({ serviceId: component.serviceId, startsAt: line.start, minutes: component.durationMin, name: component.nameAr });
      }

      const confirmation = {
        salonName: salon.name, salonAddress: salon.address, salonPhone: salon.phone,
        clientName: name, slug: salon.slug, token, packageName: pack.name_ar,
        lines: lines.map((line) => ({ name: line.name, startsAt: line.startsAt.toISOString(), minutes: line.minutes })),
        total: packagePrice,
      };
      const first = await one<{ id: string }>(client, 'select id from salon.bookings where public_token = $1', [token]);
      if (first) await enqueue(client, { salonId: salon.id, bookingId: first.id, phone, body: confirmationBody(confirmation), params: confirmationParams(confirmation) });
      return { ok: true, token } as BookingResult;
    }

    const service = await one<{ price: string; duration_min: number; name_ar: string }>(client, 'select price, duration_min, name_ar from salon.services where id = $1 and active', [input.serviceId]);
    if (!service) return { ok: false, error: 'failed' } as BookingResult;
    const end = new Date(start.getTime() + service.duration_min * 60000);
    const kinds = await requiredKinds(client, String(input.serviceId));
    if (!kinds.length) return { ok: false, error: 'failed' } as BookingResult;

    const chosen = await allocate(client, kinds, start, end);
    if (!chosen) return { ok: false, error: 'slotTaken' } as BookingResult;
    const staffId = await therapistFor(client, kinds, chosen);
    if (!staffId) return { ok: false, error: 'failed' } as BookingResult;

    const booking = await one<{ id: string }>(
      client,
      `insert into salon.bookings (salon_id, branch_id, client_id, staff_id, service_id, starts_at, ends_at, status, price, source, public_token)
       values ($1,$2,$3,$4,$5,$6,$7,'confirmed',$8,'phone',$9) returning id`,
      [salon.id, branch.id, clientId, staffId, String(input.serviceId), start.toISOString(), end.toISOString(), Number(service.price), token],
    );
    if (!booking) return { ok: false, error: 'failed' } as BookingResult;
    for (const resourceId of chosen) {
      await client.query('insert into salon.booking_resources (salon_id, booking_id, resource_id) values ($1,$2,$3) on conflict do nothing', [salon.id, booking.id, resourceId]);
    }

    const confirmation = {
      salonName: salon.name, salonAddress: salon.address, salonPhone: salon.phone,
      clientName: name, slug: salon.slug, token,
      lines: [{ name: service.name_ar, startsAt: start.toISOString(), minutes: service.duration_min }],
      total: Number(service.price),
    };
    await enqueue(client, { salonId: salon.id, bookingId: booking.id, phone, body: confirmationBody(confirmation), params: confirmationParams(confirmation) });
    return { ok: true, token } as BookingResult;
  });
}

export type PublicBookingLine = {
  id: string; starts_at: string; ends_at: string; status: string;
  service_ar: string; service_en: string; price: string; group_id: string | null;
};

export type PublicBooking = {
  id: string; salon_id: string; starts_at: string; ends_at: string; status: string;
  client_name: string; service_ar: string; service_en: string; price: string;
};

export async function bookingByToken(token: string): Promise<PublicBooking | null> {
  const rows = await callDefiner<PublicBooking>('select * from salon.public_booking($1)', [token]);
  return rows[0] ?? null;
}

export async function confirmationMessage(salonId: string, bookingId: string): Promise<{ body: string; status: string } | null> {
  return withSalon(salonId, (client) =>
    one<{ body: string; status: string }>(client, 'select body, status from salon.messages where booking_id = $1 order by created_at desc limit 1', [bookingId]),
  );
}

export async function bookingLines(token: string): Promise<PublicBookingLine[]> {
  return callDefiner<PublicBookingLine>('select * from salon.public_booking_lines($1)', [token]);
}

export async function cancelByToken(token: string): Promise<{ ok: boolean; error?: string }> {
  const booking = await bookingByToken(token);
  if (!booking) return { ok: false, error: 'notFound' };
  if (booking.status !== 'confirmed') return { ok: false, error: 'notCancelable' };
  if (new Date(booking.starts_at).getTime() < Date.now()) return { ok: false, error: 'tooLate' };
  await callDefiner('select salon.public_cancel_group($1, $2) as cancelled', [token, 'إلغاء العميل من التطبيق']);
  return { ok: true };
}

/** Public pages list a salon's people so the customer can pick one, or let the desk choose. */
export async function salonTherapists(salonId: string): Promise<Array<{ id: string; name: string }>> {
  return withSalon(salonId, (client) =>
    many<{ id: string; name: string }>(client, "select id, name from salon.staff where active order by created_at", []),
  );
}
