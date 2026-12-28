'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { currentUser, sessionCookie, signIn, SALON_COOKIE } from './auth.ts';
import { loginLookup, many, one, withPlatform, withSalon } from './db.ts';
import { verifyPassword, can, type SalonUser } from './crypto.ts';
import { provisionSalon } from './provision.ts';
import { LANG_COOKIE, parseLang } from './i18n.ts';

type Result = { ok: boolean; error?: string; invoiceId?: string; number?: number; total?: string };

async function requireUser(): Promise<SalonUser> {
  const user = await currentUser();
  if (!user) redirect('/salon/login');
  return user;
}

async function requireSalonUser(minimum: 'owner' | 'manager' | 'reception' | 'barber' = 'barber'): Promise<SalonUser> {
  const user = await requireUser();
  if (!user.salonId || !can(user, minimum)) redirect('/salon?e=noPermission');
  return user;
}

// ---------------------------------------------------------------- session
export async function loginAction(formData: FormData): Promise<void> {
  const username = String(formData.get('username') ?? '');
  const password = String(formData.get('password') ?? '');
  if (!username || !password) redirect('/salon/login?e=loginRequired');
  const result = await signIn(username, password);
  if (!result.ok) redirect(`/salon/login?e=${result.reason === 'suspended' ? 'loginSuspended' : result.reason === 'unconfigured' ? 'loginUnconfigured' : 'loginInvalid'}`);
  const cookie = sessionCookie(result.user);
  const jar = await cookies();
  jar.set(cookie.name, cookie.value, { httpOnly: true, sameSite: 'lax', path: '/salon', maxAge: cookie.maxAge, secure: process.env.NODE_ENV === 'production' });
  redirect(result.user.role === 'platform' ? '/salon/salons' : '/salon');
}

export async function logoutAction(): Promise<void> {
  const jar = await cookies();
  jar.delete(SALON_COOKIE);
  redirect('/salon/login');
}

export async function setLangAction(formData: FormData): Promise<void> {
  const jar = await cookies();
  const next = parseLang(String(formData.get('lang') ?? 'ar'));
  jar.set(LANG_COOKIE, next, { path: '/salon', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' });
  redirect(String(formData.get('next') ?? '/salon'));
}

// ---------------------------------------------------------------- till
export async function approveManagerAction(formData: FormData): Promise<Result> {
  const user = await requireSalonUser('reception');
  const username = String(formData.get('username') ?? '').trim();
  const password = String(formData.get('password') ?? '');
  const row = await loginLookup(username);
  if (!row || !row.active || row.salon_id !== user.salonId) return { ok: false, error: 'approvalWrong' };
  if (row.role !== 'manager' && row.role !== 'owner') return { ok: false, error: 'approvalWrong' };
  if (!verifyPassword(password, row.password_hash)) return { ok: false, error: 'approvalWrong' };
  return { ok: true };
}

type SaleItem = { kind: 'service' | 'product' | 'package'; refId: string; qty: number; staffId?: string | null };
type SaleInput = {
  clientId?: string | null;
  clientName?: string;
  clientPhone?: string;
  items: SaleItem[];
  discountType: 'none' | 'percent' | 'amount';
  discountValue: number;
  paymentMethod: 'cash' | 'card' | 'wallet';
  approvedByUsername?: string;
  approvedByPassword?: string;
  clientUuid: string;
  offline?: boolean;
};

export async function createSale(input: SaleInput): Promise<Result> {
  const user = await requireSalonUser('reception');
  const salonId = user.salonId as string;
  if (!input.items?.length) return { ok: false, error: 'invoiceEmpty' };

  return withSalon(salonId, async (client) => {
    const settings = await one<{ tax_enabled: boolean; tax_rate: string; discount_limit_percent: string }>(
      client,
      'select tax_enabled, tax_rate, discount_limit_percent from salon.salons where id = $1',
      [salonId],
    );
    const branch = await one<{ id: string }>(client, 'select id from salon.branches where salon_id = $1 order by is_default desc limit 1', [salonId]);
    const shift = await one<{ id: string }>(client, "select id from salon.shifts where status = 'open' order by opened_at desc limit 1", []);
    if (!shift) return { ok: false, error: 'drawerNotOpen' };

    // Prices come from the database, never from the browser.
    let subtotal = 0;
    const priced: Array<{ kind: 'service' | 'product' | 'package'; refId: string; nameAr: string; nameEn: string; price: number; qty: number; staffId: string | null; revenue?: string }> = [];
    for (const item of input.items) {
      if (item.kind === 'service') {
        const service = await one<{ name_ar: string; name_en: string; price: string }>(client, 'select name_ar, name_en, price from salon.services where id = $1', [item.refId]);
        if (!service) continue;
        const price = Number(service.price);
        subtotal += price * Math.max(1, item.qty);
        priced.push({ kind: 'service', refId: item.refId, nameAr: service.name_ar, nameEn: service.name_en, price, qty: Math.max(1, item.qty), staffId: item.staffId ?? null });
      } else if (item.kind === 'package') {
        const pack = await one<{ name_ar: string; name_en: string; price: string }>(client, 'select name_ar, name_en, price from salon.packages where id = $1 and active', [item.refId]);
        if (!pack) continue;
        const price = Number(pack.price);
        subtotal += price * Math.max(1, item.qty);
        priced.push({ kind: 'package', refId: item.refId, nameAr: pack.name_ar, nameEn: pack.name_en, price, qty: Math.max(1, item.qty), staffId: item.staffId ?? null });
      } else {
        const product = await one<{ name_ar: string; name_en: string; price: string; qty: number; category: string }>(client, 'select name_ar, name_en, price, qty, category from salon.products where id = $1', [item.refId]);
        if (!product) continue;
        const price = Number(product.price);
        subtotal += price * Math.max(1, item.qty);
        priced.push({ kind: 'product', refId: item.refId, nameAr: product.name_ar, nameEn: product.name_en, price, qty: Math.max(1, item.qty), staffId: null, revenue: product.category === 'cafe' ? 'cafe' : 'retail' });
      }
    }
    if (!priced.length) return { ok: false, error: 'invoiceEmpty' };

    const limit = Number(settings?.discount_limit_percent ?? 10);
    const percent = input.discountType === 'percent' ? Math.max(0, input.discountValue) : 0;
    const discountAmount = input.discountType === 'amount'
      ? Math.min(subtotal, Math.max(0, input.discountValue))
      : Math.min(subtotal, Math.round((subtotal * percent) / 100));
    const effectivePercent = subtotal > 0 ? (discountAmount / subtotal) * 100 : 0;

    let approvedBy: string | null = null;
    if (effectivePercent > limit) {
      const username = (input.approvedByUsername ?? '').trim();
      const password = input.approvedByPassword ?? '';
      const manager = username ? await loginLookup(username) : null;
      if (!manager || !manager.active || manager.salon_id !== salonId || (manager.role !== 'manager' && manager.role !== 'owner') || !verifyPassword(password, manager.password_hash)) {
        return { ok: false, error: 'discountOverLimit' };
      }
      approvedBy = manager.id;
    }

    const taxRate = settings?.tax_enabled ? Number(settings.tax_rate) : 0;
    const net = subtotal - discountAmount;
    const taxAmount = Math.round(net * taxRate) / 100;
    const total = Math.round((net + taxAmount) * 100) / 100;

    let clientId = input.clientId ?? null;
    let clientName = (input.clientName ?? '').trim();
    if (!clientId && clientName) {
      const phone = (input.clientPhone ?? '').trim() || `walkin-${Date.now()}`;
      const created = await one<{ id: string }>(
        client,
        'insert into salon.clients (salon_id, name, phone) values ($1, $2, $3) on conflict (salon_id, phone) do update set name = excluded.name returning id',
        [salonId, clientName, phone],
      );
      clientId = created?.id ?? null;
    }
    if (clientId && !clientName) {
      const row = await one<{ name: string }>(client, 'select name from salon.clients where id = $1', [clientId]);
      clientName = row?.name ?? '';
    }

    const existing = await one<{ id: string; number: number; total: string }>(client, 'select id, number, total from salon.invoices where client_uuid = $1', [input.clientUuid]);
    if (existing) return { ok: true, invoiceId: existing.id, number: existing.number, total: existing.total };

    const counter = await one<{ value: number }>(
      client,
      `insert into salon.counters (salon_id, name, value) values ($1, 'invoice', 1)
       on conflict (salon_id, name) do update set value = salon.counters.value + 1 returning value`,
      [salonId],
    );
    const number = counter?.value ?? 1;

    const invoice = await one<{ id: string }>(
      client,
      `insert into salon.invoices (salon_id, branch_id, number, client_id, client_name, staff_id, subtotal, discount_type, discount_value,
         discount_amount, tax_rate, tax_amount, total, payment_method, status, cashier_id, approved_by, client_uuid, offline)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'paid',$15,$16,$17,$18) returning id`,
      [salonId, branch?.id, number, clientId, clientName, priced.find((item) => item.staffId)?.staffId ?? null, subtotal,
        input.discountType, input.discountValue, discountAmount, taxRate, taxAmount, total, input.paymentMethod, user.id, approvedBy, input.clientUuid, Boolean(input.offline)],
    );
    if (!invoice) return { ok: false, error: 'serverError' };
    for (const item of priced) {
      await client.query(
        `insert into salon.invoice_items (salon_id, invoice_id, kind, ref_id, name_ar, name_en, unit_price, qty, line_total, staff_id)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [salonId, invoice.id, item.kind === 'product' ? 'product' : 'service', item.refId, item.nameAr, item.nameEn, item.price, item.qty, item.price * item.qty, item.staffId],
      );
      if (item.kind === 'product') {
        await client.query('update salon.products set qty = greatest(0, qty - $2) where id = $1', [item.refId, item.qty]);
      }
      await client.query(
        'update salon.invoice_items set revenue_category = $2 where invoice_id = $1 and ref_id = $3',
        [invoice.id, item.revenue ?? 'treatment', item.refId],
      );
    }
    return { ok: true, invoiceId: invoice.id, number, total: String(total) };
  });
}

export async function refundAction(formData: FormData): Promise<void> {
  const user = await requireSalonUser('manager');
  const salonId = user.salonId as string;
  const invoiceId = String(formData.get('invoiceId') ?? '');
  const amount = Number(formData.get('amount') ?? 0);
  const method = String(formData.get('method') ?? 'cash');
  const reason = String(formData.get('reason') ?? '').trim();
  if (!invoiceId || !(amount > 0)) redirect('/salon/pos?e=invoiceEmpty');
  await withSalon(salonId, async (client) => {
    const invoice = await one<{ total: string }>(client, 'select total from salon.invoices where id = $1', [invoiceId]);
    if (!invoice) return;
    await client.query(
      `insert into salon.refunds (salon_id, invoice_id, amount, method, reason, user_id)
       values ($1,$2,$3,$4,$5,$6)`,
      [salonId, invoiceId, Math.min(amount, Number(invoice.total)), method, reason, user.id],
    );
    await client.query(
      `update salon.invoices set status = case when $2::numeric >= total then 'refunded' else 'partially_refunded' end where id = $1`,
      [invoiceId, amount],
    );
  });
  revalidatePath('/salon/pos');
  redirect(`/salon/pos/receipt/${invoiceId}?r=1`);
}

// ---------------------------------------------------------------- bookings
export async function createBookingAction(formData: FormData): Promise<void> {
  const user = await requireSalonUser('reception');
  const salonId = user.salonId as string;
  const clientId = String(formData.get('clientId') ?? '');
  const name = String(formData.get('clientName') ?? '').trim();
  const phone = String(formData.get('clientPhone') ?? '').trim();
  const staffId = String(formData.get('staffId') ?? '');
  const serviceId = String(formData.get('serviceId') ?? '');
  const date = String(formData.get('date') ?? '');
  const time = String(formData.get('time') ?? '');
  const back = String(formData.get('back') ?? date);
  if (!staffId || !serviceId || !date || !time) redirect(`/salon/bookings?date=${back}&e=required`);
  if (!clientId && (!name || !/^01\d{9}$/.test(phone))) redirect(`/salon/bookings?date=${back}&e=phoneInvalid`);

  const outcome = await withSalon(salonId, async (client) => {
    const branch = await one<{ id: string }>(client, 'select id from salon.branches where salon_id = $1 order by is_default desc limit 1', [salonId]);
    const service = await one<{ price: string; duration_min: number }>(client, 'select price, duration_min from salon.services where id = $1', [serviceId]);
    if (!service || !branch) return 'required';
    const start = new Date(`${date}T${time}:00+02:00`);
    const end = new Date(start.getTime() + service.duration_min * 60000);

    // Every kind this service needs must have one unit free for the whole slot.
    const kinds = await many<{ kind: string }>(client, 'select kind from salon.service_resources where service_id = $1', [serviceId]);
    const needed = kinds.map((row) => row.kind);
    const chosen: string[] = [];
    if (needed.includes('therapist')) {
      const therapist = await one<{ id: string }>(
        client,
        `select r.id from salon.resources r
          where r.kind = 'therapist' and r.active and r.staff_id = $1
          limit 1`,
        [staffId],
      );
      if (therapist) chosen.push(therapist.id);
      else return 'slotTaken';
    }
    for (const kind of needed.filter((value) => value !== 'therapist')) {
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
          order by r.sort_order, r.name limit 1`,
        [start.toISOString(), end.toISOString(), kind],
      );
      if (!free) return 'resourceBusy';
      chosen.push(free.id);
    }

    let targetClient = clientId;
    if (!targetClient) {
      const created = await one<{ id: string }>(
        client,
        'insert into salon.clients (salon_id, name, phone) values ($1,$2,$3) on conflict (salon_id, phone) do update set name = excluded.name returning id',
        [salonId, name, phone],
      );
      targetClient = created?.id ?? '';
    }
    const booking = await one<{ id: string }>(
      client,
      `insert into salon.bookings (salon_id, branch_id, client_id, staff_id, service_id, starts_at, ends_at, status, price, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,'confirmed',$8,$9) returning id`,
      [salonId, branch.id, targetClient, staffId, serviceId, start.toISOString(), end.toISOString(), Number(service.price), user.id],
    );
    if (!booking) return 'serverError';
    for (const resourceId of chosen) {
      await client.query('insert into salon.booking_resources (salon_id, booking_id, resource_id) values ($1,$2,$3) on conflict do nothing', [salonId, booking.id, resourceId]);
    }
    return 'ok';
  });
  revalidatePath('/salon/bookings');
  redirect(`/salon/bookings?date=${back}${outcome === 'ok' ? '' : `&e=${outcome}`}`);
}

export async function bookingStatusAction(formData: FormData): Promise<void> {
  const user = await requireSalonUser('barber');
  const salonId = user.salonId as string;
  const id = String(formData.get('id') ?? '');
  const status = String(formData.get('status') ?? '');
  const reason = String(formData.get('reason') ?? '').trim();
  const back = String(formData.get('back') ?? '');
  const allowed = ['checked_in', 'in_service', 'done', 'no_show', 'canceled', 'canceled_after_start'];
  if (!allowed.includes(status)) redirect(`/salon/bookings?date=${back}`);
  if ((status === 'canceled_after_start' || status === 'no_show') && !can(user, 'reception')) redirect(`/salon/bookings?date=${back}&e=noPermission`);
  await withSalon(salonId, async (client) => {
    await client.query(
      'update salon.bookings set status = $2, cancel_reason = $3, updated_at = now() where id = $1',
      [id, status, reason],
    );
  });
  revalidatePath('/salon/bookings');
  redirect(`/salon/bookings?date=${back}`);
}

// ---------------------------------------------------------------- clients
export async function saveClientAction(formData: FormData): Promise<void> {
  const user = await requireSalonUser('reception');
  const salonId = user.salonId as string;
  const id = String(formData.get('id') ?? '');
  const name = String(formData.get('name') ?? '').trim();
  const phone = String(formData.get('phone') ?? '').trim();
  const birthDate = String(formData.get('birthDate') ?? '').trim();
  const notes = String(formData.get('notes') ?? '').trim();
  if (!name) redirect('/salon/clients?e=required');
  if (!/^01\d{9}$/.test(phone)) redirect('/salon/clients?e=phoneInvalid');
  const outcome = await withSalon(salonId, async (client) => {
    try {
      if (id) {
        await client.query('update salon.clients set name = $2, phone = $3, birth_date = $4, notes = $5 where id = $1', [id, name, phone, birthDate || null, notes]);
      } else {
        await client.query('insert into salon.clients (salon_id, name, phone, birth_date, notes) values ($1,$2,$3,$4,$5)', [salonId, name, phone, birthDate || null, notes]);
      }
      return 'ok';
    } catch {
      return 'phoneTaken';
    }
  });
  revalidatePath('/salon/clients');
  redirect(`/salon/clients${outcome === 'ok' ? '' : `?e=${outcome}`}`);
}

export async function saveLookAction(formData: FormData): Promise<void> {
  const user = await requireSalonUser('barber');
  const salonId = user.salonId as string;
  const clientId = String(formData.get('clientId') ?? '');
  const title = String(formData.get('title') ?? '').trim();
  const notes = String(formData.get('notes') ?? '').trim();
  const photo = String(formData.get('photo') ?? '').trim();
  if (!clientId || !title) redirect(`/salon/clients/${clientId}?e=required`);
  await withSalon(salonId, (client) =>
    client.query(
      'insert into salon.client_looks (salon_id, client_id, title, notes, photo_url, created_by) values ($1,$2,$3,$4,$5,$6)',
      [salonId, clientId, title, notes, photo, user.id],
    ),
  );
  revalidatePath(`/salon/clients/${clientId}`);
  redirect(`/salon/clients/${clientId}?look=1`);
}

// ---------------------------------------------------------------- staff
export async function saveStaffAction(formData: FormData): Promise<void> {
  const user = await requireSalonUser('manager');
  const salonId = user.salonId as string;
  const id = String(formData.get('id') ?? '');
  const name = String(formData.get('name') ?? '').trim();
  const phone = String(formData.get('phone') ?? '').trim();
  const start = String(formData.get('start') ?? '10:00');
  const end = String(formData.get('end') ?? '22:00');
  const days = formData.getAll('days').map((value) => Number(value));
  const services = formData.getAll('serviceIds').map((value) => String(value));
  if (!name) redirect('/salon/staff?e=required');
  if (!days.length || !services.length) redirect('/salon/staff?e=staffNoService');
  if (end <= start) redirect('/salon/staff?e=staffBadHours');
  await withSalon(salonId, async (client) => {
    let staffId = id;
    if (id) {
      await client.query('update salon.staff set name = $2, phone = $3, weekly_days = $4, start_time = $5, end_time = $6 where id = $1', [id, name, phone, days, start, end]);
    } else {
      const created = await one<{ id: string }>(
        client,
        'insert into salon.staff (salon_id, name, phone, weekly_days, start_time, end_time) values ($1,$2,$3,$4,$5,$6) returning id',
        [salonId, name, phone, days, start, end],
      );
      staffId = created?.id ?? '';
    }
    await client.query('delete from salon.staff_services where staff_id = $1', [staffId]);
    for (const serviceId of services) {
      await client.query('insert into salon.staff_services (salon_id, staff_id, service_id) values ($1,$2,$3) on conflict do nothing', [salonId, staffId, serviceId]);
    }
  });
  revalidatePath('/salon/staff');
  redirect('/salon/staff');
}

export async function leaveStaffAction(formData: FormData): Promise<void> {
  const user = await requireSalonUser('manager');
  const salonId = user.salonId as string;
  const staffId = String(formData.get('staffId') ?? '');
  const from = String(formData.get('from') ?? '');
  const to = String(formData.get('to') ?? '');
  const reason = String(formData.get('reason') ?? '').trim();
  if (!staffId || !from || !to) redirect('/salon/staff?e=required');
  await withSalon(salonId, async (client) => {
    await client.query('insert into salon.staff_leave (salon_id, staff_id, starts_on, ends_on, reason) values ($1,$2,$3,$4,$5)', [salonId, staffId, from, to, reason]);
  });
  revalidatePath('/salon/staff');
  redirect('/salon/staff');
}

export async function deleteStaffAction(formData: FormData): Promise<void> {
  const user = await requireSalonUser('manager');
  const salonId = user.salonId as string;
  const staffId = String(formData.get('staffId') ?? '');
  const blocked = await withSalon(salonId, async (client) => {
    const ahead = await one<{ n: number }>(
      client,
      "select count(*)::int as n from salon.bookings where staff_id = $1 and starts_at > now() and status in ('confirmed','checked_in')",
      [staffId],
    );
    if ((ahead?.n ?? 0) > 0) return true;
    await client.query('delete from salon.staff where id = $1', [staffId]);
    return false;
  });
  revalidatePath('/salon/staff');
  redirect(`/salon/staff${blocked ? '?e=staffDeleteBlocked' : ''}`);
}

// ---------------------------------------------------------------- inventory
export async function saveProductAction(formData: FormData): Promise<void> {
  await requireSalonUser('manager');
  const user = (await currentUser()) as SalonUser;
  const salonId = user.salonId as string;
  const id = String(formData.get('id') ?? '');
  const nameAr = String(formData.get('nameAr') ?? '').trim();
  const nameEn = String(formData.get('nameEn') ?? '').trim() || nameAr;
  const price = Number(formData.get('price') ?? 0);
  const cost = Number(formData.get('cost') ?? 0);
  const qty = Number(formData.get('qty') ?? 0);
  const low = Number(formData.get('low') ?? 3);
  if (!nameAr) redirect('/salon/inventory?e=required');
  if (qty < 0) redirect('/salon/inventory?e=qtyNegative');
  await withSalon(salonId, async (client) => {
    if (id) {
      await client.query('update salon.products set name_ar=$2, name_en=$3, price=$4, cost=$5, low_threshold=$6 where id=$1', [id, nameAr, nameEn, price, cost, low]);
    } else {
      await client.query('insert into salon.products (salon_id, name_ar, name_en, price, cost, qty, low_threshold) values ($1,$2,$3,$4,$5,$6,$7)', [salonId, nameAr, nameEn, price, cost, qty, low]);
    }
  });
  revalidatePath('/salon/inventory');
  redirect('/salon/inventory');
}

export async function adjustStockAction(formData: FormData): Promise<void> {
  const user = await requireSalonUser('manager');
  const salonId = user.salonId as string;
  const id = String(formData.get('id') ?? '');
  const delta = Number(formData.get('delta') ?? 0);
  const outcome = await withSalon(salonId, async (client) => {
    const row = await one<{ qty: number }>(client, 'select qty from salon.products where id = $1', [id]);
    if (!row) return 'required';
    const next = row.qty + delta;
    if (next < 0) return 'qtyNegative';
    await client.query('update salon.products set qty = $2 where id = $1', [id, next]);
    return 'ok';
  });
  revalidatePath('/salon/inventory');
  redirect(`/salon/inventory${outcome === 'ok' ? '' : `?e=${outcome}`}`);
}

// ---------------------------------------------------------------- settings
export async function saveSettingsAction(formData: FormData): Promise<void> {
  const user = await requireSalonUser('manager');
  const salonId = user.salonId as string;
  const name = String(formData.get('name') ?? '').trim();
  const address = String(formData.get('address') ?? '').trim();
  const phone = String(formData.get('phone') ?? '').trim();
  const taxEnabled = formData.get('taxEnabled') === 'on';
  const taxRate = Number(formData.get('taxRate') ?? 0);
  const printer = String(formData.get('printer') ?? '').trim();
  const paper = String(formData.get('paper') ?? '80mm');
  const limit = Number(formData.get('discountLimit') ?? 10);
  const branchCode = String(formData.get('branchCode') ?? '').trim();
  const openTime = String(formData.get('openTime') ?? '10:00');
  const closeTime = String(formData.get('closeTime') ?? '23:00');
  if (!branchCode) redirect('/salon/settings?e=branchRequired');
  if (taxRate < 0) redirect('/salon/settings?e=taxRateInvalid');
  if (user.role !== 'owner' && user.role !== 'manager') redirect('/salon?e=noPermission');
  await withSalon(salonId, async (client) => {
    if (user.role === 'owner') {
      await client.query('update salon.salons set name=$2, address=$3, phone=$4 where id=$1', [salonId, name, address, phone]);
    }
    await client.query('update salon.salons set tax_enabled=$2, tax_rate=$3, printer_name=$4, paper_size=$5, discount_limit_percent=$6 where id=$1', [salonId, taxEnabled, taxRate, printer, paper, limit]);
    await client.query('update salon.branches set code=$2, open_time=$3, close_time=$4 where salon_id=$1', [salonId, branchCode, openTime, closeTime]);
  });
  revalidatePath('/salon/settings');
  redirect('/salon/settings?saved=1');
}

// ---------------------------------------------------------------- drawer
export async function openShiftAction(formData: FormData): Promise<void> {
  const user = await requireSalonUser('reception');
  const salonId = user.salonId as string;
  const float = Number(formData.get('float') ?? 0);
  await withSalon(salonId, async (client) => {
    const branch = await one<{ id: string }>(client, 'select id from salon.branches where salon_id = $1 order by is_default desc limit 1', [salonId]);
    await client.query('insert into salon.shifts (salon_id, branch_id, user_id, opening_float, status) values ($1,$2,$3,$4,$5)', [salonId, branch?.id, user.id, float, 'open']);
  });
  revalidatePath('/salon/shift');
  redirect('/salon/shift');
}

export async function closeShiftAction(formData: FormData): Promise<void> {
  const user = await requireSalonUser('reception');
  const salonId = user.salonId as string;
  const counted = Number(formData.get('counted') ?? 0);
  const note = String(formData.get('note') ?? '').trim();
  const outcome = await withSalon(salonId, async (client) => {
    const shift = await one<{ id: string; opened_at: string; opening_float: string }>(client, "select id, opened_at, opening_float from salon.shifts where status = 'open' order by opened_at desc limit 1", []);
    if (!shift) return 'noOpenShift';
    const cash = await one<{ total: string }>(
      client,
      "select coalesce(sum(total), 0) as total from salon.invoices where payment_method = 'cash' and status <> 'void' and created_at >= $1",
      [shift.opened_at],
    );
    const refunds = await one<{ total: string }>(
      client,
      "select coalesce(sum(amount), 0) as total from salon.refunds where method = 'cash' and created_at >= $1",
      [shift.opened_at],
    );
    const expected = Number(shift.opening_float) + Number(cash?.total ?? 0) - Number(refunds?.total ?? 0);
    const difference = Math.round((counted - expected) * 100) / 100;
    if (difference !== 0 && !note) return 'shiftNoteRequired';
    await client.query(
      `update salon.shifts set closed_at = now(), counted_cash = $2, expected_cash = $3, difference = $4, note = $5,
         status = $6 where id = $1`,
      [shift.id, counted, expected, difference, note, difference === 0 ? 'closed' : 'closed_mismatch'],
    );
    return difference === 0 ? 'closed' : 'mismatch';
  });
  revalidatePath('/salon/shift');
  redirect(`/salon/shift${outcome === 'closed' ? '?saved=1' : outcome === 'mismatch' ? '?mismatch=1' : `?e=${outcome}`}`);
}

// ---------------------------------------------------------------- platform
export async function createSalonAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  if (user.role !== 'platform') redirect('/salon?e=noPermission');
  const name = String(formData.get('name') ?? '').trim();
  const slug = String(formData.get('slug') ?? '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
  const phone = String(formData.get('phone') ?? '').trim();
  const address = String(formData.get('address') ?? '').trim();
  const ownerUsername = String(formData.get('ownerUsername') ?? '').trim().toLowerCase();
  const ownerPassword = String(formData.get('ownerPassword') ?? '');
  const state = String(formData.get('state') ?? 'trial');
  if (!name || !slug || !ownerUsername || ownerPassword.length < 8) redirect('/salon/salons?e=required');
  try {
    await withPlatform(async (client) => {
      const exists = await one<{ id: string }>(client, 'select id from salon.salons where slug = $1', [slug]);
      if (exists) throw new Error('slugTaken');
      await provisionSalon(client, {
        slug,
        name,
        address,
        phone,
        ownerUsername,
        ownerPassword,
        ownerName: name,
        subscriptionState: state as 'trial' | 'active' | 'grace' | 'suspended',
      });
    });
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    const message = text === 'slugTaken' || text.includes('salons_slug_key') ? 'slugTaken' : text.includes('users_username_key') ? 'usernameTaken' : 'createFailed';
    redirect(`/salon/salons?e=${message}`);
  }
  revalidatePath('/salon/salons');
  redirect('/salon/salons?saved=1');
}

export async function setSubscriptionAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  if (user.role !== 'platform') redirect('/salon?e=noPermission');
  const salonId = String(formData.get('salonId') ?? '');
  const state = String(formData.get('state') ?? 'trial');
  await withPlatform(async (client) => {
    await client.query('update salon.salons set subscription_state = $2 where id = $1', [salonId, state]);
  });
  revalidatePath('/salon/salons');
  redirect('/salon/salons');
}

export async function tenantCountAction(salonId: string): Promise<number> {
  return withPlatform(async (client) => {
    const row = await one<{ n: number }>(client, 'select salon.platform_tenant_count($1) as n', [salonId]);
    return row?.n ?? 0;
  });
}
