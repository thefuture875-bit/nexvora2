import Link from 'next/link';
import { notFound } from 'next/navigation';
import { bookPublicAction } from '@/lib/salon/public-actions';
import { packageById, resolveSalon, serviceById, slotsFor, slotsForPackage } from '@/lib/salon/public';
import { cairoDay, formatDate, formatMoney } from '@/lib/salon/i18n';

export const dynamic = 'force-dynamic';

const ERRORS: Record<string, string> = {
  slotTaken: 'هذا الموعد لم يعد متاحًا. اختر موعدًا آخر.',
  phoneInvalid: 'رقم الهاتف غير صحيح. اكتبه بالشكل 01xxxxxxxxx.',
  required: 'اكتب اسمك أولًا.',
  failed: 'تعذر إتمام الحجز. جرّب مرة أخرى.',
};

export default async function BookPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ service?: string; package?: string; date?: string; start?: string; e?: string }>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const salon = await resolveSalon(slug);
  if (!salon) notFound();

  const pack = query.package ? await packageById(salon.id, query.package) : null;
  const service = !pack && query.service ? await serviceById(salon.id, query.service) : null;
  if (!pack && !service) notFound();

  const day = query.date && /^\d{4}-\d{2}-\d{2}$/.test(query.date) ? query.date : cairoDay();
  const slots = pack ? await slotsForPackage(salon, pack.id, day) : service ? await slotsFor(salon, service.id, day) : [];
  const chosen = slots.find((slot) => slot.start === query.start);
  const error = query.e ? ERRORS[query.e] ?? ERRORS.failed : '';
  const days = Array.from({ length: 10 }, (_, index) => {
    const date = new Date(Date.now() + index * 86400000);
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(date);
  });
  const title = pack?.name_ar ?? service?.name_ar ?? '';
  const minutes = pack?.duration_min ?? service?.duration_min ?? 0;
  const price = pack?.price ?? service?.price ?? '0';
  const base = pack ? `/book/${slug}/book?package=${pack.id}` : `/book/${slug}/book?service=${service?.id ?? ''}`;

  return (
    <main className="pub">
      <section className="hero" style={{ borderRadius: '0 0 22px 22px', padding: '22px 20px' }}>
        <div className="hero-inner">
          <Link href={`/book/${slug}`} style={{ color: '#d8e4df', fontSize: '.85rem', textDecoration: 'none' }}>‹ {salon.name}</Link>
          <h1 style={{ fontSize: '1.35rem', marginTop: 10 }}>{title}</h1>
          <p className="tag">
            {pack ? 'باقة · ' : ''}<span className="num">{minutes}</span> دقيقة · <span className="num">{formatMoney(price, 'ar')}</span>
          </p>
          {pack ? <p className="tag" style={{ fontSize: '.8rem', marginTop: 6 }}>{pack.services}</p> : null}
        </div>
      </section>

      <section className="section">
        {error ? <div className="alert err">{error}</div> : null}
        {pack ? (
          <p style={{ margin: '0 0 6px', color: '#6b7a76', fontSize: '.82rem' }}>
            الباقة تُحجز كاملة في نفس اليوم، خدمة بعد خدمة. المواعيد المعروضة هي بداية الباقة.
          </p>
        ) : null}
        <h2>اختر اليوم</h2>
        <div className="slots">
          {days.map((value) => (
            <Link key={value} className="slot" aria-current={value === day} href={`${base}&date=${value}`}>
              {formatDate(`${value}T12:00:00+02:00`, 'ar').replace(' ٢٠٢٦', '')}
            </Link>
          ))}
        </div>

        <h2 style={{ marginTop: 22 }}>المواعيد المتاحة</h2>
        {slots.length === 0 ? <div className="alert err">لا مواعيد متاحة في هذا اليوم. جرّب يومًا آخر.</div> : (
          <div className="slots">
            {slots.map((slot) => (
              <Link key={slot.start} className="slot" aria-current={slot.start === query.start} href={`${base}&date=${day}&start=${encodeURIComponent(slot.start)}`}>
                {slot.label}
              </Link>
            ))}
          </div>
        )}
      </section>

      {chosen ? (
        <section className="card">
          <h2 style={{ fontSize: '1rem', margin: '0 0 4px' }}>بياناتك</h2>
          <p style={{ margin: '0 0 4px', color: '#6b7a76', fontSize: '.85rem' }}>
            {formatDate(`${day}T12:00:00+02:00`, 'ar')} · <span className="num">{chosen.label}</span>
          </p>
          <form action={bookPublicAction} className="form">
            <input type="hidden" name="slug" value={slug} />
            {pack ? <input type="hidden" name="packageId" value={pack.id} /> : <input type="hidden" name="serviceId" value={service?.id ?? ''} />}
            <input type="hidden" name="start" value={chosen.start} />
            <div className="field"><label htmlFor="name">الاسم</label><input id="name" name="name" required autoComplete="name" /></div>
            <div className="field"><label htmlFor="phone">رقم الموبايل</label><input id="phone" name="phone" inputMode="tel" dir="ltr" placeholder="01xxxxxxxxx" required autoComplete="tel" /></div>
            <button className="btn gold" type="submit">تأكيد الحجز · <span className="num">{formatMoney(price, 'ar')}</span></button>
            <p style={{ fontSize: '.75rem', color: '#6b7a76', margin: 0 }}>بالحجز أنت توافق على سياسة الإلغاء: يمكنك الإلغاء من نفس الرابط قبل الموعد.</p>
          </form>
        </section>
      ) : null}

      <p className="foot">للاستفسار: <a href={`tel:${salon.phone}`}>{salon.phone}</a></p>
    </main>
  );
}
