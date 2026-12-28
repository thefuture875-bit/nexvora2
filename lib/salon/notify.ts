import type { PoolClient } from 'pg';
import { siteUrl } from '@/lib/seo';

/**
 * The confirmation a client keeps. It is built once, stored in `salon.messages`
 * with the number it goes to, and only then offered to a provider. Storing it
 * first means a booking is never confirmed silently: if no provider is set up,
 * the message sits in the salon's list and the desk sends it in one tap.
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

export type Delivery = { status: 'sent' | 'queued' | 'failed'; provider: string; error: string };

/**
 * WhatsApp Cloud API when the deployment has credentials, otherwise the message
 * stays queued for the desk. Nothing here pretends to have sent anything.
 */
export async function deliverWhatsApp(phone: string, body: string, env: Record<string, string | undefined> = process.env): Promise<Delivery> {
  const phoneId = (env.WHATSAPP_PHONE_ID ?? '').trim();
  const token = (env.WHATSAPP_TOKEN ?? '').trim();
  if (!phoneId || !token) return { status: 'queued', provider: 'none', error: '' };
  try {
    const response = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ messaging_product: 'whatsapp', to: `20${phone.replace(/^0/, '')}`, type: 'text', text: { body } }),
    });
    if (!response.ok) {
      const text = await response.text();
      return { status: 'failed', provider: 'whatsapp-cloud', error: text.slice(0, 300) };
    }
    return { status: 'sent', provider: 'whatsapp-cloud', error: '' };
  } catch (error) {
    return { status: 'failed', provider: 'whatsapp-cloud', error: error instanceof Error ? error.message : 'send failed' };
  }
}

export async function recordMessage(
  client: PoolClient,
  input: { salonId: string; bookingId: string; phone: string; body: string },
): Promise<{ id: string; status: string; provider: string; error: string } | null> {
  const delivery = await deliverWhatsApp(input.phone, input.body);
  const { rows } = await client.query<{ id: string }>(
    `insert into salon.messages (salon_id, booking_id, channel, to_phone, body, status, provider, error, sent_at)
     values ($1, $2, 'whatsapp', $3, $4, $5, $6, $7, $8) returning id`,
    [input.salonId, input.bookingId, input.phone, input.body, delivery.status, delivery.provider, delivery.error, delivery.status === 'sent' ? new Date().toISOString() : null],
  );
  const row = rows[0];
  return row ? { id: row.id, status: delivery.status, provider: delivery.provider, error: delivery.error } : null;
}
