import { authConfigFromEnv, requireSession } from '@/lib/world/auth';
import { loadOfficeState } from '@/lib/world/office';
import { sharedRepository } from '@/lib/world/server';

export const runtime = 'nodejs';
/** One read per poll: no caching anywhere in the chain. */
export const dynamic = 'force-dynamic';

/**
 * What the office polls.
 *
 * The page draws its first frame on the server, then asks this route for the
 * same shape every few seconds. Polling, not a socket: the run happens in
 * another serverless instance, the database is the only shared thing, and a
 * poll that fails is a sentence on the page instead of a dead channel.
 *
 * A failed read answers 503 with the same classified failure the console draws,
 * so the room can say "the database is unreachable" in the owner's language
 * rather than freezing on the last frame it had.
 */
export async function GET(request: Request): Promise<Response> {
  const auth = authConfigFromEnv();
  const session = requireSession(request, { secret: auth.sessionSecret ?? '' });
  if (!session.valid) return json({ ok: false, reason: 'unauthenticated' }, 401);

  const state = await loadOfficeState({ repository: () => sharedRepository() });
  if (state.status === 'ready') return json({ ok: true, view: state.view }, 200);
  if (state.status === 'no_database') return json({ ok: false, reason: 'no_database' }, 200);
  return json({ ok: false, reason: 'failed', failure: state.failure }, 503);
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}
