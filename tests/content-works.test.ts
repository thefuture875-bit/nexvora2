import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  draftFromForm,
  isSafeImage,
  nextSortOrder,
  orderWorks,
  slugify,
  toPublicWork,
  toWorkRecord,
  validateWork,
  type WorkDraft,
} from '../lib/cms/works.ts';
import { validatePerson, toPublicPerson, toPersonRecord } from '../lib/cms/people.ts';

function form(values: Record<string, string>): { get(name: string): unknown } {
  return { get: (name: string) => values[name] };
}

const full = {
  name_ar: 'نظام إدارة صالون',
  name_en: 'Salon management system',
  category_ar: 'برمجيات',
  category_en: 'Software',
  title_ar: 'نظام يدير يوم الصالون',
  title_en: 'A system that runs the salon day',
  description_ar: 'وصف عربي.',
  description_en: 'An English description.',
  challenge_ar: 'التحدي',
  challenge_en: 'The challenge',
  solution_ar: 'الحل',
  solution_en: 'The solution',
  tools_ar: 'Next.js',
  tools_en: 'Next.js',
  kind: 'delivered',
  published: '1',
  sort_order: '10',
  slug: 'salon-system',
  image_url: '/work/salon.png',
  live_url: 'https://example.com',
};

test('a slug comes from latin words and stays empty for an Arabic-only title', () => {
  assert.equal(slugify('Ahmed Yousef Salon & Spa'), 'ahmed-yousef-salon-spa');
  assert.equal(slugify('  --Hello, World--  '), 'hello-world');
  assert.equal(slugify('نظام إدارة صالون'), '');
  assert.equal(slugify('Ünïcode Näme'), 'unicode-name');
});

test('an image may be a site path or an http address, and nothing else', () => {
  assert.equal(isSafeImage('/work/salon.png'), true);
  assert.equal(isSafeImage('https://cdn.example.com/a.png'), true);
  assert.equal(isSafeImage('javascript:alert(1)'), false);
  assert.equal(isSafeImage('//evil.example.com/a.png'), false);
  assert.equal(isSafeImage('data:image/png;base64,AAAA'), false);
  assert.equal(isSafeImage(''), true);
});

test('a complete entry validates, and the Arabic and English halves are both kept', () => {
  const draft = draftFromForm(form(full));
  const result = validateWork(draft);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.value.slug, 'salon-system');
  assert.equal(result.value.kind, 'delivered');
  assert.equal(result.value.published, true);
  assert.equal(result.value.sortOrder, 10);
  assert.equal(result.value.name.ar, 'نظام إدارة صالون');
  assert.equal(result.value.name.en, 'Salon management system');
  assert.equal(result.value.imageUrl, '/work/salon.png');
});

test('a half-translated entry is refused, field by field', () => {
  const draft = draftFromForm(form({ ...full, title_ar: '   ', solution_en: '' }));
  const result = validateWork(draft);
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.deepEqual(result.errors.sort(), ['solution_en', 'title_ar']);
});

test('tools are optional, everything a page prints a heading for is not', () => {
  const draft = draftFromForm(form({ ...full, tools_ar: '', tools_en: '' }));
  const result = validateWork(draft);
  assert.equal(result.ok, true);
});

test('a bad slug, a javascript image and a non-http live link are refused', () => {
  const draft = draftFromForm(form({ ...full, slug: '!!!', image_url: 'javascript:alert(1)', live_url: 'ftp://example.com' }));
  const result = validateWork(draft);
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.deepEqual(result.errors.sort(), ['image_url', 'live_url', 'slug']);
});

test('an empty slug is derived from the English name', () => {
  const draft = draftFromForm(form({ ...full, slug: '' }));
  const result = validateWork(draft);
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.value.slug, 'salon-management-system');
});

test('the kind flag only knows delivered and concept, and defaults to concept', () => {
  const draft: WorkDraft = draftFromForm(form({ ...full, kind: 'something-else' }));
  const result = validateWork(draft);
  assert.equal(result.ok, false);
  const clean = validateWork(draftFromForm(form({ ...full, kind: '' })));
  assert.equal(clean.ok, true);
  if (clean.ok) assert.equal(clean.value.kind, 'concept');
});

test('work is ordered by the number the owner set, then by age', () => {
  const base = toWorkRecord({ id: 'a', slug: 'a', sort_order: 20, created_at: '2026-01-02T00:00:00Z' });
  const first = toWorkRecord({ id: 'b', slug: 'b', sort_order: 10, created_at: '2026-01-03T00:00:00Z' });
  const twin = toWorkRecord({ id: 'c', slug: 'c', sort_order: 20, created_at: '2026-01-01T00:00:00Z' });
  assert.deepEqual(orderWorks([base, first, twin]).map((work) => work.id), ['b', 'c', 'a']);
  assert.equal(nextSortOrder([base, first, twin]), 30);
});

test('a row becomes a record and then one language of a page', () => {
  const record = toWorkRecord({
    id: '11111111-1111-1111-1111-111111111111',
    slug: 'salon-system',
    kind: 'delivered',
    published: true,
    sort_order: '10',
    image_url: '/work/salon.png',
    live_url: 'https://example.com',
    name_ar: 'نظام',
    name_en: 'System',
    category_ar: 'برمجيات',
    category_en: 'Software',
    title_ar: 'عنوان',
    title_en: 'Title',
    challenge_ar: 'ت',
    challenge_en: 'C',
    solution_ar: 'ح',
    solution_en: 'S',
    tools_ar: 'أدوات',
    tools_en: 'Tools',
    description_ar: 'و',
    description_en: 'D',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  });
  assert.equal(record.published, true);
  assert.equal(record.sortOrder, 10);
  const arabic = toPublicWork(record, 'ar');
  assert.equal(arabic.name, 'نظام');
  assert.equal(arabic.liveUrl, 'https://example.com');
  const english = toPublicWork(record, 'en');
  assert.equal(english.name, 'System');
  assert.equal(english.kind, 'delivered');
});

test('an unknown kind on an old row reads as a concept, never as delivered work', () => {
  assert.equal(toWorkRecord({ slug: 'x', kind: 'whatever' }).kind, 'concept');
});

test('a person is published in both languages or not at all', () => {
  const missingArabic = validatePerson({ published: true, blurbAr: '', blurbEn: 'English blurb', roleAr: 'مدير' });
  assert.equal(missingArabic.ok, false);
  if (!missingArabic.ok) assert.deepEqual(missingArabic.errors.sort(), ['blurb_ar']);

  const draft = validatePerson({ published: false, blurbAr: '', blurbEn: '', roleAr: '' });
  assert.equal(draft.ok, true);

  const complete = validatePerson({ published: true, blurbAr: 'نبذة', blurbEn: 'Blurb', roleAr: 'مدير تقني' });
  assert.equal(complete.ok, true);
});

test('a person shows the Arabic title and blurb on the Arabic page, and never shows unpublished people', () => {
  const record = toPersonRecord({
    slug: 'cto',
    name: 'Karim',
    name_ar: 'كريم',
    role: 'Chief Technology Officer',
    role_ar: 'المدير التقني',
    department: 'Technology',
    language: 'en',
    status: 'active',
    published: true,
    blurb_ar: 'يقود التقنية.',
    blurb_en: 'Leads technology.',
    sort_order: 0,
  });
  assert.equal(toPublicPerson(record, 'ar')?.role, 'المدير التقني');
  assert.equal(toPublicPerson(record, 'en')?.role, 'Chief Technology Officer');
  assert.equal(toPublicPerson({ ...record, published: false }, 'ar'), null);
});
