import { meta } from '@/lib/seo';
import ProjectArt from '@/components/ProjectArt';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getContent, isLocale, locales } from '@/lib/content';
import { publicWork, publicWorks } from '@/lib/cms/store';

export const dynamic = 'force-dynamic';
export const dynamicParams = true;

export function generateStaticParams() {
  return locales.flatMap((locale) => getContent(locale).projects.map((p) => ({ locale, slug: p.slug })));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  const work = await publicWork(locale, slug);
  return work ? meta(locale, `/work/${slug}`, `${work.name} — ${work.title}`, work.description) : {};
}

export default async function ProjectPage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  const c = getContent(locale);
  const [work, { works }] = await Promise.all([publicWork(locale, slug), publicWorks(locale)]);
  if (!work) notFound();
  const index = works.findIndex((item) => item.slug === work.slug);
  const next = works.length > 1 ? works[(index + 1) % works.length] : null;
  const backArrow = locale === 'ar' ? '→' : '←';
  const delivered = work.kind === 'delivered';
  return (
    <main className="page-main">
      <section className="page-hero container">
        <span className="tag">{delivered ? c.portfolio.labelDelivered : c.portfolio.label}</span>
        <p className="project-category">{work.category}</p>
        <h1>{work.name}</h1>
        <p className="lead">{work.title}</p>
        {work.liveUrl && (
          <p className="hero-actions">
            <a className="button" href={work.liveUrl} target="_blank" rel="noreferrer noopener">{c.portfolio.visit} <span aria-hidden="true">↗</span></a>
          </p>
        )}
      </section>
      <section className="section container project-detail">
        <div className={work.image ? 'project-detail-art has-image' : 'project-detail-art'}>
          <ProjectArt slug={work.slug} image={work.image} alt={work.name} />
        </div>
        <div className="project-detail-copy">
          <p>{work.description}</p>
          <h2>{c.portfolio.challenge}</h2>
          <p>{work.challenge}</p>
          <h2>{c.portfolio.solution}</h2>
          <p>{work.solution}</p>
          {work.tools && (<><h2>{c.portfolio.tools}</h2><p>{work.tools}</p></>)}
          {!delivered && <p className="muted-note">{locale === 'ar' ? 'هذا مشروع تصوري توضيحي وليس مشروعًا منفذًا لعميل.' : 'This is a demonstration concept, not a completed client engagement.'}</p>}
          <Link className="text-link" href={`/${locale}/portfolio`}><span aria-hidden="true">{backArrow}</span> {c.portfolio.title}</Link>
        </div>
      </section>
      <nav className="container project-nav" aria-label={c.portfolio.title}>
        {next ? <Link className="text-link" href={`/${locale}/work/${next.slug}`}>{locale === 'ar' ? 'المشروع التالي' : 'Next project'}: {next.name}</Link> : <span />}
        <Link className="button" href={`/${locale}/contact`}>{c.home.quote}</Link>
      </nav>
    </main>
  );
}
