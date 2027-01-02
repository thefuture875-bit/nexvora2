import type { Locale } from '@/lib/content';
import { getContent } from '@/lib/content';
import ServiceIcon from './ServiceIcon';

export default function ServiceGrid({ locale, compact = false, icons }: { locale: Locale; compact?: boolean; icons?: readonly string[] }) {
  const c = getContent(locale);
  const services = icons ? c.servicesList.filter((service) => icons.includes(service.icon)) : c.servicesList;
  return (
    <div className="card-grid services-grid">
      {services.map((s, i) => (
        <article className="service-card" key={s.title}>
          <span className="service-icon" aria-hidden="true">
            <ServiceIcon name={s.icon} />
          </span>
          <span className="card-index">0{i + 1}</span>
          <h3>{s.title}</h3>
          <p>{s.short}</p>
          {!compact && <ul>{s.items.map((x) => <li key={x}>{x}</li>)}</ul>}
        </article>
      ))}
    </div>
  );
}
