/**
 * The AI people, as the public site is allowed to show them.
 *
 * The eight employees are owned by the world console: their prompts, models,
 * budgets and state live in `world_employees` and are edited there. This module
 * never writes to that table. It reads a person's identity from it and keeps
 * only what the company site needs in `site_people`, keyed by the employee's
 * slug: whether to show them, the Arabic job title, and the public blurb in both
 * languages. No employee record is copied, so there is nothing to fall out of
 * sync and nothing here can change how an employee works.
 */

import { cleanText, type FormLike } from './works.ts';

export type PersonRecord = {
  /** `world_employees.slug`; the reference, never a copy of the employee. */
  slug: string;
  name: string;
  nameAr: string;
  /** The English job title, from the world table. */
  role: string;
  /** The Arabic job title the owner writes for the public site. */
  roleAr: string;
  department: string;
  language: 'ar' | 'en';
  status: string;
  published: boolean;
  blurbAr: string;
  blurbEn: string;
  sortOrder: number;
};

/** One person, one language: what a page renders. */
export type PublicPerson = { slug: string; name: string; role: string; blurb: string };

export type PersonInput = { published: boolean; blurbAr: string; blurbEn: string; roleAr: string };
export type PersonField = 'blurb_ar' | 'blurb_en' | 'role_ar';
export type PersonValidation = { ok: true; value: PersonInput } | { ok: false; errors: PersonField[] };

export const PERSON_LIMITS = { blurb: 400, role: 80 } as const;

const str = (value: unknown): string => (typeof value === 'string' ? value : value === null || value === undefined ? '' : String(value));

export function personDraftFromForm(form: FormLike): PersonInput {
  const published = form.get('published');
  return {
    published: published === '1' || published === 'on' || published === 'true' || published === true,
    blurbAr: str(form.get('blurb_ar')),
    blurbEn: str(form.get('blurb_en')),
    roleAr: str(form.get('role_ar')),
  };
}

/**
 * A person appears on the site in both languages or in neither: publishing with
 * an empty Arabic blurb would put an English paragraph on the Arabic page.
 */
export function validatePerson(draft: PersonInput): PersonValidation {
  const value: PersonInput = {
    published: draft.published,
    blurbAr: cleanText(draft.blurbAr),
    blurbEn: cleanText(draft.blurbEn),
    roleAr: cleanText(draft.roleAr),
  };
  const errors: PersonField[] = [];
  if (value.blurbAr.length > PERSON_LIMITS.blurb) errors.push('blurb_ar');
  if (value.blurbEn.length > PERSON_LIMITS.blurb) errors.push('blurb_en');
  if (value.roleAr.length > PERSON_LIMITS.role) errors.push('role_ar');
  if (value.published) {
    if (!value.blurbAr) errors.push('blurb_ar');
    if (!value.blurbEn) errors.push('blurb_en');
    if (!value.roleAr) errors.push('role_ar');
  }
  if (errors.length) return { ok: false, errors: [...new Set(errors)] };
  return { ok: true, value };
}

const text = (value: unknown): string => (typeof value === 'string' ? value : value === null || value === undefined ? '' : String(value));

export function toPersonRecord(row: Record<string, unknown>): PersonRecord {
  return {
    slug: text(row.slug),
    name: text(row.name),
    nameAr: text(row.name_ar),
    role: text(row.role),
    roleAr: text(row.role_ar),
    department: text(row.department),
    language: row.language === 'ar' ? 'ar' : 'en',
    status: text(row.status) || 'active',
    published: row.published === true || row.published === 't',
    blurbAr: text(row.blurb_ar),
    blurbEn: text(row.blurb_en),
    sortOrder: Number(row.sort_order ?? 0),
  };
}

/** The person as the site shows them, or null when there is nothing to show in this language. */
export function toPublicPerson(record: PersonRecord, locale: 'ar' | 'en'): PublicPerson | null {
  if (!record.published) return null;
  const name = locale === 'ar' ? record.nameAr || record.name : record.name;
  const role = locale === 'ar' ? record.roleAr || record.role : record.role;
  const blurb = locale === 'ar' ? record.blurbAr : record.blurbEn;
  if (!name || !blurb) return null;
  return { slug: record.slug, name, role, blurb };
}
