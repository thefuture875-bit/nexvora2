import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cancelPublicAction } from '@/lib/salon/public-actions';
import { bookingByToken, resolveSalon } from '@/lib/salon/public';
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
  const cancelled = booking.status === 'canceled';
  const canCancel = booking.status === 'confirmed' && new Date(booking.starts_at).getTime() > Date.now();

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
          <div className="row-line"><span>الخدمة</span><b>{booking.service_ar}</b></div>
          <div className="row-line"><span>اليوم</span><b>{formatDate(booking.starts_at, 'ar')}</b></div>
          <div className="row-line"><span>الوقت</span><b><span className="num">{formatTime(booking.starts_at, 'ar')}</span></b></div>
          <div className="row-line"><span>المدة</span><b><span className="num">{Math.round((new Date(booking.ends_at).getTime() - new Date(booking.starts_at).getTime()) / 60000)}</span> دقيقة</b></div>
          <div className="row-line"><span>السعر</span><b><span className="num">{formatMoney(booking.price, 'ar')}</span></b></div>
          <div className="row-line"><span>الاسم</span><b>{booking.client_name}</b></div>
          <div className="row-line"><span>العنوان</span><b style={{ fontWeight: 500 }}>{salon.address}</b></div>
        </div>
        <p style={{ fontSize: '.78rem', color: '#6b7a76', margin: '4px 0 12px' }}>احتفظ بهذا الرابط: منه ترى حجزك وتلغيه.</p>
        {canCancel ? (
          <form action={cancelPublicAction}>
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
