import { authConfigFromEnv } from '@/lib/world/auth';
import { handleCreateRun } from '@/lib/world/console';
import { sharedRepository } from '@/lib/world/server';

export const runtime = 'nodejs';
/**
 * A run is several model calls, one after another: a plan, up to four steps,
 * a review of each and a report. The pipeline stops itself at its own time
 * limit before this one, so the answer always comes back from the same request.
 */
export const maxDuration = 300;

export async function POST(request: Request): Promise<Response> {
  return handleCreateRun(request, { repository: sharedRepository(), auth: authConfigFromEnv() });
}
