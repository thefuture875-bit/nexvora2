import { authConfigFromEnv } from '@/lib/world/auth';
import { handleTaskAction } from '@/lib/world/console';
import { sharedRepository } from '@/lib/world/server';

export const runtime = 'nodejs';
/** A retry runs the model again, so it needs the same room as task creation. */
export const maxDuration = 300;

export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await context.params;
  return handleTaskAction(request, { repository: sharedRepository(), auth: authConfigFromEnv() }, id);
}
