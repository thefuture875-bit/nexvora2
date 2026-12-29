import { NextResponse } from 'next/server';
import { getPool } from '@/lib/salon/db';

export const dynamic = 'force-dynamic';

/**
 * Delivery receipts from WhatsApp. Meta calls this with no tenant in hand, so
 * the provider's own message id is what finds the row.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const token = (process.env.WHATSAPP_VERIFY_TOKEN ?? '').trim();
  const mode = url.searchParams.get('hub.mode');
  const offered = url.searchParams.get('hub.verify_token');
  const challenge = url.searchParams.get('hub.challenge') ?? '';
  if (mode === 'subscribe' && token && offered === token) return new NextResponse(challenge, { status: 200 });
  return new NextResponse('forbidden', { status: 403 });
}

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const statuses: Array<{ id?: string; status?: string; errors?: Array<{ title?: string; message?: string }> }> = [];
  const entries = (payload as { entry?: Array<{ changes?: Array<{ value?: { statuses?: typeof statuses } }> }> }).entry ?? [];
  for (const entry of entries) {
    for (const change of entry.changes ?? []) {
      for (const status of change.value?.statuses ?? []) statuses.push(status);
    }
  }
  const client = await getPool().connect();
  try {
    for (const status of statuses) {
      const id = status.id ?? '';
      const state = status.status ?? '';
      const error = status.errors?.[0]?.title || status.errors?.[0]?.message || '';
      if (!id || !state) continue;
      await client.query('select salon.apply_whatsapp_status($1, $2, $3)', [id, state, error]);
    }
  } finally {
    client.release();
  }
  return NextResponse.json({ ok: true });
}
