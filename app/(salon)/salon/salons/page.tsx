import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Shell from '@/components/salon/Shell';
import { currentUser } from '@/lib/salon/auth';
import { createSalonAction, setSubscriptionAction } from '@/lib/salon/actions';
import { listTenants } from '@/lib/salon/repo';
import { formatDate, formatMoney, LANG_COOKIE, parseLang, t } from '@/lib/salon/i18n';

export const dynamic = 'force-dynamic';

export default async function SalonsPage({ searchParams }: { searchParams: Promise<{ e?: string; saved?: string }> }) {
  const params = await searchParams;
  const user = await currentUser();
  if (!user) redirect('/salon/login');
  if (user.role !== 'platform') redirect('/salon');
  const jar = await cookies();
  const lang = parseLang(jar.get(LANG_COOKIE)?.value);
  const tenants = await listTenants();

  return (
    <Shell user={user} lang={lang} salonName="NEXVORA" active="salons">
      <div className="topbar"><h1>{t(lang, 'salons')}</h1><span className="spacer" /><span className="pill"><span className="num">{tenants.length}</span></span></div>
      {params.e ? <div className="alert err">{t(lang, params.e)}</div> : null}
      {params.saved ? <div className="alert ok">{t(lang, 'salonCreated')}</div> : null}

      <section className="panel" style={{ marginBottom: 16 }}>
        <div className="panel-head"><h2>{t(lang, 'salons')}</h2></div>
        <div className="panel-body" style={{ padding: 0 }}>
          <table className="tbl">
            <thead><tr><th>{t(lang, 'salonName')}</th><th>{t(lang, 'phone')}</th><th>{t(lang, 'staff')}</th><th>{t(lang, 'subscriptionState')}</th><th>{t(lang, 'subscriptionPrice')}</th><th>{t(lang, 'renewsOn')}</th><th /></tr></thead>
            <tbody>
              {tenants.map((tenant) => (
                <tr key={tenant.id}>
                  <td><strong>{tenant.name}</strong><div style={{ fontSize: '.75rem', color: '#6b7a76' }}>{tenant.slug}</div></td>
                  <td><span className="num">{tenant.phone}</span></td>
                  <td><span className="num">{tenant.staff_count}</span></td>
                  <td><span className={`tag ${tenant.subscription_state === 'active' ? 'done' : tenant.subscription_state === 'suspended' ? 'bad' : 'wait'}`}>{t(lang, `sub_${tenant.subscription_state}`)}</span></td>
                  <td><span className="num">{formatMoney(tenant.subscription_price, lang)}</span></td>
                  <td>{tenant.subscription_renews_on ? formatDate(tenant.subscription_renews_on, lang) : '—'}</td>
                  <td>
                    <form action={setSubscriptionAction} className="row" style={{ gap: 4 }}>
                      <input type="hidden" name="salonId" value={tenant.id} />
                      <select name="state" defaultValue={tenant.subscription_state} style={{ maxWidth: 120 }}>
                        <option value="trial">{t(lang, 'sub_trial')}</option><option value="active">{t(lang, 'sub_active')}</option>
                        <option value="grace">{t(lang, 'sub_grace')}</option><option value="suspended">{t(lang, 'sub_suspended')}</option>
                      </select>
                      <button className="btn sm" type="submit">{t(lang, 'save')}</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <details className="panel">
        <summary style={{ padding: '14px 18px' }}>{t(lang, 'addSalon')}</summary>
        <form action={createSalonAction} className="panel-body">
          <div className="grid g3">
            <div className="field"><label>{t(lang, 'salonName')}</label><input name="name" required /></div>
            <div className="field"><label>slug</label><input name="slug" dir="ltr" placeholder="my-salon" required /></div>
            <div className="field"><label>{t(lang, 'phone')}</label><input name="phone" dir="ltr" /></div>
            <div className="field" style={{ gridColumn: '1 / -1' }}><label>{t(lang, 'address')}</label><input name="address" /></div>
            <div className="field"><label>{t(lang, 'ownerAccount')}</label><input name="ownerUsername" dir="ltr" required /></div>
            <div className="field"><label>{t(lang, 'password')}</label><input name="ownerPassword" type="password" minLength={8} required dir="ltr" /></div>
            <div className="field"><label>{t(lang, 'subscriptionState')}</label><select name="state"><option value="trial">{t(lang, 'sub_trial')}</option><option value="active">{t(lang, 'sub_active')}</option></select></div>
            <div className="field"><button className="btn primary" type="submit">{t(lang, 'createSalon')}</button></div>
          </div>
        </form>
      </details>
    </Shell>
  );
}
