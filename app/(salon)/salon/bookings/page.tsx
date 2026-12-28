import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Shell from '@/components/salon/Shell';
import { currentUser } from '@/lib/salon/auth';
import { bookingStatusAction, createBookingAction } from '@/lib/salon/actions';
import { dayBookings, getSalon, listClients, listServices, listStaff } from '@/lib/salon/repo';
import { cairoDay, dayRange, formatDate, formatDayShort, formatTime, LANG_COOKIE, parseLang, t } from '@/lib/salon/i18n';

export const dynamic = 'force-dynamic';

const STATUS_CLASS: Record<string, string> = { done: 'done', checked_in: 'info', in_service: 'info', confirmed: 'wait', no_show: 'bad', canceled: 'bad', canceled_after_start: 'bad', walk_in: 'info' };

export default async function BookingsPage({ searchParams }: { searchParams: Promise<{ date?: string; staff?: string; e?: string }> }) {
  const params = await searchParams;
  const user = await currentUser();
  if (!user) redirect('/salon/login');
  if (!user.salonId) redirect('/salon/salons');
  const jar = await cookies();
  const lang = parseLang(jar.get(LANG_COOKIE)?.value);
  const day = params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : cairoDay();
  const staffFilter = params.staff && params.staff !== 'all' ? params.staff : '';
  const range = dayRange(day);
  const staffScope = user.role === 'barber' && user.staffId ? user.staffId : staffFilter;

  const [context, staff, services, clients, bookings] = await Promise.all([
    getSalon(user.salonId), listStaff(user.salonId), listServices(user.salonId), listClients(user.salonId), dayBookings(user.salonId, range.start, range.end, staffScope || undefined),
  ]);

  const prev = new Date(`${day}T12:00:00+02:00`); prev.setDate(prev.getDate() - 1);
  const next = new Date(`${day}T12:00:00+02:00`); next.setDate(next.getDate() + 1);
  const iso = (value: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(value);
  const columns = staffScope ? staff.filter((person) => person.id === staffScope) : staff.filter((person) => person.active);

  return (
    <Shell user={user} lang={lang} salonName={context?.salon.name ?? ''} active="bookings">
      <div className="topbar">
        <h1>{t(lang, 'bookings')}</h1>
        <Link className="btn sm" href={`/salon/bookings?date=${iso(prev)}${staffFilter ? `&staff=${staffFilter}` : ''}`}>‹</Link>
        <span className="pill">{formatDate(`${day}T12:00:00+02:00`, lang)}</span>
        <Link className="btn sm" href={`/salon/bookings?date=${iso(next)}${staffFilter ? `&staff=${staffFilter}` : ''}`}>›</Link>
        <Link className="btn sm" href="/salon/bookings">{t(lang, 'today')}</Link>
        <span className="spacer" />
        <form method="get" action="/salon/bookings" className="row" style={{ gap: 6 }}>
          <input type="hidden" name="date" value={day} />
          <select name="staff" defaultValue={staffFilter || 'all'} style={{ maxWidth: 170 }}>
            <option value="all">{t(lang, 'allBarbers')}</option>
            {staff.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select>
          <button className="btn sm" type="submit">{t(lang, 'search')}</button>
        </form>
      </div>

      {params.e ? <div className="alert err">{t(lang, params.e)}</div> : null}

      {user.role !== 'barber' ? (
        <details className="panel" style={{ marginBottom: 16 }}>
          <summary style={{ padding: '14px 18px' }}>{t(lang, 'newBooking')}</summary>
          <form action={createBookingAction} className="panel-body">
            <input type="hidden" name="date" value={day} />
            <input type="hidden" name="back" value={day} />
            <div className="grid g4">
              <div className="field"><label>{t(lang, 'client')}</label>
                <select name="clientId" defaultValue=""><option value="">— {t(lang, 'walkIn')} —</option>{clients.map((client) => <option key={client.id} value={client.id}>{client.name} · {client.phone}</option>)}</select>
              </div>
              <div className="field"><label>{t(lang, 'client')} ({t(lang, 'add')})</label><input name="clientName" placeholder={t(lang, 'client')} /></div>
              <div className="field"><label>{t(lang, 'phone')}</label><input name="clientPhone" placeholder="01xxxxxxxxx" dir="ltr" /></div>
              <div className="field"><label>{t(lang, 'barber')}</label><select name="staffId" required>{staff.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></div>
              <div className="field"><label>{t(lang, 'service')}</label><select name="serviceId" required>{services.map((service) => <option key={service.id} value={service.id}>{lang === 'ar' ? service.name_ar : service.name_en} · {service.price}</option>)}</select></div>
              <div className="field"><label>{t(lang, 'time')}</label><input name="time" type="time" defaultValue="16:00" required /></div>
              <div className="field"><button className="btn primary" type="submit">{t(lang, 'save')}</button></div>
            </div>
          </form>
        </details>
      ) : null}

      <div className="cols">
        {columns.map((person) => {
          const theirs = bookings.filter((booking) => booking.staff_id === person.id);
          return (
            <div className="barber-col" key={person.id}>
              <div className="barber-head">
                <span className="dot" style={{ background: person.color }} />
                <strong>{person.name}</strong>
                <span className="spacer" style={{ flex: 1 }} />
                <span className="pill"><span className="num">{theirs.length}</span></span>
              </div>
              {theirs.length === 0 ? <div className="empty" style={{ padding: 18 }}>{t(lang, 'noBookings')}</div> : theirs.map((booking) => (
                <div className="appt" key={booking.id}>
                  <div className="a-time">
                    <span className="num">{formatTime(booking.starts_at, lang)}</span>
                    <span className={`tag ${STATUS_CLASS[booking.status] ?? ''}`}>{t(lang, `st_${booking.status}`)}</span>
                  </div>
                  <div className="a-client">{booking.client_name}</div>
                  <div className="a-service">{lang === 'ar' ? booking.service_ar : booking.service_en}</div>
                  <div className="a-actions">
                    {['confirmed', 'walk_in'].includes(booking.status) ? (
                      <form action={bookingStatusAction}><input type="hidden" name="id" value={booking.id} /><input type="hidden" name="status" value="checked_in" /><input type="hidden" name="back" value={day} /><button className="btn sm" type="submit">{t(lang, 'checkIn')}</button></form>
                    ) : null}
                    {['checked_in', 'in_service'].includes(booking.status) ? (
                      <form action={bookingStatusAction}><input type="hidden" name="id" value={booking.id} /><input type="hidden" name="status" value="done" /><input type="hidden" name="back" value={day} /><button className="btn sm primary" type="submit">{t(lang, 'st_done')}</button></form>
                    ) : null}
                    {['confirmed', 'checked_in'].includes(booking.status) ? (
                      <form action={bookingStatusAction}><input type="hidden" name="id" value={booking.id} /><input type="hidden" name="status" value="no_show" /><input type="hidden" name="back" value={day} /><button className="btn sm danger" type="submit">{t(lang, 'noShow')}</button></form>
                    ) : null}
                    {['confirmed', 'checked_in', 'in_service', 'walk_in'].includes(booking.status) ? (
                      <details style={{ width: '100%' }}>
                        <summary style={{ fontSize: '.78rem', color: '#b42318' }}>{t(lang, 'cancel')}</summary>
                        <form action={bookingStatusAction} className="row" style={{ gap: 4, marginTop: 6 }}>
                          <input type="hidden" name="id" value={booking.id} /><input type="hidden" name="back" value={day} />
                          <input name="reason" placeholder={t(lang, 'cancelReason')} style={{ maxWidth: 130 }} />
                          <button className="btn sm danger" name="status" value="canceled" type="submit">{t(lang, 'cancel')}</button>
                          <button className="btn sm danger" name="status" value="canceled_after_start" type="submit">{t(lang, 'cancelAfterStart')}</button>
                        </form>
                      </details>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          );
        })}
      </div>
      <div className="pill" style={{ marginTop: 12 }}>{formatDayShort(`${day}T12:00:00+02:00`, lang)} · {context?.branch.name}</div>
    </Shell>
  );
}
