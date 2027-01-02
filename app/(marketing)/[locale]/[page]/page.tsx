import { meta } from '@/lib/seo';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getContent, isLocale, locales, pageKeys, type PageKey } from '@/lib/content';
import SectionTitle from '@/components/SectionTitle';
import ServiceGrid from '@/components/ServiceGrid';
import ProjectGrid from '@/components/ProjectGrid';
import TeamGrid from '@/components/TeamGrid';
import ContactForm from '@/components/ContactForm';
import { publicPeople, publicWorks } from '@/lib/cms/store';

export const dynamic = 'force-dynamic';
export const dynamicParams = true;

export function generateStaticParams() {
  return locales.flatMap((locale) => pageKeys.map((page) => ({ locale, page })));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; page: string }> }): Promise<Metadata> {
  const { locale, page } = await params;
  if (!isLocale(locale) || !pageKeys.includes(page as PageKey)) return {};
  const c = getContent(locale);
  const key = page as PageKey;
  return meta(locale, `/${page}`, c.nav[key], c[key].intro);
}

export default async function ContentPage({ params }: { params: Promise<{ locale: string; page: string }> }) {
  const { locale, page } = await params;
  if (!isLocale(locale) || !pageKeys.includes(page as PageKey)) notFound();
  const c = getContent(locale);
  const key = page as PageKey;

  if (key === 'about') {
    const people = await publicPeople(locale);
    return (
      <main className="page-main">
        <section className="page-hero container">
          <SectionTitle as="h1" eyebrow="NEXVORA" title={c.about.title} description={c.about.intro} />
        </section>
        <section className="section container">
          <div className="card-grid three-grid">
            <article className="info-card"><span className="eyebrow">01</span><h2>{c.about.visionTitle}</h2><p>{c.about.vision}</p></article>
            <article className="info-card"><span className="eyebrow">02</span><h2>{c.about.missionTitle}</h2><p>{c.about.mission}</p></article>
            <article className="info-card"><span className="eyebrow">03</span><h2>{c.about.valuesTitle}</h2><ul>{c.about.values.map((x) => <li key={x}>{x}</li>)}</ul></article>
          </div>
        </section>
        {people.length > 0 && (
          <section className="section section-muted" id="team">
            <div className="container">
              <SectionTitle eyebrow={locale === 'ar' ? 'من ينفّذ العمل' : 'WHO DOES THE WORK'} title={c.team.title} description={c.team.intro} />
              <TeamGrid people={people} />
            </div>
          </section>
        )}
      </main>
    );
  }

  if (key === 'services') {
    return (
      <main className="page-main">
        <section className="page-hero container">
          <SectionTitle as="h1" eyebrow={locale === 'ar' ? 'قدراتنا' : 'CAPABILITIES'} title={c.services.title} description={c.services.intro} />
        </section>
        {c.divisions.map((division, index) => (
          <section className="section container division-section" id={division.key} key={division.key}>
            <SectionTitle eyebrow={`0${index + 1}`} title={division.title} description={division.intro} />
            <ServiceGrid locale={locale} icons={division.icons} />
          </section>
        ))}
        <section className="section container">
          <aside className="notice"><strong>{c.services.noteTitle}</strong><p>{c.services.note}</p></aside>
        </section>
      </main>
    );
  }

  if (key === 'portfolio') {
    const { works } = await publicWorks(locale);
    const hasDelivered = works.some((work) => work.kind === 'delivered');
    return (
      <main className="page-main">
        <section className="page-hero container">
          <SectionTitle as="h1" eyebrow={locale === 'ar' ? 'أعمالنا' : 'OUR WORK'} title={c.portfolio.title} description={hasDelivered ? c.portfolio.introDelivered : c.portfolio.intro} />
        </section>
        <section className="section container">
          <ProjectGrid locale={locale} works={works} />
        </section>
      </main>
    );
  }

  const contactEmail = process.env.NEXT_PUBLIC_CONTACT_EMAIL;
  const details = [c.business.phone, c.business.whatsapp, c.business.address].filter(Boolean);
  return (
    <main className="page-main">
      <section className="page-hero container">
        <SectionTitle as="h1" eyebrow={locale === 'ar' ? 'تواصل معنا' : 'GET IN TOUCH'} title={c.contact.title} description={c.contact.intro} />
      </section>
      <section className="section container contact-layout">
        <div className="contact-aside">
          <span className="eyebrow">NEXVORA</span>
          <h2>{locale === 'ar' ? 'كل مشروع يبدأ بحوار واضح.' : 'Every project starts with a clear conversation.'}</h2>
          <p>{locale === 'ar' ? 'املأ النموذج وسنستخدم التفاصيل لفهم احتياجك.' : 'Use the form to tell us what you need. We will use these details to understand your inquiry.'}</p>
          {contactEmail && <p><a href={`mailto:${contactEmail}`} dir="ltr">{contactEmail}</a></p>}
          {details.length > 0 && (
            <dl className="business-details">
              {c.business.phone && <><dt>{locale === 'ar' ? 'الهاتف' : 'Phone'}</dt><dd dir="ltr">{c.business.phone}</dd></>}
              {c.business.whatsapp && <><dt>{locale === 'ar' ? 'واتساب' : 'WhatsApp'}</dt><dd dir="ltr">{c.business.whatsapp}</dd></>}
              {c.business.address && <><dt>{locale === 'ar' ? 'العنوان' : 'Address'}</dt><dd>{c.business.address}</dd></>}
            </dl>
          )}
        </div>
        <ContactForm locale={locale} />
      </section>
    </main>
  );
}
