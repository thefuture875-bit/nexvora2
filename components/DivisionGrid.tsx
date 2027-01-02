import Link from 'next/link';
import type { Locale } from '@/lib/content';
import { getContent } from '@/lib/content';

/**
 * The company's work as a small number of large units rather than six equal
 * cards: each unit names what it covers and links to its own list of services.
 */
export default function DivisionGrid({ locale }: { locale: Locale }) {
  const c = getContent(locale);
  const arrow = locale === 'ar' ? '←' : '→';
  return (
    <div className="division-grid">
      {c.divisions.map((division, index) => {
        const services = c.servicesList.filter((service) => division.icons.includes(service.icon));
        return (
          <article className="division-card" key={division.key}>
            <span className="division-index">0{index + 1}</span>
            <h3>{division.title}</h3>
            <p>{division.intro}</p>
            <ul>
              {services.map((service) => <li key={service.title}>{service.title}</li>)}
            </ul>
            <Link className="text-link" href={`/${locale}/services#${division.key}`}>
              {c.nav.services} <span aria-hidden="true">{arrow}</span>
            </Link>
          </article>
        );
      })}
    </div>
  );
}
