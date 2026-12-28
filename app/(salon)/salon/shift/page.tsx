import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Shell from '@/components/salon/Shell';
import { currentUser } from '@/lib/salon/auth';
import { closeShiftAction, openShiftAction } from '@/lib/salon/actions';
import { getSalon, openShift, shiftTotals } from '@/lib/salon/repo';
import { formatMoney, formatTime, LANG_COOKIE, parseLang, t } from '@/lib/salon/i18n';

export const dynamic = 'force-dynamic';

export default async function ShiftPage({ searchParams }: { searchParams: Promise<{ e?: string; saved?: string; mismatch?: string }> }) {
  const params = await searchParams;
  const user = await currentUser();
  if (!user) redirect('/salon/login');
  if (!user.salonId) redirect('/salon/salons');
  const jar = await cookies();
  const lang = parseLang(jar.get(LANG_COOKIE)?.value);
  const [context, shift] = await Promise.all([getSalon(user.salonId), openShift(user.salonId)]);
  const totals = shift ? await shiftTotals(user.salonId, shift.id) : null;
  const expected = shift && totals ? Number(shift.opening_float) + Number(totals.cash) - Number(totals.refunds) : 0;
  const money = (value: string | number) => <span className="num">{formatMoney(value, lang)}</span>;

  return (
    <Shell user={user} lang={lang} salonName={context?.salon.name ?? ''} active="shift">
      <div className="topbar"><h1>{t(lang, 'shift')}</h1><span className="spacer" /><span className={shift ? 'pill ok' : 'pill bad'}>{shift ? t(lang, 'shiftOpenNow') : t(lang, 'noOpenShift')}</span></div>
      {params.e ? <div className="alert err">{t(lang, params.e)}</div> : null}
      {params.saved ? <div className="alert ok">{t(lang, 'shiftClosed')}</div> : null}
      {params.mismatch ? <div className="alert warn">{t(lang, 'shiftClosedMismatch')}</div> : null}

      {shift && totals ? (
        <div className="grid g2">
          <section className="panel">
            <div className="panel-head"><h2>{t(lang, 'openShift')}</h2><span className="spacer" style={{ flex: 1 }} /><span className="pill"><span className="num">{formatTime(shift.opened_at, lang)}</span></span></div>
            <div className="panel-body">
              <div className="totals">
                <div className="tr"><span>{t(lang, 'openingFloat')}</span><span>{money(shift.opening_float)}</span></div>
                <div className="tr"><span>{t(lang, 'cash')}</span><span>{money(totals.cash)}</span></div>
                <div className="tr"><span>{t(lang, 'card')}</span><span>{money(totals.card)}</span></div>
                <div className="tr"><span>{t(lang, 'wallet')}</span><span>{money(totals.wallet)}</span></div>
                <div className="tr"><span>{t(lang, 'totalRefunds')}</span><span>− {money(totals.refunds)}</span></div>
                <div className="tr grand"><span>{t(lang, 'expectedCash')}</span><span>{money(expected)}</span></div>
              </div>
              <div className="pill" style={{ marginTop: 10 }}><span className="num">{totals.count}</span> {t(lang, 'invoiceCount')} · {shift.user_name}</div>
            </div>
          </section>
          <section className="panel">
            <div className="panel-head"><h2>{t(lang, 'closeShift')}</h2></div>
            <form action={closeShiftAction} className="panel-body">
              <div className="field"><label>{t(lang, 'countedCash')}</label><input name="counted" inputMode="decimal" defaultValue={expected} required /></div>
              <div className="field" style={{ marginTop: 10 }}><label>{t(lang, 'shiftNote')}</label><textarea name="note" rows={3} /></div>
              <div className="alert warn" style={{ marginTop: 10 }}>{t(lang, 'shiftMismatch')} … {t(lang, 'shiftNoteRequired')}</div>
              <button className="btn danger" type="submit" style={{ marginTop: 8 }}>{t(lang, 'closeShift')}</button>
            </form>
          </section>
        </div>
      ) : (
        <section className="panel" style={{ maxWidth: 420 }}>
          <div className="panel-head"><h2>{t(lang, 'openShift')}</h2></div>
          <form action={openShiftAction} className="panel-body">
            <div className="field"><label>{t(lang, 'openingFloat')}</label><input name="float" inputMode="decimal" defaultValue="500" /></div>
            <button className="btn primary" type="submit" style={{ marginTop: 12 }}>{t(lang, 'openShift')}</button>
          </form>
        </section>
      )}
    </Shell>
  );
}
