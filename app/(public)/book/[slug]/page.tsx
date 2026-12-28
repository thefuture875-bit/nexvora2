import Link from 'next/link';
import { notFound } from 'next/navigation';
import { resolveSalon, salonPackages, salonServices } from '@/lib/salon/public';
import { formatMoney } from '@/lib/salon/i18n';

export const dynamic = 'force-dynamic';

/** What the customer is actually booking, in their words rather than the schema's. */
function resourceLabel(kinds: string): string {
  const list = kinds.split('+').filter(Boolean);
  const words: Record<string, string> = {
    therapist: 'أخصائي',
    chair: 'كرسي',
    room: 'غرفة خاصة',
    sauna: 'ساونا',
    jacuzzi: 'جاكوزي',
    vip: 'غرفة VIP',
    station: 'الكافيه',
  };
  const named = list.map((kind) => words[kind]).filter(Boolean);
  return named.length ? named.join(' + ') : 'موعد';
}

export default async function SalonPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const salon = await resolveSalon(slug);
  if (!salon) notFound();
  const [services, packages] = await Promise.all([salonServices(salon.id), salonPackages(salon.id)]);
  const categories = [...new Set(services.map((service) => service.category))];
  const first = services[0];

  return (
    <main className="pub">
      <section className="hero">
        {salon.hero_image ? <img className="hero-img" src={salon.hero_image} alt="" /> : null}
        <div className="hero-inner">
          <div className="kicker">احجز أونلاين</div>
          <h1>{salon.name}</h1>
          <p className="tag">{salon.tagline || 'حلاقة، عناية، ساونا ومساج — احجز في دقيقة.'}</p>
          <div className="meta">
            <span className="chip">🕑 <span className="num">{salon.open_time.slice(0, 5)}–{salon.close_time.slice(0, 5)}</span></span>
            {salon.address ? <span className="chip">📍 {salon.address}</span> : null}
            {salon.phone ? <a className="chip" href={`tel:${salon.phone}`}>📞 <span className="num">{salon.phone}</span></a> : null}
          </div>
          {first ? <Link className="cta block" href={`/book/${slug}/book?service=${first.id}`}>احجز الآن</Link> : null}
        </div>
      </section>

      {salon.about ? <div className="section"><p style={{ margin: 0, color: '#3c4a45' }}>{salon.about}</p></div> : null}

      <section className="section">
        <h2>الخدمات والأسعار</h2>
        {categories.map((category) => (
          <div key={category}>
            <div className="cat">{category}</div>
            {services.filter((service) => service.category === category).map((service) => (
              <Link key={service.id} className="svc" href={`/book/${slug}/book?service=${service.id}`}>
                <span className="n"><b>{service.name_ar}</b><span>{resourceLabel(service.kind)}</span></span>
                <span className="p"><span className="num">{formatMoney(service.price, 'ar')}</span><small><span className="num">{service.duration_min}</span> دقيقة</small></span>
              </Link>
            ))}
          </div>
        ))}
      </section>

      {packages.length ? (
        <section className="section">
          <h2>الباقات</h2>
          {packages.map((pack) => (
            <div className="pkg" key={pack.id}>
              <b>{pack.name_ar}</b>
              <div className="d">{pack.services}</div>
              <div className="row">
                <span className="num" style={{ fontWeight: 700 }}>{formatMoney(pack.price, 'ar')}</span>
                <Link className="btn ghost" href={`/book/${slug}/book?service=${first?.id ?? ''}&pack=${pack.id}`}>احجز</Link>
              </div>
            </div>
          ))}
        </section>
      ) : null}

      <p className="foot">الحجز عبر {salon.name} · <a href={`tel:${salon.phone}`}>{salon.phone}</a></p>
    </main>
  );
}
