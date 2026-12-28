import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Shell from '@/components/salon/Shell';
import { currentUser } from '@/lib/salon/auth';
import { getSalon, recentMessages } from '@/lib/salon/repo';
import { LANG_COOKIE, formatDate, formatTime, parseLang, t } from '@/lib/salon/i18n';

export const dynamic = 'force-dynamic';

const STATUS: Record<string, { label: string; tone: string }> = {
  sent: { label: 'أُرسلت', tone: 'ok' },
  queued: { label: 'بانتظار الإرسال', tone: 'warn' },
  failed: { label: 'فشلت', tone: 'err' },
};

/** The confirmation outbox: what the salon told each client, and what still needs a tap. */
export default async function MessagesPage() {
  const user = await currentUser();
  if (!user) redirect('/salon/login');
  if (!user.salonId) redirect('/salon/salons');
  const jar = await cookies();
  const lang = parseLang(jar.get(LANG_COOKIE)?.value);
  const [salon, rows] = await Promise.all([getSalon(user.salonId), recentMessages(user.salonId)]);
  const pending = rows.filter((row) => row.status === 'queued').length;

  return (
    <Shell user={user} lang={lang} salonName={salon?.salon.name ?? ''} active="messages">
      <div className="topbar">
        <h1>{t(lang, 'messages')}</h1>
        <span className={pending ? 'pill warn' : 'pill ok'}>{pending ? `${pending} بانتظار الإرسال` : 'لا شيء معلّق'}</span>
      </div>

      <section className="panel">
        <div className="panel-head"><h2>تأكيدات الحجز</h2></div>
        <div className="panel-body" style={{ padding: 0 }}>
          {rows.length === 0 ? <div className="empty">لا رسائل بعد. أول حجز من صفحة الحجز سيظهر هنا.</div> : (
            <table className="tbl">
              <thead><tr><th>الوقت</th><th>الرقم</th><th>الرسالة</th><th>الحالة</th><th /></tr></thead>
              <tbody>
                {rows.map((row) => {
                  const state = STATUS[row.status] ?? STATUS.queued;
                  const to = `20${row.to_phone.replace(/^0/, '')}`;
                  return (
                    <tr key={row.id}>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <span className="num">{formatTime(row.created_at, lang)}</span><br /><small>{formatDate(row.created_at, lang)}</small>
                      </td>
                      <td><span className="num" dir="ltr">{row.to_phone}</span></td>
                      <td style={{ maxWidth: 420 }}><small style={{ whiteSpace: 'pre-wrap', color: '#3c4a45' }}>{row.body}</small></td>
                      <td><span className={`pill ${state.tone}`}>{state.label}</span></td>
                      <td>
                        <a className="btn ghost" href={`https://wa.me/${to}?text=${encodeURIComponent(row.body)}`} target="_blank" rel="noreferrer">واتساب</a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <p style={{ fontSize: '.8rem', color: '#6b7a76' }}>
        الإرسال التلقائي يحتاج مزوّدًا مربوطًا (واتساب بزنس أو رسائل SMS). حتى يُربط، الزر يفتح واتساب على الرقم بالرسالة جاهزة وموظف الاستقبال يضغط إرسال.
      </p>
    </Shell>
  );
}
