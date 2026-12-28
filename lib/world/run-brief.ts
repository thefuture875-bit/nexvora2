import { callModel, type GatewayDeps } from './ai/gateway.ts';
import { WorldError } from './errors.ts';
import {
  CONSULT_CONTRACT,
  DEFAULT_ACCEPTANCE,
  PLAN_CONTRACT,
  REPORT_CONTRACT,
  REVIEW_CONTRACT,
  WORK_CONTRACT,
  extractAsk,
  parsePlan,
  parseReview,
  reviewSummary,
  routeSteps,
  withStepCap,
  type Review,
} from './hard-work.ts';
import { unsourcedFigures, unsourcedLinks, unsourcedNote } from './figures.ts';
import { priorRuns, priorWork, todayLine } from './memory.ts';
import type { Employee, PlanStep, Run, RunPlan, Task, Verdict } from './types.ts';

/**
 * One owner brief, run to a checked answer.
 *
 * The shape of a run, in order:
 *
 *   1. the director reads the brief and writes a plan: who does what, and what
 *      "done" means for each step;
 *   2. each step is executed by the employee the plan named, with the owner's
 *      brief, the plan and the earlier steps' results in front of them, and
 *      their own recent work for consistency;
 *   3. someone who is not the author reads the step against its acceptance
 *      criterion and returns pass or fail with reasons;
 *   4. a fail re-runs the step with the reasons attached, once;
 *   5. the director writes the report the owner reads, from the record of what
 *      actually happened, including what was never checked.
 *
 * Every call is a row in `world_tasks`, so the office, the console and the
 * spend record see the work as it happens. Nothing here decides money: the
 * gateway refuses a call once an employee's month is spent, and a step that
 * cannot run is reported as failed rather than quietly skipped.
 */

export const DEFAULT_MAX_STEPS = 3;
export const DEFAULT_MAX_REVISIONS = 1;
/** A run stops spending here even if the plan wanted more. */
export const DEFAULT_MAX_RUN_COST_USD = 0.3;
/**
 * Measured, not rounded: on the live key a model call takes 2-3s when it works
 * and 2-30s when the primary model refuses and the fallback answers (30s is the
 * per-attempt timeout). A step is a work call plus a review, plus a revision and
 * a second review when the first fails: call it four calls at the worst measured
 * 30s, so 2 + 2*maxSteps + 2 calls of headroom. For three steps that is 10 calls
 * and 300s, which does not fit a 300s function, so the ceiling is held at 240s
 * and the last step is reported as skipped rather than half-run.
 */
export const MEASURED_CALL_MS = 30_000;
export const DEFAULT_MAX_RUN_MS = 240_000;

/** What a run of this size costs before it starts: calls x measured call time, and calls x measured call price. */
export function runEstimate(maxSteps: number = DEFAULT_MAX_STEPS): { calls: number; minutes: number; usd: number } {
  const calls = 2 + 2 * maxSteps + 2;
  return { calls, minutes: Math.round((calls * MEASURED_CALL_MS) / 60_000), usd: Math.round(calls * 0.0025 * 1000) / 1000 };
}

export type RunBriefDeps = GatewayDeps & {
  maxSteps?: number;
  maxRevisions?: number;
  maxRunCostUsd?: number;
  maxRunMs?: number;
  /** Who the run is for; only used in the report's closing line. */
  ownerName?: string;
};

export type StepStatus = 'passed' | 'unverified' | 'failed' | 'skipped';

export type StepOutcome = {
  step: PlanStep;
  employeeSlug: string;
  status: StepStatus;
  /** The answer that survived review, or the best draft when nothing passed. */
  output: string | null;
  /** Why it ended as it did: the reviewer's verdict, the failure, or the limit reached. */
  note: string | null;
  costUsd: number;
};

export type RunBriefOutcome = {
  ran: boolean;
  reason: 'claim_lost' | null;
  run: Run | null;
  steps: StepOutcome[];
};

function messageOf(error: unknown): string {
  if (error instanceof WorldError) return error.message;
  if (error instanceof Error) return error.message;
  return String(error);
}

const trim = (value: string, max: number): string => {
  const clean = value.replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : `${clean.slice(0, max)}…`;
};

/**
 * Who checks whose work. The director checks the specialists; when the director
 * is the author, operations checks him, then technology. Never the author.
 */
export function chooseReviewer(employees: readonly Employee[], author: Pick<Employee, 'id'>, director: Pick<Employee, 'id'>): Employee | null {
  const order = ['ceo', 'coo', 'cto', 'cro'];
  for (const slug of order) {
    const found = employees.find((employee) => employee.slug === slug && employee.id !== author.id);
    if (found) return found;
  }
  const directorRow = employees.find((employee) => employee.id === director.id && employee.id !== author.id);
  if (directorRow) return directorRow;
  return employees.find((employee) => employee.id !== author.id) ?? null;
}

function rosterLine(employees: readonly Employee[]): string {
  return employees.map((employee) => `${employee.slug} — ${employee.name} (${employee.nameAr}) — ${employee.role}`).join('\n');
}

function workPrompt(input: {
  run: Run;
  step: PlanStep;
  plan: RunPlan;
  previous: readonly StepOutcome[];
  memory: string;
  roster: string;
  today: string;
  language: 'ar' | 'en';
}): string {
  const previous = input.previous.length
    ? input.previous
        .map((entry) => `- ${entry.step.title} (${entry.employeeSlug}, ${entry.status}): ${trim(entry.output ?? entry.note ?? 'nothing', 700)}`)
        .join('\n')
    : 'nothing yet — you are the first step.';
  if (input.language === 'ar') {
    return `موجز المالك بكلماته:
"""
${input.run.brief}
"""

هدف هذا التشغيل: ${input.plan.goal}

خطوتك: ${input.step.title}
التعليمات:
${input.step.instruction}

معيار الإنجاز:
${input.step.acceptance}

ما أنُجز حتى الآن في هذا التشغيل:
${previous}

آخر أعمالك المكتملة (للاتساق، ولا تعده):
${input.memory || 'لا شيء بعد.'}

الفريق (slug — الاسم — الدور)، للسؤال فقط:
${input.roster}

اليوم: ${input.today}. المالك شخص واحد في القاهرة يكتب بالعربية والإنجليزية.

نفّذ خطوتك الآن.`;
  }
  return `The owner's brief, in his words:
"""
${input.run.brief}
"""

The goal of this run: ${input.plan.goal}

Your step: ${input.step.title}
Instruction:
${input.step.instruction}

Acceptance criterion:
${input.step.acceptance}

What has been produced so far in this run:
${previous}

Your own recent finished work, for consistency (do not redo it):
${input.memory || 'nothing yet.'}

The roster (slug — name — role), for asking one colleague only:
${input.roster}

Today is ${input.today}. The owner is one person in Cairo who writes in Arabic and English.

Do your step now.`;
}

function reviewPrompt(input: {
  run: Run;
  step: PlanStep;
  author: Employee;
  answer: string;
  language: 'ar' | 'en';
}): string {
  if (input.language === 'ar') {
    return `موجز المالك:
"""
${input.run.brief}
"""

الخطوة: ${input.step.title}
التعليمات:
${input.step.instruction}

معيار الإنجاز:
${input.step.acceptance}

العمل المقدَّم من ${input.author.nameAr} (${input.author.slug}):
"""
${input.answer}
"""

افحصه مقابل معيار الإنجاز وأعد الحكم في صيغة JSON.`;
  }
  return `The owner's brief:
"""
${input.run.brief}
"""

The step: ${input.step.title}
Instruction:
${input.step.instruction}

Acceptance criterion:
${input.step.acceptance}

The work submitted by ${input.author.name} (${input.author.slug}):
"""
${input.answer}
"""

Check it against the acceptance criterion and return the verdict as JSON.`;
}

function revisionPrompt(input: {
  run: Run;
  step: PlanStep;
  previous: string;
  review: Review;
  language: 'ar' | 'en';
}): string {
  const problems = input.review.problems.length ? input.review.problems.map((line) => `- ${line}`).join('\n') : '- (لم يسمِّ المراجع مشكلة محددة)';
  const fixes = input.review.mustFix.length ? input.review.mustFix.map((line) => `- ${line}`).join('\n') : '- (لم يطلب المراجع تغييرًا محددًا)';
  if (input.language === 'ar') {
    return `راجع شخص آخر إجابتك السابقة على هذه الخطوة ولم تُجز.

موجز المالك:
"""
${input.run.brief}
"""

الخطوة: ${input.step.title}
التعليمات:
${input.step.instruction}
معيار الإنجاز:
${input.step.acceptance}

إجابتك السابقة:
"""
${input.previous}
"""

ما وجده المراجع:
${problems}

ما يجب إصلاحه:
${fixes}

أعد كتابة المُخرَج بحيث يستوفي المعيار. أبقِ ما كان صحيحًا، وأصلح ما ذُكر بالتحديد، ولا تُضف شرحًا عن نفسك.`;
  }
  return `Someone else reviewed your previous answer to this step and did not pass it.

The owner's brief:
"""
${input.run.brief}
"""

The step: ${input.step.title}
Instruction:
${input.step.instruction}
Acceptance criterion:
${input.step.acceptance}

Your previous answer:
"""
${input.previous}
"""

What the reviewer found:
${problems}

What must be fixed:
${fixes}

Rewrite the deliverable so that it meets the criterion. Keep what was right, fix exactly what was named, and do not add commentary about yourself.`;
}

function consultPrompt(input: { run: Run; step: PlanStep; asker: Employee; question: string; language: 'ar' | 'en' }): string {
  if (input.language === 'ar') {
    return `${input.asker.nameAr} (${input.asker.slug}) يعمل على: ${input.step.title}
موجز المالك: ${trim(input.run.brief, 600)}
تعليمات الخطوة: ${trim(input.step.instruction, 600)}

سؤاله إليك: ${input.question}`;
  }
  return `${input.asker.name} (${input.asker.slug}) is working on: ${input.step.title}
The owner's brief: ${trim(input.run.brief, 600)}
The step instruction: ${trim(input.step.instruction, 600)}

Their question for you: ${input.question}`;
}

/**
 * The work the owner reads: every approved step, in order, with a section that
 * a later step rewrote published once.
 *
 * A run's steps are usually its sections, and steps overlap: the first step
 * sketches the edge cases, the second writes them in full, and publishing both
 * hands the owner a document that says the same thing twice. So the text is
 * split into sections at its headings, and a section is dropped from an earlier
 * step when a later step carries a heading that starts with the same word.
 * Screens, rows and lists are not headings, so they survive: only a section a
 * later step took over is removed.
 */
export function approvedBody(steps: readonly StepOutcome[]): string {
  const written = steps.filter((entry) => (entry.output ?? '').trim().length > 0);
  const kept: { sections: Section[] }[] = [];
  for (let index = written.length - 1; index >= 0; index -= 1) {
    const later = new Set(kept.flatMap((entry) => entry.sections.map((section) => section.key)).filter(Boolean));
    const sections = sectionsOf(written[index].output ?? '').filter((section) => !section.key || !later.has(section.key));
    if (sections.length) kept.unshift({ sections });
  }
  return kept.map((entry) => entry.sections.map((section) => section.text.trim()).join('\n\n')).join('\n\n---\n\n');
}

type Section = { key: string; text: string };

/** The first word of a heading, folded, so two headings for the same subject match. */
function headingKey(heading: string): string {
  const words = heading
    .replace(/[#*_`()[\]«»"'.:،؛]/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return (words[0] ?? '').toLowerCase();
}

/** Split a deliverable into its headings; anything before the first one is its own section. */
function sectionsOf(text: string): Section[] {
  const sections: Section[] = [];
  let current: Section = { key: '', text: '' };
  const flush = (): void => {
    if (current.text.trim()) sections.push(current);
  };
  for (const line of text.split('\n')) {
    const heading = /^#{1,6}\s+(.+)$/.exec(line) ?? /^([^\s#|>-][^:]{2,60}):\s*$/.exec(line);
    if (heading) {
      flush();
      current = { key: headingKey(heading[1]), text: `${line}\n` };
      continue;
    }
    current.text += `${line}\n`;
  }
  flush();
  // The opening lines before the first heading are a section as well, keyed by
  // how they open, so two steps that each begin with the same "the figure: ..."
  // line do not publish it twice.
  const opening = sections[0];
  if (opening && !opening.key) {
    const firstLine = opening.text.split('\n').find((line) => line.trim().length > 0) ?? '';
    opening.key = headingKey(firstLine);
  }
  return sections;
}

/** The lines above the work: what happened, and what the owner must decide. */
function coverPrompt(input: {
  run: Run;
  steps: readonly StepOutcome[];
  language: 'ar' | 'en';
  stopped: string | null;
  flagged: readonly string[];
  deliverable: string;
  reasons: readonly string[];
}): string {
  const flagged = input.flagged.length ? input.flagged.map((line) => `- ${line}`).join('\n') : 'none';
  const record = input.steps
    .map((entry, index) => `${index + 1}. ${entry.step.title} — ${entry.employeeSlug} — ${statusLabel(entry.status, input.language)}${entry.note ? ` (${entry.note})` : ''}`)
    .join('\n');
  const reasons = input.reasons.length ? input.reasons.map((line) => `- ${line}`).join('\n') : 'none';
  if (input.language === 'ar') {
    return `موجز المالك:
"""
${input.run.brief}
"""

سجل التشغيل (خطوة، منفّذ، الحالة):
${record || 'لا خطوات.'}
${input.stopped ? `\nتوقف التشغيل قبل اكتماله: ${input.stopped}\n` : ''}
افتراضات رصدها المراجعون ولم يُذكر أساسها في السجل (العمل نفسه يحمل كتلتها؛ لا تُعِد كتابتها):
${flagged}

اعتراضات على مقدمتك السابقة (إن وجدت):
${reasons}

العمل الذي سيُنشر تحت مقدمتك، كما هو:
"""
${trim(input.deliverable, 6000)}
"""

اكتب مقدمة التقرير الآن: ثمانية أسطر على الأكثر، بلا رقم غير موجود في العمل أعلاه.`;
  }
  return `The owner's brief:
"""
${input.run.brief}
"""

The record of this run (step, who did it, its state):
${record || 'no steps.'}
${input.stopped ? `\nThe run stopped before finishing: ${input.stopped}\n` : ''}
Assumptions the reviewers flagged with no basis in the record (the work carries its own block; do not write it again):
${flagged}

Objections to your previous cover (if any):
${reasons}

The work that will be published under your cover, verbatim:
"""
${trim(input.deliverable, 6000)}
"""

Write the cover of the report now: at most eight short lines, and no figure that is not in the work above.`;
}

/**
 * What a step's state is called in front of the owner. Three different things,
 * named differently: work that passed and rests on nothing unstated, work that
 * passed and rests on a declared assumption, and work that failed or was never
 * checked. Collapsing the middle case into the last one tells the owner his
 * document failed review when it did not.
 */
export function statusLabel(status: StepStatus, language: 'ar' | 'en'): string {
  const labels = {
    ar: { passed: 'أُجيز بالمراجعة', unverified: 'أُجيز مع افتراضات معلنة تحتاج تأكيدًا', failed: 'لم يُنجز', skipped: 'لم يُنفَّذ' },
    en: { passed: 'passed review', unverified: 'passed review with declared assumptions still open', failed: 'did not run', skipped: 'never ran' },
  } as const;
  return labels[language][status];
}

/** The cover when the director cannot write one: the record, in the same shape. */
export function mechanicalCover(steps: readonly StepOutcome[], language: 'ar' | 'en', stopped: string | null, flagged: readonly string[] = []): string {
  const lines: string[] = [];
  for (const entry of steps) {
    lines.push(`- ${entry.step.title} (${entry.employeeSlug}): ${statusLabel(entry.status, language)}`);
    if (entry.note) lines.push(language === 'ar' ? `  ملاحظة: ${entry.note}` : `  note: ${entry.note}`);
  }
  if (stopped) lines.push(language === 'ar' ? `توقف التشغيل: ${stopped}` : `The run stopped: ${stopped}`);
  lines.push('');
  lines.push(language === 'ar' ? 'ما يحتاج قرار المالك: لا شيء في هذه المقدمة.' : 'What needs the owner: nothing in this cover.');
  if (flagged.length) {
    lines.push('');
    lines.push(language === 'ar' ? 'افتراضات تحتاج تأكيد (كما رصدها المراجعون):' : 'Assumptions that need confirming (as the reviewers flagged them):');
    for (const line of flagged) lines.push(`- ${line}`);
  }
  return lines.join('\n');
}

/** A report assembled from the record when the director cannot write one. Never silent, never invented. */
export function mechanicalReport(run: Run, plan: RunPlan, steps: readonly StepOutcome[], stopped: string | null, flagged: readonly string[] = []): string {
  const arabic = /\p{Script=Arabic}/u.test(run.brief);
  const lines: string[] = [];
  const head = arabic ? `تقرير التشغيل: ${run.title}` : `Run report: ${run.title}`;
  lines.push(head, '');
  lines.push(arabic ? `الهدف: ${plan.goal}` : `Goal: ${plan.goal}`);
  if (stopped) lines.push(arabic ? `توقف التشغيل: ${stopped}` : `The run stopped: ${stopped}`);
  lines.push('');
  for (const entry of steps) {
    lines.push(arabic ? `— ${entry.step.title} (${entry.employeeSlug}): ${entry.status}` : `— ${entry.step.title} (${entry.employeeSlug}): ${entry.status}`);
    if (entry.output) lines.push(trim(entry.output, 1500));
    if (entry.note) lines.push(arabic ? `  ملاحظة: ${entry.note}` : `  note: ${entry.note}`);
    lines.push('');
  }
  lines.push(arabic ? 'افتراضات تحتاج تأكيد:' : 'Assumptions that need confirming:');
  if (flagged.length) for (const line of flagged) lines.push(`- ${line}`);
  else lines.push(arabic ? '- لا شيء معلن.' : '- none stated.');
  for (const entry of steps) if (entry.status === 'unverified' && entry.note) lines.push(`- ${entry.step.title}: ${entry.note}`);
  lines.push('');
  lines.push(
    arabic
      ? 'هذا التقرير جُمِع من سجل التشغيل مباشرة، لأن كتابة التقرير لم تكتمل. كل ما فوق موجود في السجل، وما ليس فوق لم يحدث.'
      : 'This report was assembled from the run record itself, because the written report did not complete. Everything above is in the record; anything not above did not happen.',
  );
  return lines.join('\n');
}

type CallResult = { task: Task; text: string; costUsd: number; tokensIn: number; tokensOut: number; model: string; degraded: boolean };

export async function runBrief(runId: string, deps: RunBriefDeps): Promise<RunBriefOutcome> {
  const repository = deps.repository;
  const now = deps.now ?? (() => new Date());
  const claimed = await repository.claimRun(runId);
  if (!claimed) return { ran: false, reason: 'claim_lost', run: await repository.getRun(runId), steps: [] };

  // One retry per model, and a pause on a 429: a run makes a dozen calls in a
  // couple of minutes, which is exactly the burst a free-tier key rate-limits.
  const callDeps: RunBriefDeps = { ...deps, retries: deps.retries ?? 1 };
  const maxSteps = Math.max(1, deps.maxSteps ?? DEFAULT_MAX_STEPS);
  const maxRevisions = Math.max(0, deps.maxRevisions ?? DEFAULT_MAX_REVISIONS);
  const maxCost = deps.maxRunCostUsd ?? DEFAULT_MAX_RUN_COST_USD;
  const maxMs = deps.maxRunMs ?? DEFAULT_MAX_RUN_MS;
  const startedAt = now().getTime();
  const steps: StepOutcome[] = [];
  /** Every unsourced number or claim a reviewer named, carried into the report the owner reads. */
  const flagged: string[] = [];
  let spent = 0;

  const outOfRoom = (): string | null => {
    if (now().getTime() - startedAt >= maxMs) return 'the run reached its time limit';
    if (spent >= maxCost) return 'the run reached its cost limit';
    return null;
  };

  const call = async (input: {
    employee: Employee;
    kind: Task['kind'];
    title: string;
    system: string;
    user: string;
    acceptance: string | null;
    round?: number;
  }): Promise<CallResult> => {
    const task = await repository.createTask({
      employeeId: input.employee.id,
      title: input.title,
      brief: input.user,
      runId: claimed.id,
      kind: input.kind,
      acceptance: input.acceptance,
      round: input.round ?? 1,
    });
    const claimedTask = await repository.claimTask(task.id);
    if (!claimedTask) throw new WorldError(`task ${task.id} was already claimed`);
    try {
      const outcome = await callModel(
        {
          employee: input.employee,
          task: claimedTask,
          request: {
            system: input.system,
            messages: [{ role: 'user', text: input.user }],
            temperature: input.employee.temperature,
            maxOutputTokens: input.employee.maxOutputTokens,
          },
        },
        callDeps,
      );
      const done = await repository.completeTask(task.id, {
        output: outcome.text,
        tokensIn: outcome.usage.tokensIn,
        tokensOut: outcome.usage.tokensOut,
        costUsd: outcome.totalCostUsd,
      });
      spent += outcome.totalCostUsd;
      await repository.addRunCost(claimed.id, {
        costUsd: outcome.totalCostUsd,
        tokensIn: outcome.usage.tokensIn,
        tokensOut: outcome.usage.tokensOut,
      });
      const degraded = outcome.model !== input.employee.model || outcome.attempts.length > 1;
      return {
        task: done,
        text: outcome.text,
        costUsd: outcome.totalCostUsd,
        tokensIn: outcome.usage.tokensIn,
        tokensOut: outcome.usage.tokensOut,
        model: outcome.model,
        degraded,
      };
    } catch (error) {
      await repository.failTask(task.id, messageOf(error));
      throw error;
    }
  };

  try {
    const employees = (await repository.listEmployees()).filter((employee) => employee.status === 'active');
    if (employees.length === 0) {
      const failed = await repository.failRun(claimed.id, 'there is no active employee to do the work');
      return { ran: true, reason: null, run: failed, steps };
    }
    const director = employees.find((employee) => employee.slug === 'ceo') ?? employees[0];
    const specialists = employees.filter((employee) => employee.id !== director.id);
    const today = todayLine(now());

    // 1. The plan.
    const history = await priorRuns(repository, { limit: 5 });
    const planCall = await call({
      employee: director,
      kind: 'plan',
      title: `Plan: ${claimed.title}`,
      system: `${director.systemPrompt}\n\n${withStepCap(PLAN_CONTRACT[director.language], maxSteps)}`,
      user: `${director.language === 'ar' ? 'موجز المالك بكلماته' : "The owner's brief, in his words"}:\n"""\n${claimed.brief}\n"""\n\n${
        director.language === 'ar' ? 'من يجوز لك تسميتهم (أنت لست منهم)' : 'The people you may name (you are not one of them)'
      }:\n${rosterLine(specialists.length ? specialists : employees)}\n\n${
        director.language === 'ar' ? 'موجزات سابقة للشركة (لا تُعِد عملها)' : 'Earlier briefs this company has been given (do not repeat that work)'
      }:\n${history || (director.language === 'ar' ? 'لا شيء.' : 'none.')}\n\n${
        director.language === 'ar' ? `اليوم: ${today}. أقصى عدد خطوات: ${maxSteps}.` : `Today is ${today}. At most ${maxSteps} steps.`
      }`,
      acceptance: `A JSON plan with 1..${maxSteps} steps, each naming a real employee slug and a checkable acceptance line.`,
    });

    let plan = parsePlan(planCall.text, employees.map((employee) => employee.slug), {
      maxSteps,
      defaultAcceptance: DEFAULT_ACCEPTANCE[director.language],
    });
    let planNote: string | null = null;
    if (plan) {
      const routed = routeSteps(plan.steps, employees, director.id);
      if (routed.notes.length) {
        plan = { ...plan, steps: routed.steps };
        planNote = routed.notes.join('; ');
      }
    }
    if (!plan) {
      planNote = 'the director\'s plan could not be read as JSON, so one step ran instead';
      plan = {
        goal: trim(claimed.brief, 300),
        source: 'fallback',
        steps: [
          {
            employee: director.slug,
            title: claimed.title,
            instruction: claimed.brief,
            acceptance: DEFAULT_ACCEPTANCE[director.language],
          },
        ],
      };
    }
    await repository.setRunPlan(claimed.id, plan);

    // 2. The steps, each reviewed by someone who is not its author.
    for (const step of plan.steps) {
      const stop = outOfRoom();
      if (stop) {
        steps.push({ step, employeeSlug: step.employee, status: 'skipped', output: null, note: stop, costUsd: 0 });
        continue;
      }
      const employee = employees.find((entry) => entry.slug === step.employee) ?? director;
      const memory = await priorWork(repository, employee);
      const roster = rosterLine(employees);

      let answer: string;
      let current: Task;
      let degraded = false;
      try {
        const draft = await call({
          employee,
          kind: 'work',
          title: step.title,
          system: `${employee.systemPrompt}\n\n${WORK_CONTRACT[employee.language]}`,
          user: workPrompt({ run: claimed, step, plan, previous: steps, memory, roster, today, language: employee.language }),
          acceptance: step.acceptance,
        });
        answer = draft.text;
        current = draft.task;
        degraded = draft.degraded;

        // One colleague, once, when the worker asked for one.
        const asked = extractAsk(answer);
        if (asked.ask) {
          answer = asked.answer;
          const colleague = employees.find((entry) => entry.slug === asked.ask?.employee && entry.id !== employee.id);
          const consultRoom = outOfRoom();
          if (colleague && !consultRoom) {
            const reply = await call({
              employee: colleague,
              kind: 'consult',
              title: `Ask ${colleague.slug}: ${trim(step.title, 60)}`,
              system: `${colleague.systemPrompt}\n\n${CONSULT_CONTRACT[colleague.language]}`,
              user: consultPrompt({ run: claimed, step, asker: employee, question: asked.ask.question, language: colleague.language }),
              acceptance: 'A direct answer to the one question asked, with what it rests on.',
            });
            const second = await call({
              employee,
              kind: 'work',
              title: step.title,
              system: `${employee.systemPrompt}\n\n${WORK_CONTRACT[employee.language]}`,
              user: `${workPrompt({ run: claimed, step, plan, previous: steps, memory, roster, today, language: employee.language })}\n\n${
                employee.language === 'ar'
                  ? `سألت ${colleague.nameAr} (${colleague.slug}) فأجاب:\n"""\n${reply.text}\n"""\n\nأكمل خطوتك الآن بإجابتك النهائية، ولا تسأل أحدًا مرة أخرى.`
                  : `You asked ${colleague.name} (${colleague.slug}) and they answered:\n"""\n${reply.text}\n"""\n\nFinish your step now with your final answer, and do not ask anyone again.`
              }`,
              acceptance: step.acceptance,
              round: 1,
            });
            const final = extractAsk(second.text);
            answer = final.answer;
            current = second.task;
            degraded = degraded || second.degraded;
          }
        }
      } catch (error) {
        steps.push({ step, employeeSlug: employee.slug, status: 'failed', output: null, note: messageOf(error), costUsd: 0 });
        continue;
      }

      // 3. Review, and at most one revision carrying the reviewer's reasons.
      let round = 1;
      let verdict: Verdict = 'unverified';
      let note: string | null = degraded ? 'answered on a fallback model' : null;
      for (;;) {
        const reviewer = chooseReviewer(employees, employee, director);
        if (!reviewer) {
          note = 'no second employee was available to review this work';
          await repository.setTaskVerdict(current.id, 'unverified', null, note);
          break;
        }
        const roomForReview = outOfRoom();
        if (roomForReview) {
          note = `${roomForReview}; the work was not reviewed`;
          await repository.setTaskVerdict(current.id, 'unverified', null, note);
          break;
        }
        let reviewCall: CallResult;
        try {
          reviewCall = await call({
            employee: reviewer,
            kind: 'review',
            title: `Review: ${step.title}`,
            system: `${reviewer.systemPrompt}\n\n${REVIEW_CONTRACT[reviewer.language]}`,
            user: reviewPrompt({ run: claimed, step, author: employee, answer, language: reviewer.language }),
            acceptance: 'A JSON verdict with the problems and what must be fixed.',
          });
        } catch (error) {
          note = `the review could not run: ${messageOf(error)}`;
          await repository.setTaskVerdict(current.id, 'unverified', reviewer.id, note);
          break;
        }
        let review = parseReview(reviewCall.text);
        if (review) {
          // The structural check, independent of the reviewer: every figure and
          // every cited link has a basis in the record or a place in the
          // assumptions block, and a deliverable that fails this cannot pass.
          const record = [claimed.brief, step.instruction, step.acceptance, ...steps.map((entry) => entry.output ?? '')].join('\n');
          const missingFigures = unsourcedFigures(answer, record);
          const missingLinks = unsourcedLinks(answer, record);
          if (missingFigures.length || missingLinks.length) {
            const note = unsourcedNote(missingFigures, missingLinks, reviewer.language);
            review = { ...review, verdict: 'fail', problems: [...review.problems, note], mustFix: [...review.mustFix, note] };
            if (!flagged.includes(note)) flagged.push(note);
          }
        }
        if (!review) {
          note = `the reviewer returned no readable verdict: ${trim(reviewCall.text, 200)}`;
          await repository.setTaskVerdict(current.id, 'unverified', reviewer.id, note);
          await repository.setTaskVerdict(reviewCall.task.id, 'unverified', reviewer.id, note);
          break;
        }
        for (const assumption of review.assumptions) if (!flagged.includes(assumption)) flagged.push(assumption);
        const summary = reviewSummary(review, reviewer.name);
        await repository.setTaskVerdict(reviewCall.task.id, review.verdict, reviewer.id, summary);
        await repository.setTaskVerdict(current.id, review.verdict, reviewer.id, summary);
        if (review.verdict === 'pass') {
          // A pass that carries a named assumption is not a verified answer: the
          // deliverable is usable, but it rests on something nobody supplied.
          if (review.assumptions.length) {
            verdict = 'unverified';
            note = [summary, `${review.assumptions.length} assumption(s) flagged in the deliverable`].filter(Boolean).join(' · ');
            await repository.setTaskVerdict(current.id, 'unverified', reviewer.id, note);
            break;
          }
          verdict = 'pass';
          note = [note, summary].filter(Boolean).join(' · ');
          break;
        }
        const room = outOfRoom();
        if (round > maxRevisions || room) {
          note = [summary, room ?? 'no revision was left'].filter(Boolean).join(' · ');
          break;
        }
        round += 1;
        try {
          const revised = await call({
            employee,
            kind: 'revision',
            title: `${step.title} (revision)`,
            system: `${employee.systemPrompt}\n\n${WORK_CONTRACT[employee.language]}`,
            user: revisionPrompt({ run: claimed, step, previous: answer, review, language: employee.language }),
            acceptance: step.acceptance,
            round,
          });
          answer = extractAsk(revised.text).answer;
          current = revised.task;
          degraded = degraded || revised.degraded;
          note = null;
        } catch (error) {
          note = `the revision could not run: ${messageOf(error)}`;
          break;
        }
      }
      steps.push({
        step,
        employeeSlug: employee.slug,
        status: verdict === 'pass' ? 'passed' : 'unverified',
        output: answer,
        note,
        costUsd: 0,
      });
    }

    // 4. The report the owner reads: the work that passed review, verbatim,
    //    under a short cover the director writes. The director does not rewrite
    //    the deliverable, because a report that disagrees with the work it
    //    summarises is worse than no report: it is the one that gets sent to a
    //    client. Everything the cover says is checked against the record and the
    //    work, and a cover that invents a figure is replaced, never published.
    const stopped = outOfRoom();
    let runVerdict: Verdict = steps.some((entry) => entry.status === 'failed')
      ? 'fail'
      : steps.every((entry) => entry.status === 'passed')
        ? 'pass'
        : 'unverified';
    const deliverable = approvedBody(steps);
    const record = [claimed.brief, ...steps.map((entry) => `${entry.step.instruction}\n${entry.step.acceptance}\n${entry.output ?? ''}`)].join('\n');
    const gapsIn = (text: string): string[] => {
      const missingFigures = unsourcedFigures(text, record);
      const missingLinks = unsourcedLinks(text, record);
      return missingFigures.length || missingLinks.length ? [unsourcedNote(missingFigures, missingLinks, director.language)] : [];
    };
    const coverCall = async (reasons: readonly string[]): Promise<string> => {
      const result = await call({
        employee: director,
        kind: 'report',
        title: `Report: ${claimed.title}`,
        system: `${director.systemPrompt}\n\n${REPORT_CONTRACT[director.language]}`,
        user: coverPrompt({ run: claimed, steps, language: director.language, stopped: planNote, flagged, deliverable, reasons }),
        acceptance: 'A short cover that states only what the record shows and adds no figure the work does not contain.',
      });
      return result.text.trim();
    };

    let cover = '';
    let coverReplaced = false;
    if (deliverable && !stopped) {
      try {
        cover = await coverCall([]);
        let problems = gapsIn(cover);
        if (problems.length && !outOfRoom()) {
          try {
            cover = await coverCall(problems);
          } catch {
            cover = '';
          }
          problems = cover ? gapsIn(cover) : [];
          if (problems.length) cover = '';
          if (!cover) coverReplaced = true;
        }
      } catch {
        cover = '';
      }
    }

    let report: string;
    if (deliverable) {
      // A cover the director could not write cleanly is not published, and it is
      // not a clean run either: the document stands on the work alone.
      if (coverReplaced && runVerdict === 'pass') runVerdict = 'unverified';
      const fallbackCover = mechanicalCover(steps, director.language, stopped ?? planNote, flagged);
      report = `${cover || fallbackCover}\n\n---\n\n${deliverable}`;
      // The report is checked as a whole too: the work is in the record by
      // construction, so a gap here is something the cover introduced.
      const reportGaps = gapsIn(report);
      if (reportGaps.length) {
        report = `${fallbackCover}\n\n---\n\n${deliverable}`;
        if (runVerdict === 'pass') runVerdict = 'unverified';
      }
    } else {
      report = mechanicalReport(claimed, plan, steps, stopped ?? planNote, flagged);
    }

    const finished = await repository.finishRun(claimed.id, { output: report, verdict: runVerdict });
    return { ran: true, reason: null, run: finished, steps };
  } catch (error) {
    const failed = await repository.failRun(claimed.id, messageOf(error));
    return { ran: true, reason: null, run: failed, steps };
  }
}
