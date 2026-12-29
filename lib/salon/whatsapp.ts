import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import type { PoolClient } from 'pg';
import { one } from './db.ts';
import template from './whatsapp-template.json';

/**
 * WhatsApp Business Cloud API, per salon. Every salon connects its own business
 * number and its own token; nothing here falls back to another tenant's
 * credentials, and the token is stored encrypted rather than in a file.
 *
 * The template below is the same definition that gets submitted to Meta: if the
 * two ever disagree, Meta rejects the send and the row records the rejection.
 */
export const TEMPLATE = template;
export const TEMPLATE_VARIABLES = template.variables.length;
export const GRAPH = 'https://graph.facebook.com/v21.0';

function key(env: Record<string, string | undefined> = process.env): Buffer {
  const secret = (env.SALON_WHATSAPP_KEY || env.SALON_SESSION_SECRET || env.WORLD_SESSION_SECRET || env.SALON_DATABASE_URL || env.DATABASE_URL || '').trim();
  if (!secret) throw new Error('salon: no secret available to encrypt WhatsApp credentials');
  return scryptSync(secret, 'nexvora-salon-whatsapp', 32);
}

export function encryptSecret(value: string, env: Record<string, string | undefined> = process.env): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(env), iv);
  const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), data.toString('base64url')].join(':');
}

export function decryptSecret(stored: string, env: Record<string, string | undefined> = process.env): string {
  const parts = (stored ?? '').split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') return '';
  try {
    const decipher = createDecipheriv('aes-256-gcm', key(env), Buffer.from(parts[1], 'base64url'));
    decipher.setAuthTag(Buffer.from(parts[2], 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(parts[3], 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

export type WhatsappAccount = {
  salon_id: string;
  waba_id: string;
  phone_number_id: string;
  display_phone: string;
  token_encrypted: string;
  template_name: string;
  template_lang: string;
  connected_at: string | null;
  last_error: string;
};

export async function whatsappAccount(client: PoolClient): Promise<WhatsappAccount | null> {
  return one<WhatsappAccount>(
    client,
    `select salon_id, waba_id, phone_number_id, display_phone, token_encrypted, template_name, template_lang, connected_at, last_error
       from salon.whatsapp_accounts limit 1`,
    [],
  );
}

export async function saveWhatsappAccount(
  client: PoolClient,
  input: { salonId: string; wabaId: string; phoneNumberId: string; displayPhone: string; token: string; templateName?: string; templateLang?: string },
): Promise<void> {
  await client.query(
    `insert into salon.whatsapp_accounts (salon_id, waba_id, phone_number_id, display_phone, token_encrypted, template_name, template_lang, connected_at, last_error, updated_at)
     values ($1,$2,$3,$4,$5,$6,$7, now(), '', now())
     on conflict (salon_id) do update
       set waba_id = excluded.waba_id,
           phone_number_id = excluded.phone_number_id,
           display_phone = excluded.display_phone,
           token_encrypted = case when excluded.token_encrypted = '' then salon.whatsapp_accounts.token_encrypted else excluded.token_encrypted end,
           template_name = excluded.template_name,
           template_lang = excluded.template_lang,
           connected_at = now(),
           last_error = '',
           updated_at = now()`,
    [
      input.salonId,
      input.wabaId.trim(),
      input.phoneNumberId.trim(),
      input.displayPhone.trim(),
      input.token.trim() ? encryptSecret(input.token.trim()) : '',
      (input.templateName || TEMPLATE.name).trim(),
      (input.templateLang || TEMPLATE.language).trim(),
    ],
  );
}

export async function disconnectWhatsapp(client: PoolClient): Promise<void> {
  await client.query('delete from salon.whatsapp_accounts', []);
}

export type SendResult = { ok: true; providerId: string } | { ok: false; error: string; retryable: boolean };

/** Codes Meta returns when the message itself was rejected, not when the network hiccuped. */
const PERMANENT = new Set([100, 131008, 131009, 131021, 131026, 131047, 132000, 132001, 132005, 132007, 132012, 132015, 132016, 190, 200, 368]);

/** 01xxxxxxxxx becomes 201xxxxxxxxx; anything already international is left alone. */
export function toInternational(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('20')) return digits;
  if (digits.startsWith('0')) return `20${digits.slice(1)}`;
  return digits;
}

export async function sendTemplate(
  account: Pick<WhatsappAccount, 'phone_number_id' | 'token_encrypted'>,
  toPhone: string,
  params: string[],
  templateName = TEMPLATE.name,
  templateLang = TEMPLATE.language,
): Promise<SendResult> {
  const token = decryptSecret(account.token_encrypted);
  if (!token || !account.phone_number_id) return { ok: false, error: 'credentials missing or unreadable', retryable: false };

  let response: Response;
  try {
    response = await fetch(`${GRAPH}/${account.phone_number_id}/messages`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: toInternational(toPhone),
        type: 'template',
        template: {
          name: templateName,
          language: { code: templateLang },
          components: [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text })) }],
        },
      }),
    });
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'network error', retryable: true };
  }

  const raw = await response.text();
  if (response.ok) {
    try {
      const parsed = JSON.parse(raw) as { messages?: Array<{ id?: string }> };
      const id = parsed.messages?.[0]?.id ?? '';
      if (id) return { ok: true, providerId: id };
      return { ok: false, error: 'provider accepted the request without a message id', retryable: true };
    } catch {
      return { ok: false, error: 'unreadable provider response', retryable: true };
    }
  }

  let message = raw.slice(0, 300);
  let code = 0;
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string; code?: number } };
    if (parsed.error?.message) message = parsed.error.message.slice(0, 300);
    if (typeof parsed.error?.code === 'number') code = parsed.error.code;
  } catch {
    // keep the raw text
  }
  const retryable = !PERMANENT.has(code) && (response.status === 429 || response.status >= 500 || code === 4 || code === 131000 || code === 131016);
  return { ok: false, error: `${response.status}: ${message}`, retryable };
}
