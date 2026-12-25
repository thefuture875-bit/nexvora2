import { createHash } from 'node:crypto';
import { limited } from './validate.ts';
const MAX = 5, WINDOW = 600;
// Shared limit through Upstash Redis REST when configured; otherwise per-instance memory only.
export async function isLimited(ip: string, env: Record<string, string | undefined> = process.env, fetcher: typeof fetch = fetch): Promise<boolean> {
  const url = env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN;
  if (!url || !token) return limited(ip);
  const key = `nexvora:contact:${createHash('sha256').update(ip).digest('hex')}`;
  try {
    const res = await fetcher(`${url.replace(/\/$/, '')}/pipeline`, {
      method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(3000),
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify([['INCR', key], ['EXPIRE', key, String(WINDOW), 'NX']]),
    });
    const data = await res.json();
    const count = data?.[0]?.result;
    if (!res.ok || typeof count !== 'number' || data[1]?.error) throw new Error('bad response');
    return count > MAX;
  } catch {
    console.error('Shared rate limiter unavailable; using in-memory fallback.');
    return limited(ip);
  }
}
