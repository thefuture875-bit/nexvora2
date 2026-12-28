import { currentUser } from '@/lib/salon/auth';
import { one, withSalon } from '@/lib/salon/db';

export const dynamic = 'force-dynamic';

/** Temporary: runs each reports query on its own and says which one fails, and why. */
export async function GET(request: Request): Promise<Response> {
  const user = await currentUser();
  if (!user?.salonId) return new Response('unauthorized', { status: 401 });
  const url = new URL(request.url);
  const from = url.searchParams.get('from') ?? '2026-11-29';
  const to = url.searchParams.get('to') ?? '2026-12-29';
  const steps: Array<{ step: string; ok: boolean; error?: string; sample?: unknown }> = [];

  const run = async (step: string, sql: string, values: unknown[]) => {
    try {
      const row = await withSalon(user.salonId as string, (client) => one<Record<string, unknown>>(client, sql, values));
      steps.push({ step, ok: true, sample: row });
    } catch (error) {
      steps.push({ step, ok: false, error: error instanceof Error ? error.message : String(error) });
    }
  };

  await run('simple', 'select count(*)::int as n from salon.invoices where created_at >= $1::timestamptz and created_at < $2::timestamptz', [`${from}T00:00:00.000Z`, `${to}T00:00:00.000Z`]);
  await run('totals', `with period as (
      select * from salon.invoices
       where created_at >= $1::timestamptz and created_at < $2::timestamptz and status <> 'void'
         and ($3::text is null or payment_method = $3::text)
         and ($4::uuid is null or exists (select 1 from salon.invoice_items it where it.invoice_id = salon.invoices.id
                                  and ($4::uuid is null or it.ref_id = $4::uuid) and ($5::uuid is null or it.staff_id = $5::uuid)))
     )
     select coalesce(sum(total), 0) as sales,
            (select coalesce(sum(r.amount), 0) from salon.refunds r join period p on p.id = r.invoice_id) as refunds,
            (select count(*)::int from period) as count,
            (select count(*)::int from salon.invoice_items it join period p on p.id = it.invoice_id where it.kind = 'service') as services
     from period`, [`${from}T00:00:00.000Z`, `${to}T00:00:00.000Z`, null, null, null]);
  await run('byBarber', `select st.name, coalesce(sum(it.line_total), 0) as total, count(*)::int as count
       from salon.invoice_items it join salon.invoices i on i.id = it.invoice_id join salon.staff st on st.id = it.staff_id
      where i.created_at >= $1::timestamptz and i.created_at < $2::timestamptz and i.status <> 'void' and it.kind = 'service'
        and ($3::uuid is null or st.id = $3::uuid)
      group by st.name order by total desc`, [`${from}T00:00:00.000Z`, `${to}T00:00:00.000Z`, null]);
  await run('byService', `select it.name_ar as name, coalesce(sum(it.line_total), 0) as total, sum(it.qty)::int as count
       from salon.invoice_items it join salon.invoices i on i.id = it.invoice_id
      where i.created_at >= $1::timestamptz and i.created_at < $2::timestamptz and i.status <> 'void'
        and ($3::uuid is null or it.ref_id = $3::uuid)
      group by it.name_ar order by total desc limit 12`, [`${from}T00:00:00.000Z`, `${to}T00:00:00.000Z`, null]);
  await run('byPayment', `select payment_method as method, coalesce(sum(total), 0) as total, count(*)::int as count
       from salon.invoices where created_at >= $1::timestamptz and created_at < $2::timestamptz and status <> 'void'
      group by payment_method order by total desc`, [`${from}T00:00:00.000Z`, `${to}T00:00:00.000Z`]);

  return Response.json({ steps });
}
