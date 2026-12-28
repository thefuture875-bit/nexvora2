import { currentUser } from '@/lib/salon/auth';
import { report } from '@/lib/salon/repo';
import { dayRange } from '@/lib/salon/i18n';

export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  const user = await currentUser();
  if (!user?.salonId) return new Response('unauthorized', { status: 401 });
  const url = new URL(request.url);
  const from = url.searchParams.get('from') ?? new Date().toISOString().slice(0, 10);
  const to = url.searchParams.get('to') ?? from;
  const data = await report(user.salonId, dayRange(from).start, dayRange(to).end, url.searchParams.get('staff') ?? '', url.searchParams.get('service') ?? '', url.searchParams.get('method') ?? '');
  const lines = ['section,name,count,total'];
  for (const row of data.byBarber) lines.push(`barber,"${row.name}",${row.count},${row.total}`);
  for (const row of data.byService) lines.push(`service,"${row.name}",${row.count},${row.total}`);
  for (const row of data.byPayment) lines.push(`payment,"${row.method}",${row.count},${row.total}`);
  lines.push(`totals,,${data.totals?.count ?? 0},${data.totals?.sales ?? 0}`);
  return new Response(`\ufeff${lines.join('\n')}`, {
    headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="salon-report-${from}-${to}.csv"` },
  });
}
