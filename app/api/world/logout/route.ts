import { handleLogout } from '@/lib/world/console';

export const runtime = 'nodejs';

export async function POST(request: Request): Promise<Response> {
  return handleLogout(request);
}
