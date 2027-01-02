/**
 * The content the site shipped with, in the shape the pages now consume.
 *
 * It is the fallback when the store is empty or unreachable, and it is what the
 * store is seeded from, so the two can never drift: same source, same words.
 * No database is imported here, so a component may use it without pulling `pg`
 * into a browser bundle.
 */

import { getContent } from '../content.ts';
import type { PublicWork } from './works.ts';

export function staticWorks(locale: 'ar' | 'en'): PublicWork[] {
  return getContent(locale).projects.map((project) => ({
    slug: project.slug,
    kind: 'concept' as const,
    name: project.name,
    category: project.category,
    title: project.title,
    challenge: project.challenge,
    solution: project.solution,
    tools: project.tools,
    description: project.description,
    image: null,
    liveUrl: null,
  }));
}

export function staticWork(locale: 'ar' | 'en', slug: string): PublicWork | null {
  return staticWorks(locale).find((work) => work.slug === slug) ?? null;
}
