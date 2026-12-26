import ProjectArt from './ProjectArt';
import Link from 'next/link';
import type { Locale } from '@/lib/content';
import { getContent } from '@/lib/content';

export default function ProjectGrid({ locale }: { locale: Locale }) {
  const c = getContent(locale);
  const arrow = locale === 'ar' ? '←' : '→';
  return (
    <div className="card-grid project-grid">
      {c.projects.map((p, i) => (
        <article className={`project-card project-${i + 1}`} key={p.slug}>
          <div className="project-art" aria-hidden="true">
            <ProjectArt slug={p.slug} />
          </div>
          <span className="tag">{c.portfolio.label}</span>
          <p className="project-category">{p.category}</p>
          <h3>{p.name}</h3>
          <p>{p.title}</p>
          <Link className="text-link" href={`/${locale}/work/${p.slug}`}>
            {c.portfolio.view} <span aria-hidden="true">{arrow}</span>
          </Link>
        </article>
      ))}
    </div>
  );
}
