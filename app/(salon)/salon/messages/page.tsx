import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import Shell from '@/components/salon/Shell';
import { currentUser } from '@/lib/salon/auth';
import { getSalon, recentMessages, whatsappState } from '@/lib/salon/repo';
import { connectWhatsappAction, disconnectWhatsappAction, retryMessagesAction } from '@/lib/salon/whatsapp-actions';
import { TEMPLATE } from '@/lib/salon/whatsapp';
import { LANG_COOKIE, formatDate, formatTime, parseLang, t } from '@/lib/salon/i18n';

export const dynamic = 'force-dynamic';

const STATUS: Record<string, { label: string; tone: string }> = {
  queued: { label: 'بانتظار الإرسال', tone: 'warn' },
  sent: { label: 'أُرسلت', tone: 'ok' },
  delivered: { label: 'وصلت', tone: 'ok' },
  read: { label: 'قرأها العميل', tone: 'ok' },
  failed: { label: 'فشلت', tone: 'err' },
};

const ERRORS: Record<string, string> = {
  whatsappIncomplete: 'اكتب رقم الهاتف (Phone number ID) والتوكن قبل الحفظ.',
  noPermission: 'لا تملك صلاحية لهذا الإجراء.',
};

export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ e?: string; saved?: string; flushed?: string }> }) {
  const params = await searchParams;
  const user = await currentUser();
  if (!user) redirect('/salon/login');
  if (!user.salonId) redirect('/salon/salons');
  const jar = await cookies();
  const lang = parseLang(jar.get(LANG_COOKIE)?.value);
  const [salon, rows, account] = await Promise.all([getSalon(user.salonId), recentMessages(user.salonId), whatsappState(user.salonId)]);
  const pending = rows.filter((row) => row.status === 'queued').length;
  const failed = rows.filter((row) => row.status === 'failed').length;
  const mayConnect = user.role === 'owner' || user.role === 'manager';

  return (
    <Shell user={user} lang={lang} salonName={salon?.salon.name ?? ''} active="messages">
      <div className="topbar">
        <h1>{t(lang, 'messages')}</h1>
        <span className={account ? 'pill ok' : 'pill err'}>{account ? `واتساب مربوط · ${account.display_phone || account.phone_number_id}` : 'واتساب غير مربوط'}</span>
        {account ? <span className={pending ? 'pill warn' : 'pill ok'}>{pending ? `${pending} بانتظار الإرسال` : 'لا شيء معلّق'}</span> : null}
        {failed ? <span className="pill err">{failed} فشلت</span> : null}
        <span className="spacer" />
        {account ? (
          <form action={retryMessagesAction}><button className="btn primary" type="submit">أرسل المعلّق الآن</button></form>
        ) : null}
      </div>

      {params.e ? <div className="alert err">{ERRORS[params.e] ?? t(lang, 'noPermission')}</div> : null}
      {params.saved === 'whatsapp' ? <div className="alert ok">تم حفظ بيانات واتساب لهذا الصالون.</div> : null}
      {params.saved === 'disconnected' ? <div className="alert ok">تم فصل واتساب. الرسائل الباقية لن تُرسل حتى يُربط من جديد.</div> : null}
      {params.flushed ? <div className="alert ok">نتيجة الإرسال: أُرسلت {params.flushed.split('-')[0]} · ما زالت معلّقة {params.flushed.split('-')[1]} · فشلت {params.flushed.split('-')[2]}.</div> : null}

      {!account ? (
        <section className="panel" style={{ marginBottom: 18 }}>
          <div className="panel-head"><h2>لم يُربط واتساب بعد</h2></div>
          <div className="panel-body">
            <p style={{ marginTop: 0, color: '#3c4a45' }}>
              الحجوزات تُسجَّل الآن، ورسالة التأكيد تُحفظ لكل عميل، لكن لا شيء يُرسل تلقائيًا لأن هذا الصالون لم يربط رقم واتساب بزنس خاصته.
              حتى يُربط، العميل يرى تأكيده على رابطه، والاستقبال يستطيع إرسال الرسالة من زر واتساب في الجدول تحت.
            </p>
            {mayConnect ? (
              <form action={connectWhatsappAction} className="grid g2" style={{ marginTop: 8 }}>
                <div className="field"><label>Phone number ID</label><input name="phoneNumberId" dir="ltr" required placeholder="123456789012345" /></div>
                <div className="field"><label>WhatsApp Business Account ID</label><input name="wabaId" dir="ltr" placeholder="098765432109876" /></div>
                <div className="field"><label>رقم الواتساب كما يظهر للعميل</label><input name="displayPhone" dir="ltr" placeholder="+20 100 000 0000" /></div>
                <div className="field"><label>Access token</label><input name="token" type="password" dir="ltr" required autoComplete="off" placeholder="EAAG..." /></div>
                <div style={{ gridColumn: '1 / -1' }}>
                  <button className="btn primary" type="submit">ربط واتساب لهذا الصالون</button>
                </div>
              </form>
            ) : (
              <p style={{ margin: 0, color: '#6b7a76', fontSize: '.85rem' }}>ربط واتساب يحتاج حساب المالك أو المدير.</p>
            )}
            <p style={{ margin: '10px 0 0', color: '#6b7a76', fontSize: '.8rem' }}>
              القالب المستخدم: <b>{TEMPLATE.name}</b> · اللغة <b>{TEMPLATE.language}</b> · <b>{TEMPLATE.variables.length}</b> متغيرات. يجب أن يكون معتمدًا في Meta بنفس الاسم ونفس ترتيب المتغيرات.
            </p>
          </div>
        </section>
      ) : (
        <section className="panel" style={{ marginBottom: 18 }}>
          <div className="panel-head"><h2>الاتصال</h2><span className="spacer" /><span className="pill ok">مربوط</span></div>
          <div className="panel-body">
            <p style={{ marginTop: 0, color: '#3c4a45' }}>
              القالب <b>{account.template_name}</b> · اللغة <b>{account.template_lang}</b> · رقم الهاتف ID <span className="num" dir="ltr">{account.phone_number_id}</span>
            </p>
            {account.last_error ? <div className="alert err" style={{ marginBottom: 8 }}>آخر خطأ من المزوّد: {account.last_error}</div> : null}
            {mayConnect ? (
              <form action={disconnectWhatsappAction}><button className="btn ghost" type="submit">فصل واتساب</button></form>
            ) : null}
          </div>
        </section>
      )}

      <section className="panel">
        <div className="panel-head"><h2>تأكيدات الحجز</h2></div>
        <div className="panel-body" style={{ padding: 0 }}>
          {rows.length === 0 ? <div className="empty">لا رسائل بعد. أول حجز من صفحة الحجز سيظهر هنا.</div> : (
            <table className="tbl">
              <thead><tr><th>الوقت</th><th>الرقم</th><th>الرسالة</th><th>الحالة</th><th>المحاولات</th><th /></tr></thead>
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
                      <td style={{ maxWidth: 380 }}>
                        <small style={{ whiteSpace: 'pre-wrap', color: '#3c4a45' }}>{row.body}</small>
                        {row.error ? <div style={{ color: '#b42318', fontSize: '.72rem', marginTop: 4 }}>{row.error}</div> : null}
                      </td>
                      <td><span className={`pill ${state.tone}`}>{state.label}</span></td>
                      <td><span className="num">{row.attempts}</span></td>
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
        الإرسال التلقائي يحدث لحظة الحجز، ثم يُعاد المحاولة عند الفشل المؤقت (بعد دقيقتين، ثم ١٠، ثم ٦٠). القالب المرفوض من Meta لا يُعاد إرساله.
        زر واتساب في كل صف يفتح المحادثة بالرسالة جاهزة، ويبقى للاستقبال حين لا يكون الإرسال التلقائي متاحًا.
      </p>
    </Shell>
  );
}
