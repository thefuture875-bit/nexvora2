import { authConfigFromEnv } from '@/lib/world/auth';
import { handleLogin } from '@/lib/world/console';

export const runtime = 'nodejs';

export async function POST(request: Request): Promise<Response> {
  return handleLogin(request, { repository: null, auth: authConfigFromEnv() });
}
