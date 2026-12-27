import { LANG_COOKIE, parseLang } from '@/lib/world/i18n';

export const runtime = 'nodejs';

/** Switch the console's language. The choice is a cookie so the URL stays stable. */
export async function POST(request: Request): Promise<Response> {
  const type = request.headers.get('content-type') ?? '';
  let to = 'en';
  let next = '/world';
  if (/^(application\/x-www-form-urlencoded|multipart\/form-data)/i.test(type)) {
    const form = await new Response(request.body, { headers: { 'content-type': type } }).formData();
    to = String(form.get('to') ?? 'en');
    next = String(form.get('next') ?? '/world');
  }
  // Only ever redirect inside the world, never to another host.
  const target = next.startsWith('/world') && !next.startsWith('//') ? next : '/world';
  return new Response(null, {
    status: 303,
    headers: {
      location: target,
      'set-cookie': `${LANG_COOKIE}=${parseLang(to)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 365}`,
    },
  });
}
