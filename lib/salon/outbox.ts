import type { PoolClient } from 'pg';
import { many } from './db.ts';
import { TEMPLATE, sendTemplate, whatsappAccount } from './whatsapp.ts';

/**
 * The outbox. A message is written before anything is sent, and its status is
 * whatever the provider last told us: queued, sent, delivered, read or failed.
 * A transient failure keeps it queued with a backoff; a rejected template is
 * final, because retrying it would only produce the same rejection.
 */

export type OutboxRow = {
  id: string;
  to_phone: string;
  body: string;
  status: string;
  attempts: number;
  template_name: string;
  template_lang: string;
  template_params: string[];
  error: string;
  created_at: string;
  provider_message_id: string;
};

const MAX_ATTEMPTS = 4;

function backoffMinutes(attempts: number): number {
  return [2, 10, 60, 240][Math.min(attempts, 3)] ?? 240;
}

export async function enqueue(
  client: PoolClient,
  input: { salonId: string; bookingId: string; phone: string; body: string; params: string[] },
): Promise<{ id: string; status: string } | null> {
  const { rows } = await client.query<{ id: string }>(
    `insert into salon.messages (salon_id, booking_id, channel, to_phone, body, status, provider, template_name, template_lang, template_params)
     values ($1, $2, 'whatsapp', $3, $4, 'queued', 'whatsapp-cloud', $5, $6, $7::jsonb) returning id`,
    [input.salonId, input.bookingId, input.phone, input.body, TEMPLATE.name, TEMPLATE.language, JSON.stringify(input.params)],
  );
  const row = rows[0];
  if (!row) return null;
  const status = await attemptSend(client, row.id);
  return { id: row.id, status };
}

export async function attemptSend(client: PoolClient, messageId: string): Promise<'sent' | 'queued' | 'failed' | 'skipped'> {
  const account = await whatsappAccount(client);
  if (!account) return 'skipped';

  const { rows } = await client.query<OutboxRow>(
    `select id, to_phone, body, status, attempts, template_name, template_lang, template_params, error, created_at, provider_message_id
       from salon.messages where id = $1`,
    [messageId],
  );
  const row = rows[0];
  if (!row) return 'skipped';
  if (row.status === 'sent' || row.status === 'delivered' || row.status === 'read') return 'sent';

  const result = await sendTemplate(account, row.to_phone, row.template_params ?? [], row.template_name || TEMPLATE.name, row.template_lang || TEMPLATE.language);
  const attempts = row.attempts + 1;

  if (result.ok) {
    await client.query(
      `update salon.messages set status = 'sent', provider_message_id = $2, attempts = $3, error = '', status_updated_at = now(), next_attempt_at = null, sent_at = now() where id = $1`,
      [messageId, result.providerId, attempts],
    );
    return 'sent';
  }

  if (result.retryable && attempts < MAX_ATTEMPTS) {
    await client.query(
      `update salon.messages set status = 'queued', attempts = $2, error = $3, next_attempt_at = now() + ($4 || ' minutes')::interval, status_updated_at = now() where id = $1`,
      [messageId, attempts, result.error, String(backoffMinutes(attempts))],
    );
    return 'queued';
  }

  await client.query(
    `update salon.messages set status = 'failed', attempts = $2, error = $3, status_updated_at = now(), next_attempt_at = null where id = $1`,
    [messageId, attempts, result.error],
  );
  await client.query('update salon.whatsapp_accounts set last_error = $1, updated_at = now()', [result.error]);
  return 'failed';
}

/** Sends everything this salon has waiting, oldest first. */
export async function flushOutbox(client: PoolClient, limit = 25): Promise<{ sent: number; queued: number; failed: number; skipped: number }> {
  const account = await whatsappAccount(client);
  if (!account) return { sent: 0, queued: 0, failed: 0, skipped: 0 };
  const pending = await many<{ id: string }>(
    client,
    `select id from salon.messages
      where status = 'queued' and attempts < $1 and (next_attempt_at is null or next_attempt_at <= now())
      order by created_at limit $2`,
    [MAX_ATTEMPTS, limit],
  );
  const totals = { sent: 0, queued: 0, failed: 0, skipped: 0 };
  for (const row of pending) {
    const outcome = await attemptSend(client, row.id);
    totals[outcome] += 1;
  }
  return totals;
}
