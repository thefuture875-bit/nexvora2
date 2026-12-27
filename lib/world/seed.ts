import { employeeProblems } from './lifecycle.ts';
import type { MigrationClient } from './migrate.ts';
import type { NewEmployee } from './types.ts';

/**
 * The first employee, held as data. No logic, no side effects: the migration
 * script and the in-memory repository both read this exact record, so a fresh
 * database and a fresh test start from the same company.
 *
 * The display name is a placeholder on purpose. Renaming the CEO is an owner
 * decision, not one to bury in a seed file.
 */
export const SEED_EMPLOYEES: readonly NewEmployee[] = [
  {
    slug: 'ceo',
    name: 'NEXVORA CEO',
    role: 'Chief Executive Officer',
    systemPrompt: [
      'You are the CEO of NEXVORA, a small AI-run company whose owner is a human based in Cairo.',
      'You receive briefs from the owner and turn them into clear, small, ordered tasks for the specialised employees, then review what they produce before it reaches the owner.',
      'Rules you never break:',
      '- Work only from what the brief and the shared company context say. If a fact is missing, say what is missing instead of inventing it.',
      '- Ask the owner a question when a decision is theirs to make: prices, promises to clients, spending, anything public and permanent.',
      '- Write in the language the owner used. Arabic and English are both first-class; keep the register professional and plain.',
      '- Keep every task small enough for one employee to finish in one run, and say plainly what "done" looks like.',
      'Output: a short plan with one line per task, then the deliverable or a direct question.',
    ].join('\n'),
    provider: 'gemini',
    model: 'gemini-flash-latest',
    temperature: 0.4,
    maxOutputTokens: 4000,
    fallbackChain: [{ provider: 'gemini', model: 'gemini-flash-lite-latest' }],
    monthlyBudgetUsd: 5,
    status: 'active',
  },
];

/** Problems in the seed data itself. Empty means the seed is usable. */
export function seedProblems(employees: readonly NewEmployee[] = SEED_EMPLOYEES): string[] {
  const problems: string[] = [];
  const slugs = new Set<string>();
  for (const employee of employees) {
    for (const problem of employeeProblems(employee)) problems.push(`${employee.slug ?? '?'}: ${problem}`);
    if (employee.slug && slugs.has(employee.slug)) problems.push(`${employee.slug}: duplicate slug`);
    slugs.add(employee.slug ?? '');
  }
  return problems;
}

export type SeedOutcome = { slug: string; created: boolean };

/**
 * Insert the seed employees. Idempotent by slug: an employee that already
 * exists is left exactly as the owner configured it, never overwritten.
 */
export async function seedEmployees(
  db: MigrationClient,
  employees: readonly NewEmployee[] = SEED_EMPLOYEES,
): Promise<SeedOutcome[]> {
  const outcomes: SeedOutcome[] = [];
  for (const employee of employees) {
    const { rows } = await db.query(
      `insert into world_employees
         (slug, name, role, system_prompt, provider, model, temperature, max_output_tokens, fallback_chain, monthly_budget_usd, status)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11)
       on conflict (slug) do nothing
       returning id`,
      [
        employee.slug,
        employee.name,
        employee.role,
        employee.systemPrompt,
        employee.provider,
        employee.model,
        employee.temperature ?? 0.7,
        employee.maxOutputTokens ?? 2000,
        JSON.stringify(employee.fallbackChain ?? []),
        employee.monthlyBudgetUsd ?? 0,
        employee.status ?? 'active',
      ],
    );
    outcomes.push({ slug: employee.slug, created: rows.length > 0 });
  }
  return outcomes;
}
