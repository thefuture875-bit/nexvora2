import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Shell from '@/components/salon/Shell';
import { currentUser } from '@/lib/salon/auth';
import { deleteStaffAction, leaveStaffAction, saveStaffAction } from '@/lib/salon/actions';
import { getSalon, listServices, listStaff } from '@/lib/salon/repo';
import { LANG_COOKIE, parseLang, t } from '@/lib/salon/i18n';

export const dynamic = 'force-dynamic';
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export default async function StaffPage({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const params = await searchParams;
  const user = await currentUser();
  if (!user) redirect('/salon/login');
  if (!user.salonId) redirect('/salon/salons');
  const jar = await cookies();
  const lang = parseLang(jar.get(LANG_COOKIE)?.value);
  const [context, staff, services] = await Promise.all([getSalon(user.salonId), listStaff(user.salonId), listServices(user.salonId)]);
  const canEdit = user.role === 'owner' || user.role === 'manager';

  return (
    <Shell user={user} lang={lang} salonName={context?.salon.name ?? ''} active="staff">
      <div className="topbar"><h1>{t(lang, 'staff')}</h1><span className="spacer" /><span className="pill"><span className="num">{staff.length}</span></span></div>
      {params.e ? <div className="alert err">{t(lang, params.e)}</div> : null}
      {canEdit ? (
        <details className="panel" style={{ marginBottom: 16 }}>
          <summary style={{ padding: '14px 18px' }}>{t(lang, 'addStaff')}</summary>
          <form action={saveStaffAction} className="panel-body">
            <div className="grid g3">
              <div className="field"><label>{t(lang, 'staff')}</label><input name="name" required /></div>
              <div className="field"><label>{t(lang, 'phone')}</label><input name="phone" dir="ltr" /></div>
              <div className="field"><label>{t(lang, 'hours')}</label><div className="row" style={{ gap: 6 }}><input name="start" type="time" defaultValue="10:00" /><input name="end" type="time" defaultValue="22:00" /></div></div>
            </div>
            <div className="field" style={{ marginTop: 10 }}><label>{t(lang, 'workingDays')}</label>
              <div className="row" style={{ gap: 10 }}>{DAYS.map((day, index) => (
                <label key={day} style={{ display: 'flex', gap: 4, alignItems: 'center', fontSize: '.85rem' }}><input type="checkbox" name="days" value={index} defaultChecked={index < 5} style={{ width: 'auto' }} />{t(lang, day)}</label>
              ))}</div>
            </div>
            <div className="field" style={{ marginTop: 10 }}><label>{t(lang, 'staffServices')}</label>
              <div className="row" style={{ gap: 10 }}>{services.map((service) => (
                <label key={service.id} style={{ display: 'flex', gap: 4, alignItems: 'center', fontSize: '.85rem' }}><input type="checkbox" name="serviceIds" value={service.id} style={{ width: 'auto' }} />{lang === 'ar' ? service.name_ar : service.name_en}</label>
              ))}</div>
            </div>
            <button className="btn primary" type="submit" style={{ marginTop: 12 }}>{t(lang, 'save')}</button>
          </form>
        </details>
      ) : null}

      <div className="grid g2">
        {staff.map((person) => (
          <section className="panel" key={person.id}>
            <div className="panel-head"><span className="dot" style={{ background: person.color, width: 10, height: 10, borderRadius: 99 }} /><h2>{person.name}</h2><span className="spacer" style={{ flex: 1 }} /><span className="pill"><span className="num">{person.phone}</span></span></div>
            <div className="panel-body">
              <div className="row" style={{ gap: 8, marginBottom: 8 }}>
                {DAYS.map((day, index) => <span key={day} className={`tag ${person.weekly_days.includes(index) ? 'done' : ''}`}>{t(lang, day)}</span>)}
              </div>
              <div className="pill"><span className="num">{person.start_time.slice(0, 5)} – {person.end_time.slice(0, 5)}</span></div>
              <div style={{ marginTop: 8, fontSize: '.85rem', color: '#6b7a76' }}>
                {person.service_ids.map((id) => services.find((service) => service.id === id)).filter(Boolean).map((service) => lang === 'ar' ? service!.name_ar : service!.name_en).join(' · ')}
              </div>
              {canEdit ? (
                <div className="row" style={{ marginTop: 12, gap: 8 }}>
                  <details style={{ flex: 1 }}>
                    <summary>{t(lang, 'addLeave')}</summary>
                    <form action={leaveStaffAction} className="row" style={{ gap: 6, marginTop: 8 }}>
                      <input type="hidden" name="staffId" value={person.id} />
                      <input name="from" type="date" required /><input name="to" type="date" required /><input name="reason" placeholder={t(lang, 'leaveReason')} />
                      <button className="btn sm" type="submit">{t(lang, 'save')}</button>
                    </form>
                  </details>
                  <form action={deleteStaffAction}><input type="hidden" name="staffId" value={person.id} /><button className="btn sm danger" type="submit">{t(lang, 'deleteStaff')}</button></form>
                </div>
              ) : null}
            </div>
          </section>
        ))}
      </div>
    </Shell>
  );
}
