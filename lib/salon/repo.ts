import { many, one, withPlatform, withSalon } from './db.ts';

/** Every read below is tenant-scoped: the salon id comes from the session, never from the URL. */

export type Salon = {
  id: string; slug: string; name: string; address: string; phone: string; currency: string;
  tax_enabled: boolean; tax_rate: string; printer_name: string; paper_size: string;
  discount_limit_percent: string; subscription_state: string; subscription_price: string;
  subscription_renews_on: string | null;
};
export type Branch = { id: string; code: string; name: string; address: string; phone: string; open_time: string; close_time: string };
export type Service = { id: string; name_ar: string; name_en: string; category: string; price: string; duration_min: number; staff_ids: string[] };
export type Product = { id: string; name_ar: string; name_en: string; price: string; cost: string; qty: number; low_threshold: number; active: boolean };
export type Staff = { id: string; name: string; phone: string; weekly_days: number[]; start_time: string; end_time: string; active: boolean; color: string; service_ids: string[] };
export type Client = { id: string; name: string; phone: string; birth_date: string | null; notes: string; visits: number; spent: string; last_visit: string | null };
export type Booking = {
  id: string; starts_at: string; ends_at: string; status: string; price: string; notes: string;
  client_id: string; client_name: string; client_phone: string; staff_id: string; staff_name: string;
  service_id: string; service_ar: string; service_en: string;
};
export type Shift = { id: string; opened_at: string; opening_float: string; status: string; user_name: string };
export type InvoiceRow = {
  id: string; number: number; client_name: string; total: string; payment_method: string; status: string;
  created_at: string; cashier_name: string | null; items: string;
};

export async function getSalon(salonId: string): Promise<{ salon: Salon; branch: Branch } | null> {
  return withSalon(salonId, async (client) => {
    const salon = await one<Salon>(client, 'select * from salon.salons where id = $1', [salonId]);
    const branch = await one<Branch>(client, 'select * from salon.branches where salon_id = $1 order by is_default desc limit 1', [salonId]);
    return salon && branch ? { salon, branch } : null;
  });
}

export async function listServices(salonId: string): Promise<Service[]> {
  return withSalon(salonId, async (client) =>
    many<Service>(
      client,
      `select s.id, s.name_ar, s.name_en, s.category, s.price, s.duration_min,
              coalesce(array_agg(ss.staff_id) filter (where ss.staff_id is not null), '{}') as staff_ids
         from salon.services s
         left join salon.staff_services ss on ss.service_id = s.id
        where s.active
        group by s.id
        order by s.sort_order, s.name_ar`,
      [],
    ),
  );
}

export async function listProducts(salonId: string): Promise<Product[]> {
  return withSalon(salonId, (client) => many<Product>(client, 'select * from salon.products where active order by name_ar', []));
}

export async function listStaff(salonId: string): Promise<Staff[]> {
  return withSalon(salonId, async (client) =>
    many<Staff>(
      client,
      `select st.*, coalesce(array_agg(ss.service_id) filter (where ss.service_id is not null), '{}') as service_ids
         from salon.staff st
         left join salon.staff_services ss on ss.staff_id = st.id
        group by st.id
        order by st.created_at`,
      [],
    ),
  );
}

export async function listClients(salonId: string, query = ''): Promise<Client[]> {
  const like = `%${query.trim()}%`;
  return withSalon(salonId, (client) =>
    many<Client>(
      client,
      `select c.id, c.name, c.phone, c.birth_date, c.notes,
              (select count(*)::int from salon.invoices i where i.client_id = c.id) as visits,
              coalesce((select sum(i.total) from salon.invoices i where i.client_id = c.id and i.status <> 'void'), 0) as spent,
              (select max(i.created_at) from salon.invoices i where i.client_id = c.id) as last_visit
         from salon.clients c
        where ($1 = '' or c.name ilike $2 or c.phone like $2)
        order by c.created_at desc
        limit 200`,
      [query.trim(), like],
    ),
  );
}

export async function clientDetail(salonId: string, clientId: string): Promise<{ client: Client; invoices: InvoiceRow[] } | null> {
  return withSalon(salonId, async (connection) => {
    const client = await one<Client>(
      connection,
      `select c.id, c.name, c.phone, c.birth_date, c.notes,
              (select count(*)::int from salon.invoices i where i.client_id = c.id) as visits,
              coalesce((select sum(i.total) from salon.invoices i where i.client_id = c.id and i.status <> 'void'), 0) as spent,
              (select max(i.created_at) from salon.invoices i where i.client_id = c.id) as last_visit
         from salon.clients c where c.id = $1`,
      [clientId],
    );
    if (!client) return null;
    const invoices = await many<InvoiceRow>(
      connection,
      `select i.id, i.number, i.client_name, i.total, i.payment_method, i.status, i.created_at,
              (select display_name from salon.users u where u.id = i.cashier_id) as cashier_name,
              (select string_agg(it.name_ar, ' + ') from salon.invoice_items it where it.invoice_id = i.id) as items
         from salon.invoices i where i.client_id = $1 order by i.created_at desc limit 50`,
      [clientId],
    );
    return { client, invoices };
  });
}

export async function dayBookings(salonId: string, start: string, end: string, staffId?: string): Promise<Booking[]> {
  return withSalon(salonId, (client) =>
    many<Booking>(
      client,
      `select b.id, b.starts_at, b.ends_at, b.status, b.price, b.notes, b.client_id, b.staff_id, b.service_id,
              c.name as client_name, c.phone as client_phone, st.name as staff_name,
              s.name_ar as service_ar, s.name_en as service_en
         from salon.bookings b
         join salon.clients c on c.id = b.client_id
         join salon.staff st on st.id = b.staff_id
         join salon.services s on s.id = b.service_id
        where b.starts_at >= $1::timestamptz and b.starts_at < $2::timestamptz
          and ($3::uuid is null or b.staff_id = $3::uuid)
        order by b.starts_at`,
      [start, end, staffId || null],
    ),
  );
}

export async function openShift(salonId: string): Promise<Shift | null> {
  return withSalon(salonId, (client) =>
    one<Shift>(
      client,
      `select sh.id, sh.opened_at, sh.opening_float, sh.status, u.display_name as user_name
         from salon.shifts sh left join salon.users u on u.id = sh.user_id
        where sh.status = 'open' order by sh.opened_at desc limit 1`,
      [],
    ),
  );
}

export async function shiftTotals(salonId: string, shiftId: string): Promise<{ cash: string; card: string; wallet: string; refunds: string; count: number }> {
  return withSalon(salonId, async (client) => {
    const shift = await one<{ opened_at: string; opening_float: string }>(client, 'select opened_at, opening_float from salon.shifts where id = $1', [shiftId]);
    const totals = await one<{ cash: string; card: string; wallet: string; refunds: string; count: number }>(
      client,
      `select
         coalesce(sum(case when payment_method = 'cash' then total end), 0) as cash,
         coalesce(sum(case when payment_method = 'card' then total end), 0) as card,
         coalesce(sum(case when payment_method = 'wallet' then total end), 0) as wallet,
         (select coalesce(sum(r.amount), 0) from salon.refunds r join salon.invoices i2 on i2.id = r.invoice_id
           where r.method = 'cash' and r.created_at >= $1::timestamptz) as refunds,
         count(*)::int as count
       from salon.invoices
      where created_at >= $1::timestamptz and status <> 'void'`,
      [shift?.opened_at ?? new Date().toISOString()],
    );
    return totals ?? { cash: '0', card: '0', wallet: '0', refunds: '0', count: 0 };
  });
}

export async function dashboard(salonId: string, start: string, end: string) {
  return withSalon(salonId, async (client) => {
    const totals = await one<{ sales: string; count: number }>(
      client,
      `select coalesce(sum(total), 0) as sales, count(*)::int as count
         from salon.invoices where created_at >= $1::timestamptz and created_at < $2::timestamptz and status <> 'void'`,
      [start, end],
    );
    const bookings = await one<{ total: number; waiting: number }>(
      client,
      `select count(*)::int as total,
              count(*) filter (where status in ('confirmed', 'checked_in'))::int as waiting
         from salon.bookings where starts_at >= $1::timestamptz and starts_at < $2::timestamptz`,
      [start, end],
    );
    const upcoming = await many<Booking>(
      client,
      `select b.id, b.starts_at, b.ends_at, b.status, b.price, b.notes, b.client_id, b.staff_id, b.service_id,
              c.name as client_name, c.phone as client_phone, st.name as staff_name,
              s.name_ar as service_ar, s.name_en as service_en
         from salon.bookings b
         join salon.clients c on c.id = b.client_id
         join salon.staff st on st.id = b.staff_id
         join salon.services s on s.id = b.service_id
        where b.starts_at >= greatest(now(), $1::timestamptz) and b.starts_at < $2::timestamptz and b.status in ('confirmed', 'checked_in', 'in_service')
        order by b.starts_at limit 8`,
      [start, end],
    );
    const recent = await many<InvoiceRow>(
      client,
      `select i.id, i.number, i.client_name, i.total, i.payment_method, i.status, i.created_at,
              (select display_name from salon.users u where u.id = i.cashier_id) as cashier_name,
              (select string_agg(it.name_ar, ' + ') from salon.invoice_items it where it.invoice_id = i.id) as items
         from salon.invoices i where i.created_at >= $1::timestamptz and i.created_at < $2::timestamptz order by i.created_at desc limit 6`,
      [start, end],
    );
    return {
      sales: totals?.sales ?? '0',
      invoices: totals?.count ?? 0,
      bookings: bookings?.total ?? 0,
      waiting: bookings?.waiting ?? 0,
      upcoming,
      recent,
    };
  });
}

export async function listInvoices(salonId: string, query = ''): Promise<InvoiceRow[]> {
  return withSalon(salonId, (client) =>
    many<InvoiceRow>(
      client,
      `select i.id, i.number, i.client_name, i.total, i.payment_method, i.status, i.created_at,
              (select display_name from salon.users u where u.id = i.cashier_id) as cashier_name,
              (select string_agg(it.name_ar, ' + ') from salon.invoice_items it where it.invoice_id = i.id) as items
         from salon.invoices i
        where ($1 = '' or i.number::text = $1)
        order by i.created_at desc limit 60`,
      [query.trim()],
    ),
  );
}

export type Receipt = {
  invoice: {
    id: string; number: number; client_name: string; subtotal: string; discount_amount: string; tax_amount: string;
    tax_rate: string; total: string; payment_method: string; status: string; created_at: string;
    cashier_name: string | null; staff_name: string | null; salon_name: string; salon_phone: string; salon_address: string;
  };
  items: Array<{ name_ar: string; name_en: string; qty: number; unit_price: string; line_total: string }>;
  refunded: string;
};

export async function receipt(salonId: string, invoiceId: string): Promise<Receipt | null> {
  return withSalon(salonId, async (client) => {
    const invoice = await one<Receipt['invoice']>(
      client,
      `select i.id, i.number, i.client_name, i.subtotal, i.discount_amount, i.tax_amount, i.tax_rate, i.total,
              i.payment_method, i.status, i.created_at,
              (select display_name from salon.users u where u.id = i.cashier_id) as cashier_name,
              (select name from salon.staff s where s.id = i.staff_id) as staff_name,
              (select name from salon.salons s where s.id = i.salon_id) as salon_name,
              (select phone from salon.salons s where s.id = i.salon_id) as salon_phone,
              (select address from salon.salons s where s.id = i.salon_id) as salon_address
         from salon.invoices i where i.id = $1`,
      [invoiceId],
    );
    if (!invoice) return null;
    const items = await many<{ name_ar: string; name_en: string; qty: number; unit_price: string; line_total: string }>(
      client,
      'select name_ar, name_en, qty, unit_price, line_total from salon.invoice_items where invoice_id = $1 order by kind desc, name_ar',
      [invoiceId],
    );
    const refunded = await one<{ total: string }>(client, 'select coalesce(sum(amount), 0) as total from salon.refunds where invoice_id = $1', [invoiceId]);
    return { invoice, items, refunded: refunded?.total ?? '0' };
  });
}

export async function report(salonId: string, from: string, to: string, staffId = '', serviceId = '', method = '') {
  return withSalon(salonId, async (client) => {
    const step = async <T,>(label: string, run: () => Promise<T>): Promise<T> => {
      try {
        return await run();
      } catch (error) {
        throw new Error(`[${label}] ${error instanceof Error ? error.message : String(error)}`);
      }
    };
    const totals = await step('totals', () => one<{ sales: string; refunds: string; count: number; services: number }>(
      client,
      `select
         coalesce(sum(i.total), 0) as sales,
         (select coalesce(sum(r.amount), 0) from salon.refunds r join salon.invoices i2 on i2.id = r.invoice_id
           where i2.created_at >= $1::timestamptz and i2.created_at < $2::timestamptz and i2.status <> 'void') as refunds,
         count(*)::int as count,
         (select count(*)::int from salon.invoice_items it join salon.invoices i3 on i3.id = it.invoice_id
           where i3.created_at >= $1::timestamptz and i3.created_at < $2::timestamptz and i3.status <> 'void' and it.kind = 'service') as services
       from salon.invoices i
      where i.created_at >= $1::timestamptz and i.created_at < $2::timestamptz and i.status <> 'void'
        and ($3::text is null or i.payment_method = $3::text)
        and ($4::uuid is null or exists (select 1 from salon.invoice_items it where it.invoice_id = i.id
                 and ($4::uuid is null or it.ref_id = $4::uuid) and ($5::uuid is null or it.staff_id = $5::uuid)))`,
      [from, to, method || null, serviceId || null, staffId || null],
    ));
    const byBarber = await step('byBarber', () => many<{ name: string; total: string; count: number }>(
      client,
      `select st.name, coalesce(sum(it.line_total), 0) as total, count(*)::int as count
         from salon.invoice_items it
         join salon.invoices i on i.id = it.invoice_id
         join salon.staff st on st.id = it.staff_id
        where i.created_at >= $1::timestamptz and i.created_at < $2::timestamptz and i.status <> 'void' and it.kind = 'service'
          and ($3::uuid is null or st.id = $3::uuid)
        group by st.name order by total desc`,
      [from, to, staffId || null],
    ));
    const byService = await step('byService', () => many<{ name: string; total: string; count: number }>(
      client,
      `select it.name_ar as name, coalesce(sum(it.line_total), 0) as total, sum(it.qty)::int as count
         from salon.invoice_items it join salon.invoices i on i.id = it.invoice_id
        where i.created_at >= $1::timestamptz and i.created_at < $2::timestamptz and i.status <> 'void'
          and ($3::uuid is null or it.ref_id = $3::uuid)
        group by it.name_ar order by total desc limit 12`,
      [from, to, serviceId || null],
    ));
    const byPayment = await step('byPayment', () => many<{ method: string; total: string; count: number }>(
      client,
      `select payment_method as method, coalesce(sum(total), 0) as total, count(*)::int as count
         from salon.invoices where created_at >= $1::timestamptz and created_at < $2::timestamptz and status <> 'void'
        group by payment_method order by total desc`,
      [from, to],
    ));
    const byRevenue = await many<{ category: string; total: string; count: number }>(
      client,
      `select it.revenue_category as category, coalesce(sum(it.line_total), 0) as total, sum(it.qty)::int as count
         from salon.invoice_items it join salon.invoices i on i.id = it.invoice_id
        where i.created_at >= $1::timestamptz and i.created_at < $2::timestamptz and i.status <> 'void'
        group by it.revenue_category order by total desc`,
      [from, to],
    );
    return { totals, byBarber, byService, byPayment, byRevenue };
  });
}

export type Tenant = {
  id: string; slug: string; name: string; phone: string; subscription_state: string;
  subscription_price: string; subscription_renews_on: string | null; created_at: string; staff_count: number;
};

/** The platform's salon list. It reads the registry and counts, never a salon's books. */
export async function listTenants(): Promise<Tenant[]> {
  return withPlatform(async (client) =>
    many<Tenant>(
      client,
      `select s.id, s.slug, s.name, s.phone, s.subscription_state, s.subscription_price, s.subscription_renews_on, s.created_at,
              salon.platform_tenant_staff(s.id) as staff_count
         from salon.salons s order by s.created_at`,
      [],
    ),
  );
}

export async function tenantClientCount(salonId: string): Promise<number> {
  return withPlatform(async (client) => {
    const row = await one<{ n: number }>(client, 'select salon.platform_tenant_count($1) as n', [salonId]);
    return row?.n ?? 0;
  });
}

export type Resource = { id: string; kind: string; name: string; staff_id: string | null; active: boolean; color: string };
export type ResourceBooking = Booking & { resources: Array<{ id: string; kind: string; name: string; color: string }> };
export type Package = { id: string; name_ar: string; name_en: string; price: string; services: string };

export async function listResources(salonId: string): Promise<Resource[]> {
  return withSalon(salonId, (client) =>
    many<Resource>(client, 'select id, kind, name, staff_id, active, color from salon.resources where active order by kind, sort_order, name', []),
  );
}

export async function listPackages(salonId: string): Promise<Package[]> {
  return withSalon(salonId, (client) =>
    many<Package>(
      client,
      `select p.id, p.name_ar, p.name_en, p.price,
              coalesce((select string_agg(s.name_ar, ' + ') from salon.package_items pi join salon.services s on s.id = pi.service_id where pi.package_id = p.id), '') as services
         from salon.packages p where p.active order by p.sort_order`,
      [],
    ),
  );
}

/** The day, with the resources each booking holds, so a room cannot be double-booked unseen. */
export async function dayBoard(salonId: string, start: string, end: string): Promise<ResourceBooking[]> {
  return withSalon(salonId, async (client) => {
    const bookings = await many<Booking>(
      client,
      `select b.id, b.starts_at, b.ends_at, b.status, b.price, b.notes, b.client_id, b.staff_id, b.service_id,
              c.name as client_name, c.phone as client_phone, coalesce(st.name, '') as staff_name,
              s.name_ar as service_ar, s.name_en as service_en
         from salon.bookings b
         join salon.clients c on c.id = b.client_id
         join salon.services s on s.id = b.service_id
         left join salon.staff st on st.id = b.staff_id
        where b.starts_at >= $1::timestamptz and b.starts_at < $2::timestamptz
        order by b.starts_at`,
      [start, end],
    );
    const links = await many<{ booking_id: string; id: string; kind: string; name: string; color: string }>(
      client,
      `select br.booking_id, r.id, r.kind, r.name, r.color
         from salon.booking_resources br join salon.resources r on r.id = br.resource_id`,
      [],
    );
    return bookings.map((booking) => ({ ...booking, resources: links.filter((link) => link.booking_id === booking.id) }));
  });
}

/**
 * Utilisation for one day: booked minutes over the minutes the salon was open.
 * The open window comes from the branch's own hours, so a six-hour Sunday does
 * not read like a twelve-hour Thursday.
 */
export async function utilisation(salonId: string, day: { start: string; end: string }) {
  return withSalon(salonId, async (client) => {
    const branch = await one<{ open_time: string; close_time: string }>(
      client,
      'select open_time::text, close_time::text from salon.branches where salon_id = $1 order by is_default desc limit 1',
      [salonId],
    );
    const minutes = (value: string): number => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
    const openMinutes = branch ? Math.max(1, minutes(branch.close_time) - minutes(branch.open_time)) : 720;
    const rows = await many<{ id: string; kind: string; name: string; minutes: string; bookings: number }>(
      client,
      `select r.id, r.kind, r.name,
              coalesce(sum(extract(epoch from (b.ends_at - b.starts_at)) / 60), 0) as minutes,
              count(b.id)::int as bookings
         from salon.resources r
         left join salon.booking_resources br on br.resource_id = r.id
         left join salon.bookings b on b.id = br.booking_id
              and b.starts_at >= $1::timestamptz and b.starts_at < $2::timestamptz
              and b.status not in ('canceled', 'canceled_after_start', 'no_show')
        where r.active
        group by r.id, r.kind, r.name
        order by r.kind, r.name`,
      [day.start, day.end],
    );
    return {
      openMinutes,
      window: branch ? { from: branch.open_time.slice(0, 5), to: branch.close_time.slice(0, 5) } : { from: '10:00', to: '22:00' },
      rows: rows.map((row) => ({
        ...row,
        percent: Math.min(100, Math.round((Number(row.minutes) / openMinutes) * 100)),
      })),
    };
  });
}

export type Tenant = {
  id: string; slug: string; name: string; phone: string; subscription_state: string;
  subscription_price: string; subscription_renews_on: string | null; created_at: string; staff_count: number;
};

/** The platform's salon list. It reads the registry and counts, never a salon's books. */
export async function listTenants(): Promise<Tenant[]> {
  return withPlatform(async (client) =>
    many<Tenant>(
      client,
      `select s.id, s.slug, s.name, s.phone, s.subscription_state, s.subscription_price, s.subscription_renews_on, s.created_at,
              salon.platform_tenant_staff(s.id) as staff_count
         from salon.salons s order by s.created_at`,
      [],
    ),
  );
}

export async function tenantClientCount(salonId: string): Promise<number> {
  return withPlatform(async (client) => {
    const row = await one<{ n: number }>(client, 'select salon.platform_tenant_count($1) as n', [salonId]);
    return row?.n ?? 0;
  });
}

export type Resource = { id: string; kind: string; name: string; staff_id: string | null; active: boolean; color: string };
export type ResourceBooking = Booking & { resources: Array<{ id: string; kind: string; name: string; color: string }> };
export type Package = { id: string; name_ar: string; name_en: string; price: string; services: string };

export async function listResources(salonId: string): Promise<Resource[]> {
  return withSalon(salonId, (client) =>
    many<Resource>(client, 'select id, kind, name, staff_id, active, color from salon.resources where active order by kind, sort_order, name', []),
  );
}

export async function listPackages(salonId: string): Promise<Package[]> {
  return withSalon(salonId, (client) =>
    many<Package>(
      client,
      `select p.id, p.name_ar, p.name_en, p.price,
              coalesce((select string_agg(s.name_ar, ' + ') from salon.package_items pi join salon.services s on s.id = pi.service_id where pi.package_id = p.id), '') as services
         from salon.packages p where p.active order by p.sort_order`,
      [],
    ),
  );
}

/** The day, with the resources each booking holds, so a room cannot be double-booked unseen. */
export async function dayBoard(salonId: string, start: string, end: string): Promise<ResourceBooking[]> {
  return withSalon(salonId, async (client) => {
    const bookings = await many<Booking>(
      client,
      `select b.id, b.starts_at, b.ends_at, b.status, b.price, b.notes, b.client_id, b.staff_id, b.service_id,
              c.name as client_name, c.phone as client_phone, coalesce(st.name, '') as staff_name,
              s.name_ar as service_ar, s.name_en as service_en
         from salon.bookings b
         join salon.clients c on c.id = b.client_id
         join salon.services s on s.id = b.service_id
         left join salon.staff st on st.id = b.staff_id
        where b.starts_at >= $1::timestamptz and b.starts_at < $2::timestamptz
        order by b.starts_at`,
      [start, end],
    );
    const links = await many<{ booking_id: string; id: string; kind: string; name: string; color: string }>(
      client,
      `select br.booking_id, r.id, r.kind, r.name, r.color
         from salon.booking_resources br join salon.resources r on r.id = br.resource_id`,
      [],
    );
    return bookings.map((booking) => ({ ...booking, resources: links.filter((link) => link.booking_id === booking.id) }));
  });
}

/** How much of each resource was sold in a period, against the hours it was open. */
export async function utilisation(salonId: string, from: string, to: string) {
  return withSalon(salonId, async (client) => {
    const branch = await one<{ open_time: string; close_time: string }>(client, 'select open_time::text, close_time::text from salon.branches where salon_id = $1 order by is_default desc limit 1', [salonId]);
    const openHours = branch ? Math.max(1, (Number(branch.close_time.slice(0, 2)) + Number(branch.close_time.slice(3, 5)) / 60) - (Number(branch.open_time.slice(0, 2)) + Number(branch.open_time.slice(3, 5)) / 60)) : 12;
    const rows = await many<{ id: string; kind: string; name: string; minutes: string; bookings: number }>(
      client,
      `select r.id, r.kind, r.name,
              coalesce(sum(extract(epoch from (b.ends_at - b.starts_at)) / 60), 0) as minutes,
              count(b.id)::int as bookings
         from salon.resources r
         left join salon.booking_resources br on br.resource_id = r.id
         left join salon.bookings b on b.id = br.booking_id
              and b.starts_at >= $1::timestamptz and b.starts_at < $2::timestamptz
              and b.status not in ('canceled', 'canceled_after_start', 'no_show')
        where r.active
        group by r.id, r.kind, r.name
        order by r.kind, r.name`,
      [from, to],
    );
    const days = Math.max(1, Math.round((new Date(to).getTime() - new Date(from).getTime()) / 86400000));
    return rows.map((row) => ({ ...row, percent: Math.min(100, Math.round((Number(row.minutes) / (openHours * 60 * days)) * 100)) }));
  });
}
