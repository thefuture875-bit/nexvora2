import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Shell from '@/components/salon/Shell';
import { currentUser } from '@/lib/salon/auth';
import { dashboard, getSalon, openShift } from '@/lib/salon/repo';
import { cairoDay, dayRange, formatDate, formatMoney, formatTime, LANG_COOKIE, parseLang, t } from '@/lib/salon/i18n';

export const dynamic = 'force-dynamic';

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const params = await searchParams;
  const user = await currentUser();
  if (!user) redirect('/salon/login');
  if (!user.salonId) redirect('/salon/salons');
  const jar = await cookies();
  const lang = parseLang(jar.get(LANG_COOKIE)?.value);
  const day = cairoDay();
  const { start, end } = dayRange(day);
  const [data, context, shift] = await Promise.all([dashboard(user.salonId, start, end), getSalon(user.salonId), openShift(user.salonId)]);
  const money = (value: string | number) => <span className="num">{formatMoney(value, lang)}</span>;

  return (
    <Shell user={user} lang={lang} salonName={context?.salon.name ?? ''} active="dashboard">
      <div className="topbar">
        <h1>{t(lang, 'dashboard')}</h1>
        <span className="pill">{formatDate(new Date(), lang)}</span>
        <span className={shift ? 'pill ok' : 'pill warn'}>{shift ? t(lang, 'openDrawer') : t(lang, 'drawerClosed')}</span>
        <span className="spacer" />
        <Link className="btn primary" href="/salon/pos">{t(lang, 'goPos')}</Link>
        <Link className="btn" href="/salon/bookings">{t(lang, 'goBookings')}</Link>
      </div>

      {params.e ? <div className="alert err">{t(lang, params.e)}</div> : null}

      <div className="grid g4" style={{ marginBottom: 18 }}>
        <div className="panel kpi"><div className="label">{t(lang, 'todaySales')}</div><div className="value">{money(data.sales)}</div><div className="hint">{data.invoices} {t(lang, 'invoiceCount')}</div></div>
        <div className="panel kpi"><div className="label">{t(lang, 'todayBookings')}</div><div className="value"><span className="num">{data.bookings}</span></div><div className="hint">{data.waiting} {t(lang, 'waiting') || 'في الانتظار'}</div></div>
        <div className="panel kpi"><div className="label">{t(lang, 'shift')}</div><div className="value"><span className="num">{shift ? formatMoney(shift.opening_float, lang) : '—'}</span></div><div className="hint">{shift ? `${t(lang, 'openShift')} · ${formatTime(shift.opened_at, lang)}` : t(lang, 'noOpenShift')}</div></div>
        <div className="panel kpi"><div className="label">{t(lang, 'staff')}</div><div className="value"><span className="num">{context ? '' : ''}</span></div><div className="hint">{context?.branch.name}</div></div>
      </div>

      <div className="grid g2">
        <section className="panel">
          <div className="panel-head"><h2>{t(lang, 'upcoming')}</h2></div>
          <div className="panel-body" style={{ padding: 0 }}>
            {data.upcoming.length === 0 ? <div className="empty">{t(lang, 'noUpcoming')}</div> : (
              <table className="tbl">
                <thead><tr><th>{t(lang, 'time')}</th><th>{t(lang, 'client')}</th><th>{t(lang, 'service')}</th><th>{t(lang, 'barber')}</th></tr></thead>
                <tbody>
                  {data.upcoming.map((booking) => (
                    <tr key={booking.id}>
                      <td><span className="num">{formatTime(booking.starts_at, lang)}</span></td>
                      <td>{booking.client_name}</td>
                      <td>{lang === 'ar' ? booking.service_ar : booking.service_en}</td>
                      <td>{booking.staff_name}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
        <section className="panel">
          <div className="panel-head"><h2>{t(lang, 'invoices')}</h2></div>
          <div className="panel-body" style={{ padding: 0 }}>
            {data.recent.length === 0 ? <div className="empty">{t(lang, 'noInvoices')}</div> : (
              <table className="tbl">
                <thead><tr><th>{t(lang, 'invoiceNumber')}</th><th>{t(lang, 'client')}</th><th>{t(lang, 'total')}</th><th>{t(lang, 'time')}</th></tr></thead>
                <tbody>
                  {data.recent.map((invoice) => (
                    <tr key={invoice.id}>
                      <td><Link href={`/salon/pos/receipt/${invoice.id}`}><span className="num">#{invoice.number}</span></Link></td>
                      <td>{invoice.client_name}</td>
                      <td>{money(invoice.total)}</td>
                      <td><span className="num">{formatTime(invoice.created_at, lang)}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>
    </Shell>
  );
}
