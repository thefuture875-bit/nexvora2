import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cancelPublicAction } from '@/lib/salon/public-actions';
import { bookingByToken, bookingLines, confirmationMessage, resolveSalon } from '@/lib/salon/public';
import { formatDate, formatMoney, formatTime } from '@/lib/salon/i18n';

export const dynamic = 'force-dynamic';

const CANCEL_ERRORS: Record<string, string> = {
  notFound: 'لم نجد هذا الحجز.',
  notCancelable: 'هذا الحجز لم يعد قابلًا للإلغاء.',
  tooLate: 'الموعد بدأ بالفعل. اتصل بالصالون.',
};

export default async function BookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; token: string }>;
  searchParams: Promise<{ c?: string; e?: string }>;
}) {
  const { slug, token } = await params;
  const query = await searchParams;
  const [salon, booking] = await Promise.all([resolveSalon(slug), bookingByToken(token)]);
  if (!salon || !booking) notFound();
  const [lines, message] = await Promise.all([bookingLines(token), confirmationMessage(booking.salon_id, booking.id)]);
  const rows = lines.length ? lines : [{ id: booking.id, starts_at: booking.starts_at, ends_at: booking.ends_at, status: booking.status, service_ar: booking.service_ar, service_en: booking.service_en, price: booking.price, group_id: null }];
  const total = rows.reduce((sum, row) => sum + Number(row.price), 0);
  const minutes = Math.round((new Date(rows[rows.length - 1].ends_at).getTime() - new Date(rows[0].starts_at).getTime()) / 60000);
  const cancelled = booking.status === 'canceled';
  const canCancel = booking.status === 'confirmed' && new Date(booking.starts_at).getTime() > Date.now();
  const shareText = message?.body ?? '';

  return (
    <main className="pub">
      <section className="confirm">
        <div className="mark">{cancelled ? '↺' : '✓'}</div>
        <h1>{cancelled ? 'تم إلغاء الحجز' : 'تم تأكيد حجزك'}</h1>
        <p style={{ color: '#6b7a76', margin: 0 }}>{salon.name}</p>
      </section>

      <section className="card">
        {query.e ? <div className="alert err">{CANCEL_ERRORS[query.e] ?? CANCEL_ERRORS.notFound}</div> : null}
        <div className="rows">
          <div className="row-line"><span>{rows.length > 1 ? 'الباقة' : 'الخدمة'}</span><b>{rows.map((row) => row.service_ar).join(' + ')}</b></div>
          <div className="row-line"><span>اليوم</span><b>{formatDate(rows[0].starts_at, 'ar')}</b></div>
          {rows.map((row) => (
            <div className="row-line" key={row.id}>
              <span>{rows.length > 1 ? 'الموعد' : 'الوقت'}</span>
              <b><span className="num">{formatTime(row.starts_at, 'ar')}</span>{rows.length > 1 ? <> · {row.service_ar}</> : null}</b>
            </div>
          ))}
          <div className="row-line"><span>المدة</span><b><span className="num">{minutes}</span> دقيقة</b></div>
          <div className="row-line"><span>السعر</span><b><span className="num">{formatMoney(total, 'ar')}</span></b></div>
          <div className="row-line"><span>الاسم</span><b>{booking.client_name}</b></div>
          <div className="row-line"><span>العنوان</span><b style={{ fontWeight: 500 }}>{salon.address}</b></div>
        </div>
        <p style={{ fontSize: '.78rem', color: '#6b7a76', margin: '4px 0 12px' }}>احتفظ بهذا الرابط: منه ترى حجزك وتلغيه.</p>

        {message ? (
          <div className="alert ok" style={{ marginBottom: 12 }}>
            {(['sent', 'delivered', 'read'].includes(message.status)) ? 'أُرسل تأكيد الحجز إلى واتساب رقمك.' : message.status === 'failed' ? 'تعذّر إرسال التأكيد تلقائيًا. احفظه من الزر تحت، أو اتصل بالصالون.' : 'تأكيد الحجز جاهز — احفظه في واتساب من الزر تحت.'}
          </div>
        ) : null}
        {shareText ? (
          <a className="btn ghost" style={{ display: 'block', textAlign: 'center', textDecoration: 'none' }} href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}>
            احفظ التأكيد في واتساب
          </a>
        ) : null}

        {canCancel ? (
          <form action={cancelPublicAction} style={{ marginTop: 10 }}>
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="token" value={token} />
            <button className="btn ghost" type="submit" style={{ width: '100%', color: '#b42318', borderColor: '#f0cdc8' }}>إلغاء الحجز</button>
          </form>
        ) : null}
        {query.c ? <div className="alert ok" style={{ marginTop: 12 }}>تم إلغاء الحجز، والموعد متاح لغيره.</div> : null}
      </section>

      <p className="foot"><Link href={`/book/${slug}`}>حجز موعد آخر</Link> · <a href={`tel:${salon.phone}`}>{salon.phone}</a></p>
    </main>
  );
}
