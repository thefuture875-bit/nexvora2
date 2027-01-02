import { meta } from '@/lib/seo';
import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getContent, isLocale, locales } from '@/lib/content';
import SectionTitle from '@/components/SectionTitle';
import DivisionGrid from '@/components/DivisionGrid';
import ProjectGrid from '@/components/ProjectGrid';
import TeamGrid from '@/components/TeamGrid';
import { publicPeople, publicWorks } from '@/lib/cms/store';

export const dynamic = 'force-dynamic';

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const ar = locale === 'ar';
  return meta(locale, '', ar ? 'حلول الهندسة والبرمجيات والذكاء الاصطناعي' : 'Engineering, Software & AI Solutions', ar ? 'حلول التصميم الهندسي وتطوير البرمجيات والذكاء الاصطناعي والأتمتة.' : 'Engineering design, software development, AI automation, and digital innovation solutions.');
}

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const c = getContent(locale);
  const arrow = locale === 'ar' ? '←' : '→';
  // Both reads fall back to the static content and to an empty team, so the page renders without a database.
  const [{ works }, people] = await Promise.all([publicWorks(locale), publicPeople(locale)]);
  const hasDelivered = works.some((work) => work.kind === 'delivered');
  return (
    <main>
      <section className="hero-section">
        <div className="container hero-layout">
          <div className="hero-copy">
            <span className="eyebrow">{c.home.eyebrow}</span>
            <h1>{c.home.title}</h1>
            <p className="hero-intro">{c.home.intro}</p>
            <div className="hero-actions">
              <Link className="button" href={`/${locale}/contact`}>{c.home.quote}<span aria-hidden="true"> {arrow}</span></Link>
              <Link className="button button-outline" href={`/${locale}/services`}>{c.home.explore}</Link>
            </div>
          </div>
          <div className="hero-visual" role="img" aria-label="Abstract orbital N symbol">
            <div className="orbit orbit-one" />
            <div className="orbit orbit-two" />
            <div className="orbit-core">
              <svg viewBox="0 0 220 220" aria-hidden="true"><path d="M57 160V60l106 100V60" fill="none" stroke="currentColor" strokeWidth="13" strokeLinecap="square" /></svg>
            </div>
            <span className="orbit-dot" />
          </div>
        </div>
        <div className="hero-bottom container">
          <span>{locale === 'ar' ? 'حلول عملية. تفكير مستقبلي.' : 'Practical solutions. Forward thinking.'}</span>
        </div>
      </section>
      <section className="section container">
        <SectionTitle eyebrow="NEXVORA" title={c.home.aboutTitle} description={c.home.aboutText} />
        <div className="value-strip">
          {c.home.why.slice(0, 3).map((x, i) => <div key={x}><span>0{i + 1}</span><strong>{x}</strong></div>)}
        </div>
      </section>
      <section className="section section-muted">
        <div className="container">
          <SectionTitle eyebrow={locale === 'ar' ? 'قدراتنا' : 'CAPABILITIES'} title={c.home.servicesTitle} description={locale === 'ar' ? 'خبرات متعددة تحت كيان واحد: وحدتان، لكل واحدة تخصصها وفريقها.' : 'Multiple expertise under one entity: two units, each with its own specialism and team.'} />
          <DivisionGrid locale={locale} />
          <div className="section-link">
            <Link className="text-link" href={`/${locale}/services`}>{c.nav.services} <span aria-hidden="true">{arrow}</span></Link>
          </div>
        </div>
      </section>
      <section className="section container">
        <SectionTitle eyebrow={locale === 'ar' ? 'مفاهيم مختارة' : 'SELECTED WORK'} title={hasDelivered ? c.home.workTitleMixed : c.home.workTitle} />
        <ProjectGrid locale={locale} works={works} limit={3} />
      </section>
      {people.length > 0 && (
        <section className="section section-muted" id="team">
          <div className="container">
            <SectionTitle eyebrow={locale === 'ar' ? 'من ينفّذ العمل' : 'WHO DOES THE WORK'} title={c.team.title} description={c.team.intro} />
            <TeamGrid people={people} />
          </div>
        </section>
      )}
      <section className="section section-dark">
        <div className="container">
          <SectionTitle eyebrow={locale === 'ar' ? 'منهجيتنا' : 'OUR APPROACH'} title={c.home.processTitle} />
          <div className="process-grid">
            {c.process.map((p, i) => (
              <div className="process-step" key={p.title}><span>0{i + 1}</span><h3>{p.title}</h3><p>{p.text}</p></div>
            ))}
          </div>
        </div>
      </section>
      <section className="section container">
        <div className="cta-panel">
          <div>
            <span className="eyebrow">{locale === 'ar' ? 'لنصنع شيئًا مفيدًا' : 'LET’S CREATE SOMETHING USEFUL'}</span>
            <h2>{c.home.ctaTitle}</h2>
            <p>{c.home.ctaText}</p>
          </div>
          <Link className="button button-light" href={`/${locale}/contact`}>{c.home.quote} <span aria-hidden="true">{arrow}</span></Link>
        </div>
      </section>
    </main>
  );
}
