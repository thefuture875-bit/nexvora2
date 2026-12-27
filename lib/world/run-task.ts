import { callModel, type GatewayDeps } from './ai/gateway.ts';
import { WorldError } from './errors.ts';
import type { Task } from './types.ts';

export type RunTaskDeps = GatewayDeps;

export type RunTaskOutcome = {
  /** False when another caller had already claimed the task, so this run did nothing. */
  ran: boolean;
  reason: 'claim_lost' | null;
  /** The task as it stands afterwards, or null if the id does not exist. */
  task: Task | null;
};

function messageOf(error: unknown): string {
  if (error instanceof WorldError) return error.message;
  if (error instanceof Error) return error.message;
  return String(error);
}

/**
 * Run one queued task end to end: claim it, call the employee's model, and write
 * the output and totals back.
 *
 * The claim is a conditional update, so two callers racing on the same task
 * cannot both run it: the loser gets `{ ran: false, reason: 'claim_lost' }` and
 * no model call. A failure is written onto the task rather than thrown, so the
 * record of what happened survives; only a broken repository throws.
 */
export async function runTask(taskId: string, deps: RunTaskDeps): Promise<RunTaskOutcome> {
  const claimed = await deps.repository.claimTask(taskId);
  if (!claimed) return { ran: false, reason: 'claim_lost', task: await deps.repository.getTask(taskId) };

  const employee = await deps.repository.getEmployee(claimed.employeeId);
  if (!employee) {
    const task = await deps.repository.failTask(claimed.id, 'the task points at an employee that does not exist');
    return { ran: true, reason: null, task };
  }

  try {
    const outcome = await callModel(
      {
        employee,
        task: claimed,
        request: {
          system: employee.systemPrompt,
          messages: [{ role: 'user', text: claimed.brief }],
          temperature: employee.temperature,
          maxOutputTokens: employee.maxOutputTokens,
        },
      },
      deps,
    );
    const task = await deps.repository.completeTask(claimed.id, {
      output: outcome.text,
      tokensIn: outcome.usage.tokensIn,
      tokensOut: outcome.usage.tokensOut,
      costUsd: outcome.totalCostUsd,
    });
    return { ran: true, reason: null, task };
  } catch (error) {
    const task = await deps.repository.failTask(claimed.id, messageOf(error));
    return { ran: true, reason: null, task };
  }
}
