import Link from 'next/link';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import Shell from '@/components/salon/Shell';
import { currentUser } from '@/lib/salon/auth';
import { saveClientAction, saveLookAction } from '@/lib/salon/actions';
import { clientDetail, clientLooks, getSalon } from '@/lib/salon/repo';
import { formatDate, formatMoney, formatTime, LANG_COOKIE, parseLang, t } from '@/lib/salon/i18n';

export const dynamic = 'force-dynamic';

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser();
  if (!user) redirect('/salon/login');
  if (!user.salonId) redirect('/salon/salons');
  const jar = await cookies();
  const lang = parseLang(jar.get(LANG_COOKIE)?.value);
  const [context, data, looks] = await Promise.all([getSalon(user.salonId), clientDetail(user.salonId, id), clientLooks(user.salonId, id)]);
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

      <section className="panel" style={{ marginTop: 16 }}>
        <div className="panel-head"><h2>{t(lang, 'lookFile')}</h2><span style={{ flex: 1 }} /><span className="pill"><span className="num">{looks.length}</span></span></div>
        <div className="panel-body">
          {looks.length === 0 ? <div className="empty">{t(lang, 'noLooks')}</div> : (
            <div className="grid g3">
              {looks.map((look) => (
                <div key={look.id} style={{ border: '1px solid var(--s-line)', borderRadius: 12, overflow: 'hidden' }}>
                  {look.photo_url ? <img src={look.photo_url} alt="" style={{ width: '100%', height: 140, objectFit: 'cover' }} /> : null}
                  <div style={{ padding: 10 }}>
                    <div style={{ fontWeight: 600, fontSize: '.9rem' }}>{look.title}</div>
                    <div style={{ fontSize: '.78rem', color: '#6b7a76' }}>{look.service_ar ?? ''} · {formatDate(look.created_at, lang)}</div>
                    {look.notes ? <div style={{ fontSize: '.8rem', marginTop: 4 }}>{look.notes}</div> : null}
                  </div>
                </div>
              ))}
            </div>
          )}
          <form action={saveLookAction} className="row" style={{ marginTop: 14, gap: 8 }}>
            <input type="hidden" name="clientId" value={client.id} />
            <div className="field" style={{ flex: 1 }}><label>{t(lang, 'lookTitle')}</label><input name="title" required /></div>
            <div className="field" style={{ flex: 1 }}><label>{t(lang, 'notes')}</label><input name="notes" /></div>
            <div className="field" style={{ flex: 1 }}><label>{t(lang, 'photoUrl')}</label><input name="photo" dir="ltr" placeholder="https://" /></div>
            <button className="btn primary" type="submit">{t(lang, 'save')}</button>
          </form>
        </div>
      </section>
    </Shell>
  );
}
