import { authConfigFromEnv } from '@/lib/world/auth';
import { handleCreateTask } from '@/lib/world/console';
import { sharedRepository } from '@/lib/world/server';

export const runtime = 'nodejs';
/** A run can take a while: the gateway allows 45s per attempt, so give the function room. */
export const maxDuration = 300;

export async function POST(request: Request): Promise<Response> {
  return handleCreateTask(request, { repository: sharedRepository(), auth: authConfigFromEnv() });
}
