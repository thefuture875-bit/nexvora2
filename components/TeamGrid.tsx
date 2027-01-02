import type { PublicPerson } from '@/lib/cms/people';

/** First letters of the first two words: works for Arabic and English names alike. */
function initials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((part) => part[0] ?? '').join('');
}

/** The published AI employees, in the owner's order. Drawn only when there is at least one. */
export default function TeamGrid({ people }: { people: PublicPerson[] }) {
  return (
    <div className="card-grid team-grid">
      {people.map((person) => (
        <article className="team-card" key={person.slug}>
          <span className="team-avatar" aria-hidden="true">{initials(person.name)}</span>
          <h3>{person.name}</h3>
          <p className="team-role">{person.role}</p>
          <p>{person.blurb}</p>
        </article>
      ))}
    </div>
  );
}
