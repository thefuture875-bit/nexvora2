import { meta } from '@/lib/seo';
import ProjectArt from '@/components/ProjectArt';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getContent, isLocale, locales } from '@/lib/content';

export const dynamicParams = true;

export function generateStaticParams() {
  return locales.flatMap((locale) => getContent(locale).projects.map((p) => ({ locale, slug: p.slug })));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  const p = getContent(locale).projects.find((x) => x.slug === slug);
  return p ? meta(locale, `/work/${slug}`, `${p.name} — ${p.title}`, p.description) : {};
}

export default async function ProjectPage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  const c = getContent(locale);
  const p = c.projects.find((x) => x.slug === slug);
  if (!p) notFound();
  const next = c.projects[(c.projects.indexOf(p) + 1) % c.projects.length];
  const backArrow = locale === 'ar' ? '→' : '←';
  return (
    <main className="page-main">
      <section className="page-hero container">
        <span className="tag">{c.portfolio.label}</span>
        <p className="project-category">{p.category}</p>
        <h1>{p.name}</h1>
        <p className="lead">{p.title}</p>
      </section>
      <section className="section container project-detail">
        <div className="project-detail-art"><ProjectArt slug={p.slug} /></div>
        <div className="project-detail-copy">
          <p>{p.description}</p>
          <h2>{c.portfolio.challenge}</h2>
          <p>{p.challenge}</p>
          <h2>{c.portfolio.solution}</h2>
          <p>{p.solution}</p>
          <h2>{c.portfolio.tools}</h2>
          <p>{p.tools}</p>
          <p className="muted-note">{locale === 'ar' ? 'هذا مشروع تصوري توضيحي وليس مشروعًا منفذًا لعميل.' : 'This is a demonstration concept, not a completed client engagement.'}</p>
          <Link className="text-link" href={`/${locale}/portfolio`}><span aria-hidden="true">{backArrow}</span> {c.portfolio.title}</Link>
        </div>
      </section>
      <nav className="container project-nav" aria-label={c.portfolio.title}>
        <Link className="text-link" href={`/${locale}/work/${next.slug}`}>{locale === 'ar' ? 'المشروع التالي' : 'Next project'}: {next.name}</Link>
        <Link className="button" href={`/${locale}/contact`}>{c.home.start}</Link>
      </nav>
    </main>
  );
}
