import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Shell from '@/components/salon/Shell';
import { currentUser } from '@/lib/salon/auth';
import { saveSettingsAction } from '@/lib/salon/actions';
import { getSalon } from '@/lib/salon/repo';
import { LANG_COOKIE, parseLang, t } from '@/lib/salon/i18n';

export const dynamic = 'force-dynamic';

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ e?: string; saved?: string }> }) {
  const params = await searchParams;
  const user = await currentUser();
  if (!user) redirect('/salon/login');
  if (!user.salonId) redirect('/salon/salons');
  const jar = await cookies();
  const lang = parseLang(jar.get(LANG_COOKIE)?.value);
  const context = await getSalon(user.salonId);
  if (!context) redirect('/salon/login');
  const { salon, branch } = context;
  const readOnly = user.role === 'reception';

  return (
    <Shell user={user} lang={lang} salonName={salon.name} active="settings">
      <div className="topbar"><h1>{t(lang, 'settings')}</h1><span className="spacer" /><span className={`pill ${salon.subscription_state === 'active' ? 'ok' : 'warn'}`}>{t(lang, `sub_${salon.subscription_state}`)} · <span className="num">{salon.subscription_price}</span></span></div>
      {params.e ? <div className="alert err">{t(lang, params.e)}</div> : null}
      {params.saved ? <div className="alert ok">{t(lang, 'saved')}</div> : null}
      <form action={saveSettingsAction} className="grid g2">
        <section className="panel">
          <div className="panel-head"><h2>{t(lang, 'salonName')}</h2></div>
          <div className="panel-body grid g2">
            <div className="field"><label>{t(lang, 'salonName')}</label><input name="name" defaultValue={salon.name} disabled={readOnly || user.role !== 'owner'} /></div>
            <div className="field"><label>{t(lang, 'phone')}</label><input name="phone" defaultValue={salon.phone} dir="ltr" disabled={readOnly || user.role !== 'owner'} /></div>
            <div className="field" style={{ gridColumn: '1 / -1' }}><label>{t(lang, 'address')}</label><input name="address" defaultValue={salon.address} disabled={readOnly || user.role !== 'owner'} /></div>
            <div className="field"><label>{t(lang, 'branchCode')}</label><input name="branchCode" defaultValue={branch.code} required disabled={readOnly} /></div>
            <div className="field"><label>{t(lang, 'branchName')}</label><input defaultValue={branch.name} disabled /></div>
            <div className="field"><label>{t(lang, 'openTime')}</label><input name="openTime" type="time" defaultValue={branch.open_time.slice(0, 5)} disabled={readOnly} /></div>
            <div className="field"><label>{t(lang, 'closeTime')}</label><input name="closeTime" type="time" defaultValue={branch.close_time.slice(0, 5)} disabled={readOnly} /></div>
          </div>
        </section>
        <section className="panel">
          <div className="panel-head"><h2>{t(lang, 'taxEnabled')}</h2></div>
          <div className="panel-body grid g2">
            <div className="field"><label>{t(lang, 'taxEnabled')}</label>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" name="taxEnabled" defaultChecked={salon.tax_enabled} style={{ width: 'auto' }} disabled={readOnly} />{salon.tax_enabled ? 'ON' : 'OFF'}</label>
            </div>
            <div className="field"><label>{t(lang, 'taxRate')}</label><input name="taxRate" defaultValue={Number(salon.tax_rate)} inputMode="decimal" disabled={readOnly} /></div>
            <div className="field"><label>{t(lang, 'discountLimitSetting')}</label><input name="discountLimit" defaultValue={Number(salon.discount_limit_percent)} inputMode="decimal" disabled={readOnly} /></div>
            <div className="field"><label>{t(lang, 'printerName')}</label><input name="printer" defaultValue={salon.printer_name} dir="ltr" disabled={readOnly} /></div>
            <div className="field"><label>{t(lang, 'paperSize')}</label><select name="paper" defaultValue={salon.paper_size} disabled={readOnly}><option value="80mm">80mm</option><option value="58mm">58mm</option><option value="A4">A4</option></select></div>
            <div className="field"><label>{t(lang, 'subscription')}</label><input defaultValue={`${salon.subscription_state} · ${salon.subscription_price}`} disabled /></div>
          </div>
          {!readOnly ? <div className="panel-body"><button className="btn primary" type="submit">{t(lang, 'save')}</button></div> : null}
        </section>
      </form>
    </Shell>
  );
}
