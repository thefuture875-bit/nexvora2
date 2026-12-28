import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Shell from '@/components/salon/Shell';
import { currentUser } from '@/lib/salon/auth';
import { getSalon, listServices, listStaff, report } from '@/lib/salon/repo';
import { cairoDay, dayRange, formatMoney, LANG_COOKIE, parseLang, t } from '@/lib/salon/i18n';

export const dynamic = 'force-dynamic';

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; staff?: string; service?: string; method?: string }> }) {
  const params = await searchParams;
  const user = await currentUser();
  if (!user) redirect('/salon/login');
  if (!user.salonId) redirect('/salon/salons');
  const jar = await cookies();
  const lang = parseLang(jar.get(LANG_COOKIE)?.value);
  const today = cairoDay();
  const from = params.from ?? new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
  const to = params.to ?? today;
  const bad = from > to;
  const [context, staff, services] = await Promise.all([getSalon(user.salonId), listStaff(user.salonId), listServices(user.salonId)]);
  let data: Awaited<ReturnType<typeof report>> | null = null;
  let fault = '';
  if (!bad) {
    try {
      data = await report(user.salonId, dayRange(from).start, dayRange(to).end, params.staff ?? '', params.service ?? '', params.method ?? '');
    } catch (error) {
      fault = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    }
  }
  const money = (value: string | number) => <span className="num">{formatMoney(value, lang)}</span>;
  const exportUrl = `/salon/reports/export?from=${from}&to=${to}&staff=${params.staff ?? ''}&service=${params.service ?? ''}&method=${params.method ?? ''}`;

  return (
    <Shell user={user} lang={lang} salonName={context?.salon.name ?? ''} active="reports">
      <div className="topbar"><h1>{t(lang, 'reports')}</h1><span className="spacer" /><a className="btn" href={exportUrl}>{t(lang, 'exportCsv')}</a></div>
      <form method="get" action="/salon/reports" className="panel" style={{ marginBottom: 16 }}>
        <div className="panel-body row">
          <div className="field"><label>{t(lang, 'from')}</label><input name="from" type="date" defaultValue={from} /></div>
          <div className="field"><label>{t(lang, 'to')}</label><input name="to" type="date" defaultValue={to} /></div>
          <div className="field"><label>{t(lang, 'barber')}</label><select name="staff" defaultValue={params.staff ?? ''}><option value="">{t(lang, 'all')}</option>{staff.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></div>
          <div className="field"><label>{t(lang, 'service')}</label><select name="service" defaultValue={params.service ?? ''}><option value="">{t(lang, 'all')}</option>{services.map((service) => <option key={service.id} value={service.id}>{lang === 'ar' ? service.name_ar : service.name_en}</option>)}</select></div>
          <div className="field"><label>{t(lang, 'paymentMethod')}</label><select name="method" defaultValue={params.method ?? ''}><option value="">{t(lang, 'all')}</option><option value="cash">{t(lang, 'cash')}</option><option value="card">{t(lang, 'card')}</option><option value="wallet">{t(lang, 'wallet')}</option></select></div>
          <button className="btn primary" type="submit">{t(lang, 'generate')}</button>
        </div>
      </form>
      {bad ? <div className="alert err">{t(lang, 'badRange')}</div> : null}
      {fault ? <div className="alert err" dir="ltr">{fault}</div> : null}
      {!bad && data && Number(data.totals?.count ?? 0) === 0 ? <div className="alert warn">{t(lang, 'noReportData')}</div> : null}
      {data ? (
        <>
          <div className="grid g4" style={{ marginBottom: 16 }}>
            <div className="panel kpi"><div className="label">{t(lang, 'totalSales')}</div><div className="value">{money(data.totals?.sales ?? '0')}</div><div className="hint">{data.totals?.count} {t(lang, 'invoiceCount')}</div></div>
            <div className="panel kpi"><div className="label">{t(lang, 'totalRefunds')}</div><div className="value">{money(data.totals?.refunds ?? '0')}</div></div>
            <div className="panel kpi"><div className="label">{t(lang, 'netSales')}</div><div className="value">{money(Number(data.totals?.sales ?? 0) - Number(data.totals?.refunds ?? 0))}</div></div>
            <div className="panel kpi"><div className="label">{t(lang, 'servicesDone')}</div><div className="value"><span className="num">{data.totals?.services ?? 0}</span></div></div>
          </div>
          <div className="grid g3">
            {[{ title: t(lang, 'byRevenue'), rows: data.byRevenue }, { title: t(lang, 'byBarber'), rows: data.byBarber }, { title: t(lang, 'byService'), rows: data.byService }, { title: t(lang, 'byPayment'), rows: data.byPayment }].map((block) => (
              <section className="panel" key={block.title}>
                <div className="panel-head"><h2>{block.title}</h2></div>
                <div className="panel-body" style={{ padding: 0 }}>
                  <table className="tbl">
                    <tbody>
                      {block.rows.map((row, index) => (
                        <tr key={index}><td>{'name' in row ? row.name : 'method' in row ? row.method : t(lang, `rev_${(row as { category: string }).category}`)}</td><td><span className="num">{row.count}</span></td><td style={{ textAlign: 'end' }}>{money(row.total)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ))}
          </div>
        </>
      ) : null}
    </Shell>
  );
}
