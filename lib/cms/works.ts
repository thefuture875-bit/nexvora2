/**
 * A work entry: one thing NEXVORA has delivered, or one concept it proposes.
 *
 * The record is bilingual by construction, not by translation at render time:
 * every human field exists twice, `_ar` and `_en`, in the same row. Arabic is
 * written first in the admin because that is the language the owner works in.
 *
 * This file is pure: parsing, validation and mapping, no database and no Next.
 * The admin form, the SQL repository and the public pages all go through it, so
 * the rules a work obeys are stated once.
 */

export const WORK_KINDS = ['delivered', 'concept'] as const;
export type WorkKind = (typeof WORK_KINDS)[number];

/** The same sentence in both languages the site publishes. */
export type Bilingual = { ar: string; en: string };

/** A work as stored, in both languages. */
export type WorkRecord = {
  id: string;
  slug: string;
  kind: WorkKind;
  published: boolean;
  sortOrder: number;
  imageUrl: string | null;
  liveUrl: string | null;
  name: Bilingual;
  category: Bilingual;
  title: Bilingual;
  challenge: Bilingual;
  solution: Bilingual;
  tools: Bilingual;
  description: Bilingual;
  createdAt: string;
  updatedAt: string;
};

/** What a caller supplies to create or update a work. */
export type WorkInput = Omit<WorkRecord, 'id' | 'createdAt' | 'updatedAt'>;

/** A work as the public site needs it: one language, already chosen. */
export type PublicWork = {
  slug: string;
  kind: WorkKind;
  name: string;
  category: string;
  title: string;
  challenge: string;
  solution: string;
  tools: string;
  description: string;
  image: string | null;
  liveUrl: string | null;
};

/** The bilingual text fields, in the order the form shows them. */
export const TEXT_FIELDS = ['name', 'category', 'title', 'description', 'challenge', 'solution', 'tools'] as const;
export type TextField = (typeof TEXT_FIELDS)[number];

/** Fields a person fills in the admin. Used for error reporting and form ids. */
export type WorkField = 'slug' | 'kind' | 'sort_order' | 'image_url' | 'live_url' | `${TextField}_ar` | `${TextField}_en`;

export const WORK_LIMITS = {
  slug: 80,
  name: 90,
  category: 70,
  title: 160,
  challenge: 700,
  solution: 2400,
  tools: 220,
  description: 700,
  url: 500,
} as const;

/** A field is required in both languages, except tools, the image and the live link. */
export const REQUIRED_TEXT_FIELDS: readonly TextField[] = ['name', 'category', 'title', 'description', 'challenge', 'solution'];

/** Anything with a `get`: a FormData, a URLSearchParams, or a Map in a test. */
export type FormLike = { get(name: string): unknown };

/** What the form posts, before validation. */
export type WorkDraft = {
  slug: string;
  kind: string;
  published: boolean;
  sortOrder: string;
  imageUrl: string;
  liveUrl: string;
  text: Record<TextField, Bilingual>;
};

export type WorkValidation = { ok: true; value: WorkInput } | { ok: false; errors: WorkField[] };

const str = (value: unknown): string => (typeof value === 'string' ? value : value === null || value === undefined ? '' : String(value));

/** Trim, and collapse the blank-line runs a textarea collects. Nothing else is rewritten. */
export function cleanText(value: string): string {
  return value.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * A slug from a title: latin letters, digits and single hyphens. Arabic titles
 * produce an empty slug on purpose; the admin asks for one instead of inventing
 * a transliteration the owner did not choose.
 */
export function slugify(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, WORK_LIMITS.slug)
    .replace(/-+$/g, '');
}

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * An image is either a path inside this site (`/work/salon.png`) or an absolute
 * http(s) address. Anything else, a `javascript:` URL above all, is refused.
 */
export function isSafeImage(value: string): boolean {
  if (!value) return true;
  if (value.startsWith('/') && !value.startsWith('//')) return !/\s/.test(value);
  return /^https?:\/\/[^\s]+$/i.test(value);
}

export function isHttpUrl(value: string): boolean {
  return /^https?:\/\/[^\s]+$/i.test(value);
}

/** Read a posted form into a draft. Missing fields become empty strings, never undefined. */
export function draftFromForm(form: FormLike): WorkDraft {
  const text = {} as Record<TextField, Bilingual>;
  for (const field of TEXT_FIELDS) {
    text[field] = { ar: str(form.get(`${field}_ar`)), en: str(form.get(`${field}_en`)) };
  }
  const published = form.get('published');
  return {
    slug: str(form.get('slug')),
    kind: str(form.get('kind')),
    published: published === '1' || published === 'on' || published === 'true' || published === true,
    sortOrder: str(form.get('sort_order')),
    imageUrl: str(form.get('image_url')),
    liveUrl: str(form.get('live_url')),
    text,
  };
}

export function draftFromRecord(record: WorkRecord): WorkDraft {
  const text = {} as Record<TextField, Bilingual>;
  for (const field of TEXT_FIELDS) text[field] = { ...record[field] };
  return {
    slug: record.slug,
    kind: record.kind,
    published: record.published,
    sortOrder: String(record.sortOrder),
    imageUrl: record.imageUrl ?? '',
    liveUrl: record.liveUrl ?? '',
    text,
  };
}

/**
 * The one place a work is checked. A field is required in both languages or the
 * public page would print a heading with nothing under it, so a half-translated
 * entry cannot be saved.
 */
export function validateWork(draft: WorkDraft): WorkValidation {
  const errors: WorkField[] = [];
  const text = {} as Record<TextField, Bilingual>;
  for (const field of TEXT_FIELDS) {
    text[field] = { ar: cleanText(draft.text[field].ar), en: cleanText(draft.text[field].en) };
    const limit = WORK_LIMITS[field];
    for (const locale of ['ar', 'en'] as const) {
      const key = `${field}_${locale}` as WorkField;
      if (REQUIRED_TEXT_FIELDS.includes(field) && !text[field][locale]) errors.push(key);
      else if (text[field][locale].length > limit) errors.push(key);
    }
  }

  const rawSlug = cleanText(draft.slug);
  const slug = rawSlug ? slugify(rawSlug) : slugify(text.name.en);
  if (!slug || !SLUG_PATTERN.test(slug) || slug.length > WORK_LIMITS.slug) errors.push('slug');

  const kind: WorkKind = draft.kind === 'delivered' ? 'delivered' : 'concept';
  if (draft.kind && draft.kind !== 'delivered' && draft.kind !== 'concept') errors.push('kind');

  const imageUrl = cleanText(draft.imageUrl);
  if (!isSafeImage(imageUrl) || imageUrl.length > WORK_LIMITS.url) errors.push('image_url');

  const liveUrl = cleanText(draft.liveUrl);
  if (liveUrl && (!isHttpUrl(liveUrl) || liveUrl.length > WORK_LIMITS.url)) errors.push('live_url');

  const sortOrder = cleanText(draft.sortOrder);
  const order = sortOrder === '' ? 0 : Number(sortOrder);
  if (!Number.isInteger(order) || order < 0 || order > 100000) errors.push('sort_order');

  if (errors.length) return { ok: false, errors: [...new Set(errors)] };
  return {
    ok: true,
    value: {
      slug,
      kind,
      published: draft.published,
      sortOrder: order,
      imageUrl: imageUrl || null,
      liveUrl: liveUrl || null,
      ...text,
    },
  };
}

const iso = (value: unknown): string => {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string') return new Date(value).toISOString();
  return new Date(0).toISOString();
};

const text = (value: unknown): string => (typeof value === 'string' ? value : value === null || value === undefined ? '' : String(value));

/** A row from `site_works` as a record. Unknown shapes are read defensively, never thrown on. */
export function toWorkRecord(row: Record<string, unknown>): WorkRecord {
  const kind: WorkKind = row.kind === 'delivered' ? 'delivered' : 'concept';
  return {
    id: text(row.id),
    slug: text(row.slug),
    kind,
    published: row.published === true || row.published === 't',
    sortOrder: Number(row.sort_order ?? 0),
    imageUrl: row.image_url ? text(row.image_url) : null,
    liveUrl: row.live_url ? text(row.live_url) : null,
    name: { ar: text(row.name_ar), en: text(row.name_en) },
    category: { ar: text(row.category_ar), en: text(row.category_en) },
    title: { ar: text(row.title_ar), en: text(row.title_en) },
    challenge: { ar: text(row.challenge_ar), en: text(row.challenge_en) },
    solution: { ar: text(row.solution_ar), en: text(row.solution_en) },
    tools: { ar: text(row.tools_ar), en: text(row.tools_en) },
    description: { ar: text(row.description_ar), en: text(row.description_en) },
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

/** One record, one language: what a page renders. */
export function toPublicWork(record: WorkRecord, locale: 'ar' | 'en'): PublicWork {
  return {
    slug: record.slug,
    kind: record.kind,
    name: record.name[locale],
    category: record.category[locale],
    title: record.title[locale],
    challenge: record.challenge[locale],
    solution: record.solution[locale],
    tools: record.tools[locale],
    description: record.description[locale],
    image: record.imageUrl,
    liveUrl: record.liveUrl,
  };
}

/** Published work in the order the owner set, stable when two entries share an order. */
export function orderWorks(works: readonly WorkRecord[]): WorkRecord[] {
  return [...works].sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
}

/** The next order value: ten after the highest, so a gap is always available. */
export function nextSortOrder(works: readonly WorkRecord[]): number {
  return works.reduce((max, work) => Math.max(max, work.sortOrder), 0) + 10;
}
