import { authConfigFromEnv } from '@/lib/world/auth';
import { handleRecover } from '@/lib/world/console';
import { sharedRepository } from '@/lib/world/server';

export const runtime = 'nodejs';

/**
 * Close runs whose instance died mid-task.
 *
 * Owner-only, and deliberately not a cron: task creation applies the same rule,
 * so the console heals itself without a new secret to keep.
 */
export async function POST(request: Request): Promise<Response> {
  return handleRecover(request, { repository: sharedRepository(), auth: authConfigFromEnv() });
}
