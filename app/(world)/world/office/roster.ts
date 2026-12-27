/**
 * How each member of the roster looks, and what their job is called in Arabic.
 *
 * One table, two readers: the 3D room takes the colours, the panel and the dock
 * take the hex strings and the translated titles. A new employee with a slug
 * nobody listed here still gets a desk and a colour from the fallback, so the
 * room never depends on this table being complete.
 */

export type Look = { color: number; hair: number; suit: number; shirt: number; hex: string };

export const ROLE_LOOKS: Record<string, Look> = {
  ceo: { color: 0xe0b04a, hair: 0x241f2e, suit: 0x1b2440, shirt: 0xf6f2e6, hex: '#e0b04a' },
  cto: { color: 0x7d6cf0, hair: 0x2b2352, suit: 0x1a1b3c, shirt: 0xf0eefb, hex: '#7d6cf0' },
  cmo: { color: 0xef4b5e, hair: 0x3a2226, suit: 0x33161f, shirt: 0xf8eef0, hex: '#ef4b5e' },
  cfo: { color: 0x35d0ba, hair: 0x3a2a2a, suit: 0x123a3c, shirt: 0xeef8f6, hex: '#35d0ba' },
  coo: { color: 0x37b6ff, hair: 0x1d2333, suit: 0x122a44, shirt: 0xeaf4ff, hex: '#37b6ff' },
  cdo: { color: 0xf472b6, hair: 0x2f2233, suit: 0x2b1730, shirt: 0xfdeef6, hex: '#f472b6' },
  cro: { color: 0x8bd450, hair: 0x24291d, suit: 0x1c2a15, shirt: 0xf2f8ea, hex: '#8bd450' },
  clo: { color: 0xd0d4dc, hair: 0x2a2d33, suit: 0x1f2430, shirt: 0xf6f7fa, hex: '#d0d4dc' },
  /* MY, the owner: a dark suit and a champagne accent, so he is not a ninth
     department colour but still reads as the one in charge. */
  owner: { color: 0xe8c877, hair: 0x2b2620, suit: 0x141821, shirt: 0xf7f3e8, hex: '#e8c877' },
};

export const FALLBACK_LOOK: Look = { color: 0x9aa4b2, hair: 0x22262e, suit: 0x1a1f28, shirt: 0xf2f4f8, hex: '#9aa4b2' };

export function lookFor(slug: string): Look {
  return ROLE_LOOKS[slug] ?? FALLBACK_LOOK;
}

/** The departments the roster seeds, in Arabic. Anything else is shown as stored. */
const DEPARTMENT_AR: Record<string, string> = {
  Executive: 'الإدارة',
  Technology: 'التقنية',
  Marketing: 'التسويق',
  Finance: 'المالية',
  Operations: 'العمليات',
  Design: 'التصميم',
  Research: 'الأبحاث',
  'Legal & Compliance': 'القانونية والامتثال',
};

/** The job titles the roster seeds, in Arabic. Anything else is shown as stored. */
const ROLE_AR: Record<string, string> = {
  'Chief Executive Officer': 'الرئيس التنفيذي',
  'Chief Technology Officer': 'مدير التقنية',
  'Chief Marketing Officer': 'مديرة التسويق',
  'Chief Financial Officer': 'المدير المالي',
  'Chief Operating Officer': 'مديرة العمليات',
  'Chief Design Officer': 'مديرة التصميم',
  'Chief Research Officer': 'مدير الأبحاث',
  'Chief Legal and Compliance Officer': 'مديرة الشؤون القانونية والامتثال',
};

export function departmentLabel(lang: 'ar' | 'en', department: string): string {
  return lang === 'ar' ? (DEPARTMENT_AR[department] ?? department) : department;
}

export function roleLabel(lang: 'ar' | 'en', role: string): string {
  return lang === 'ar' ? (ROLE_AR[role] ?? role) : role;
}
