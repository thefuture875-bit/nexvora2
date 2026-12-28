import type { PoolClient } from 'pg';
import { many, one } from './db.ts';

/**
 * One place decides what is free. The desk and the customer app both call this,
 * so the public page cannot book something the desk would refuse.
 */

export type Slot = { start: string; label: string };

/** The kinds a service needs, in the order the booking will hold them. */
export async function requiredKinds(client: PoolClient, serviceId: string): Promise<string[]> {
  const rows = await many<{ kind: string }>(client, 'select kind from salon.service_resources where service_id = $1', [serviceId]);
  return rows.map((row) => row.kind);
}

/** True when every kind has a unit free for the whole window. */
export async function isFree(client: PoolClient, kinds: string[], start: Date, end: Date): Promise<boolean> {
  for (const kind of kinds) {
    const free = await one<{ id: string }>(
      client,
      `select r.id from salon.resources r
        where r.kind = $3 and r.active
          and not exists (
            select 1 from salon.booking_resources br
              join salon.bookings b on b.id = br.booking_id
             where br.resource_id = r.id
               and b.status not in ('canceled', 'canceled_after_start', 'no_show')
               and b.starts_at < $2::timestamptz and b.ends_at > $1::timestamptz)
        limit 1`,
      [start.toISOString(), end.toISOString(), kind],
    );
    if (!free) return false;
  }
  return true;
}

/** Every slot on a day where the service could actually be booked. */
export async function freeSlots(
  client: PoolClient,
  options: { serviceId: string; day: string; openTime: string; closeTime: string; stepMinutes?: number },
): Promise<Slot[]> {
  const kinds = await requiredKinds(client, options.serviceId);
  if (!kinds.length) return [];
  const service = await one<{ duration_min: number }>(client, 'select duration_min from salon.services where id = $1', [options.serviceId]);
  if (!service) return [];
  const step = options.stepMinutes ?? 30;
  const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
  const open = minutes(options.openTime);
  const close = minutes(options.closeTime);
  const slots: Slot[] = [];
  for (let at = open; at + service.duration_min <= close; at += step) {
    const start = new Date(`${options.day}T${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}:00+02:00`);
    if (start.getTime() < Date.now() + 30 * 60000) continue;
    const end = new Date(start.getTime() + service.duration_min * 60000);
    if (await isFree(client, kinds, start, end)) {
      slots.push({
        start: start.toISOString(),
        label: new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: true }).format(start),
      });
    }
  }
  return slots;
}

/** Holds one free unit of every kind the service needs, or nothing. */
export async function allocate(client: PoolClient, kinds: string[], start: Date, end: Date, therapistStaffId?: string): Promise<string[] | null> {
  const chosen: string[] = [];
  for (const kind of kinds) {
    const free = await one<{ id: string }>(
      client,
      `select r.id from salon.resources r
        where r.kind = $3 and r.active
          and ($4::uuid is null or r.staff_id = $4::uuid)
          and not exists (
            select 1 from salon.booking_resources br
              join salon.bookings b on b.id = br.booking_id
             where br.resource_id = r.id
               and b.status not in ('canceled', 'canceled_after_start', 'no_show')
               and b.starts_at < $2::timestamptz and b.ends_at > $1::timestamptz)
        order by r.sort_order, r.name limit 1`,
      [start.toISOString(), end.toISOString(), kind, kind === 'therapist' && therapistStaffId ? therapistStaffId : null],
    );
    if (!free) return null;
    chosen.push(free.id);
  }
  return chosen;
}

/**
 * A package is not one service with a bigger number: it is every component it
 * names, back to back, each in a room and with a specialist of its own. These
 * helpers keep that rule in the same file as the rest of availability so the
 * desk and the customer app cannot disagree about what a package costs in time.
 */
export type PackageComponent = { serviceId: string; nameAr: string; durationMin: number; price: number; kinds: string[] };

export async function packageComponents(client: PoolClient, packageId: string): Promise<PackageComponent[]> {
  const rows = await many<{ service_id: string; name_ar: string; duration_min: number; price: string; qty: number }>(
    client,
    `select s.id as service_id, s.name_ar, s.duration_min, s.price, pi.qty
       from salon.package_items pi
       join salon.services s on s.id = pi.service_id
      where pi.package_id = $1 and s.active
      order by s.sort_order, s.name_ar`,
    [packageId],
  );
  const out: PackageComponent[] = [];
  for (const row of rows) {
    const kinds = await requiredKinds(client, row.service_id);
    for (let copy = 0; copy < Math.max(1, row.qty); copy += 1) {
      out.push({ serviceId: row.service_id, nameAr: row.name_ar, durationMin: row.duration_min, price: Number(row.price), kinds });
    }
  }
  return out;
}

export function packageMinutes(components: PackageComponent[]): number {
  return components.reduce((total, component) => total + component.durationMin, 0);
}

export type PackageLine = { serviceId: string; start: Date; end: Date; resources: string[] };

/** Holds every component of a package, or nothing at all. */
export async function planPackage(client: PoolClient, components: PackageComponent[], start: Date): Promise<PackageLine[] | null> {
  const lines: PackageLine[] = [];
  let cursor = start;
  for (const component of components) {
    if (!component.kinds.length) return null;
    const end = new Date(cursor.getTime() + component.durationMin * 60000);
    const resources = await allocate(client, component.kinds, cursor, end);
    if (!resources) return null;
    lines.push({ serviceId: component.serviceId, start: cursor, end, resources });
    cursor = end;
  }
  return lines.length ? lines : null;
}

/** Start times on a day where the whole package fits, in order, end to end. */
export async function freeSlotsForPackage(
  client: PoolClient,
  options: { components: PackageComponent[]; day: string; openTime: string; closeTime: string; stepMinutes?: number },
): Promise<Slot[]> {
  const total = packageMinutes(options.components);
  if (!total || options.components.some((component) => !component.kinds.length)) return [];
  const step = options.stepMinutes ?? 30;
  const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
  const open = minutes(options.openTime);
  const close = minutes(options.closeTime);
  const slots: Slot[] = [];
  for (let at = open; at + total <= close; at += step) {
    const start = new Date(`${options.day}T${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}:00+02:00`);
    if (start.getTime() < Date.now() + 30 * 60000) continue;
    let cursor = start;
    let fits = true;
    for (const component of options.components) {
      const end = new Date(cursor.getTime() + component.durationMin * 60000);
      if (!(await isFree(client, component.kinds, cursor, end))) { fits = false; break; }
      cursor = end;
    }
    if (!fits) continue;
    slots.push({
      start: start.toISOString(),
      label: new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: true }).format(start),
    });
  }
  return slots;
}
