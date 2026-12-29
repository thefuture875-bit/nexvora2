import { siteUrl } from '@/lib/seo';

/**
 * The confirmation a client keeps. Its text is what the client reads on their
 * link; its parameters are the same facts, in the order the Meta template
 * declares, so the message that goes out and the message on the page can never
 * drift apart.
 */

export type ConfirmationLine = { name: string; startsAt: string; minutes: number };

export type Confirmation = {
  salonName: string;
  salonAddress: string;
  salonPhone: string;
  clientName: string;
  slug: string;
  token: string;
  packageName?: string;
  lines: ConfirmationLine[];
  total: number;
};

const TZ = 'Africa/Cairo';
const money = (value: number) => `${new Intl.NumberFormat('ar-EG-u-nu-latn', { maximumFractionDigits: 0 }).format(value)} ج.م`;
const clock = (value: string) => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: true }).format(new Date(value));
const day = (value: string) => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(value));

export function bookingLink(slug: string, token: string): string {
  return `${siteUrl}/book/${slug}/b/${token}`;
}

export function confirmationBody(input: Confirmation): string {
  const rows = input.lines.map((line) => `• ${clock(line.startsAt)} — ${line.name} (${line.minutes} دقيقة)`);
  return [
    `تم تأكيد حجزك في ${input.salonName}`,
    `الاسم: ${input.clientName}`,
    input.packageName ? `الباقة: ${input.packageName}` : `الخدمة: ${input.lines[0]?.name ?? ''}`,
    `اليوم: ${input.lines[0] ? day(input.lines[0].startsAt) : ''}`,
    ...rows,
    `الإجمالي: ${money(input.total)}`,
    `العنوان: ${input.salonAddress}`,
    `للتأكيد أو الإلغاء: ${bookingLink(input.slug, input.token)}`,
  ].filter(Boolean).join('\n');
}

/** The same eight variables the Meta template declares, in the same order. */
export function confirmationParams(input: Confirmation): string[] {
  const rows = input.lines.map((line) => `${clock(line.startsAt)} — ${line.name}`);
  return [
    input.salonName,
    input.clientName,
    input.packageName ? `الباقة: ${input.packageName}` : `الخدمة: ${input.lines[0]?.name ?? ''}`,
    input.lines[0] ? day(input.lines[0].startsAt) : '',
    rows.join('\n'),
    money(input.total),
    input.salonAddress,
    bookingLink(input.slug, input.token),
  ];
}
