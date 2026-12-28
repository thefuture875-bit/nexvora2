import Link from 'next/link';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import Shell from '@/components/salon/Shell';
import { currentUser } from '@/lib/salon/auth';
import { saveClientAction } from '@/lib/salon/actions';
import { clientDetail, getSalon } from '@/lib/salon/repo';
import { formatDate, formatMoney, formatTime, LANG_COOKIE, parseLang, t } from '@/lib/salon/i18n';

export const dynamic = 'force-dynamic';

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser();
  if (!user) redirect('/salon/login');
  if (!user.salonId) redirect('/salon/salons');
  const jar = await cookies();
  const lang = parseLang(jar.get(LANG_COOKIE)?.value);
  const [context, data] = await Promise.all([getSalon(user.salonId), clientDetail(user.salonId, id)]);
  if (!data) notFound();
  const { client, invoices } = data;

  return (
    <Shell user={user} lang={lang} salonName={context?.salon.name ?? ''} active="clients">
      <div className="topbar">
        <Link className="btn sm" href="/salon/clients">‹ {t(lang, 'clients')}</Link>
        <h1>{client.name}</h1>
        <span className="pill"><span className="num">{client.phone}</span></span>
        <span className="pill"><span className="num">{client.visits}</span> {t(lang, 'visits')}</span>
        <span className="pill ok"><span className="num">{formatMoney(client.spent, lang)}</span></span>
      </div>
      <div className="grid g2">
        <section className="panel">
          <div className="panel-head"><h2>{t(lang, 'editClient')}</h2></div>
          <form action={saveClientAction} className="panel-body">
            <input type="hidden" name="id" value={client.id} />
            <div className="grid g2">
              <div className="field"><label>{t(lang, 'client')}</label><input name="name" defaultValue={client.name} required /></div>
              <div className="field"><label>{t(lang, 'phone')}</label><input name="phone" defaultValue={client.phone} dir="ltr" required /></div>
              <div className="field"><label>{t(lang, 'birthDate')}</label><input name="birthDate" type="date" defaultValue={client.birth_date ?? ''} /></div>
              <div className="field"><label>{t(lang, 'notes')}</label><input name="notes" defaultValue={client.notes} /></div>
            </div>
            <button className="btn primary" type="submit" style={{ marginTop: 12 }}>{t(lang, 'save')}</button>
          </form>
        </section>
        <section className="panel">
          <div className="panel-head"><h2>{t(lang, 'visitHistory')}</h2></div>
          <div className="panel-body" style={{ padding: 0 }}>
            {invoices.length === 0 ? <div className="empty">{t(lang, 'noVisits')}</div> : (
              <table className="tbl">
                <thead><tr><th>#</th><th>{t(lang, 'date')}</th><th>{t(lang, 'item')}</th><th>{t(lang, 'total')}</th></tr></thead>
                <tbody>
                  {invoices.map((invoice) => (
                    <tr key={invoice.id}>
                      <td><Link href={`/salon/pos/receipt/${invoice.id}`}><span className="num">#{invoice.number}</span></Link></td>
                      <td><span className="num">{formatDate(invoice.created_at, lang)}</span> · <span className="num">{formatTime(invoice.created_at, lang)}</span></td>
                      <td style={{ color: '#6b7a76' }}>{invoice.items}</td>
                      <td><span className="num">{formatMoney(invoice.total, lang)}</span></td>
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
