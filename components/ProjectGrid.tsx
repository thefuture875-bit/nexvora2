import ProjectArt from './ProjectArt';
import Link from 'next/link';
import type { Locale } from '@/lib/content';
import { getContent } from '@/lib/content';
import { staticWorks } from '@/lib/cms/static';
import type { PublicWork } from '@/lib/cms/works';

/**
 * The portfolio grid. It draws whatever it is given; the page decides whether
 * that came from the database or from the static fallback, so this component
 * keeps its look and knows nothing about storage.
 */
export default function ProjectGrid({ locale, works, limit }: { locale: Locale; works?: PublicWork[]; limit?: number }) {
  const c = getContent(locale);
  const arrow = locale === 'ar' ? '←' : '→';
  const items = (works ?? staticWorks(locale)).slice(0, limit ?? undefined);
  return (
    <div className="card-grid project-grid">
      {items.map((p, i) => (
        <article className={`project-card project-${i + 1}`} key={p.slug}>
          <div className={p.image ? 'project-art has-image' : 'project-art'} aria-hidden={p.image ? undefined : true}>
            <ProjectArt slug={p.slug} image={p.image} alt={p.name} />
          </div>
          <span className="tag">{p.kind === 'delivered' ? c.portfolio.labelDelivered : c.portfolio.label}</span>
          <p className="project-category">{p.category}</p>
          <h3>{p.name}</h3>
          <p>{p.title}</p>
          <Link className="text-link" href={`/${locale}/work/${p.slug}`}>
            {p.kind === 'delivered' ? c.portfolio.viewWork : c.portfolio.view} <span aria-hidden="true">{arrow}</span>
          </Link>
        </article>
      ))}
    </div>
  );
}
