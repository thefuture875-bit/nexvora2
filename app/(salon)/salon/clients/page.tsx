import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Shell from '@/components/salon/Shell';
import { currentUser } from '@/lib/salon/auth';
import { saveClientAction } from '@/lib/salon/actions';
import { getSalon, listClients } from '@/lib/salon/repo';
import { formatDate, formatMoney, LANG_COOKIE, parseLang, t } from '@/lib/salon/i18n';

export const dynamic = 'force-dynamic';

export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ q?: string; e?: string }> }) {
  const params = await searchParams;
  const user = await currentUser();
  if (!user) redirect('/salon/login');
  if (!user.salonId) redirect('/salon/salons');
  const jar = await cookies();
  const lang = parseLang(jar.get(LANG_COOKIE)?.value);
  const [context, clients] = await Promise.all([getSalon(user.salonId), listClients(user.salonId, params.q ?? '')]);

  return (
    <Shell user={user} lang={lang} salonName={context?.salon.name ?? ''} active="clients">
      <div className="topbar">
        <h1>{t(lang, 'clients')}</h1>
        <form method="get" action="/salon/clients" className="row" style={{ gap: 6 }}>
          <input name="q" defaultValue={params.q ?? ''} placeholder={t(lang, 'searchClient')} style={{ minWidth: 240 }} />
          <button className="btn sm" type="submit">{t(lang, 'search')}</button>
        </form>
        <span className="spacer" />
        <span className="pill"><span className="num">{clients.length}</span></span>
      </div>
      {params.e ? <div className="alert err">{t(lang, params.e)}</div> : null}

      <details className="panel" style={{ marginBottom: 16 }}>
        <summary style={{ padding: '14px 18px' }}>{t(lang, 'addClient')}</summary>
        <form action={saveClientAction} className="panel-body">
          <div className="grid g4">
            <div className="field"><label>{t(lang, 'client')}</label><input name="name" required /></div>
            <div className="field"><label>{t(lang, 'phone')}</label><input name="phone" dir="ltr" placeholder="01xxxxxxxxx" required /></div>
            <div className="field"><label>{t(lang, 'birthDate')}</label><input name="birthDate" type="date" /></div>
            <div className="field"><label>{t(lang, 'notes')}</label><input name="notes" /></div>
            <div className="field"><button className="btn primary" type="submit">{t(lang, 'save')}</button></div>
          </div>
        </form>
      </details>

      <section className="panel">
        <div className="panel-body" style={{ padding: 0 }}>
          {clients.length === 0 ? <div className="empty">{t(lang, 'noClients')}</div> : (
            <table className="tbl">
              <thead><tr><th>{t(lang, 'client')}</th><th>{t(lang, 'phone')}</th><th>{t(lang, 'visits')}</th><th>{t(lang, 'totalSpent')}</th><th>{t(lang, 'lastVisit')}</th><th>{t(lang, 'notes')}</th></tr></thead>
              <tbody>
                {clients.map((client) => (
                  <tr key={client.id}>
                    <td><Link href={`/salon/clients/${client.id}`} style={{ fontWeight: 500 }}>{client.name}</Link></td>
                    <td><span className="num">{client.phone}</span></td>
                    <td><span className="num">{client.visits}</span></td>
                    <td><span className="num">{formatMoney(client.spent, lang)}</span></td>
                    <td>{client.last_visit ? formatDate(client.last_visit, lang) : '—'}</td>
                    <td style={{ color: '#6b7a76', maxWidth: 260 }}>{client.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </Shell>
  );
}
