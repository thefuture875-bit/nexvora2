# lib/world: the world data layer

Employees, tasks and the record of every model call, with two interchangeable
stores behind one interface. Nothing here opens a connection at import time, so
the build, the tests and the site all work with no database configured.

## Layout

| File | What it is |
| --- | --- |
| `types.ts` | The domain types: `Employee`, `Task`, `LlmCall` and their statuses. |
| `lifecycle.ts` | Pure rules: legal task transitions, budget maths, employee validation, slug normalisation. |
| `errors.ts` | `WorldError`, `NotFoundError`, `ConflictError`, `InvalidTransitionError`. |
| `repository.ts` | The `WorldRepository` interface. Everything outside `lib/world` codes against this. |
| `repository-memory.ts` | `MemoryWorldRepository`, used by tests and local work. Same rules as Postgres. |
| `repository-postgres.ts` | `PostgresWorldRepository` plus row mapping. Built on `pg`, no ORM. |
| `migrate.ts` | Reads `migrations/*.sql`, applies what is pending, records it in `world_schema_migrations`. |
| `migrate-database.ts` | `parseMigrateArgs` and `migrateDatabase`: what the script decides, kept out of the script so it is tested without a database. |
| `migrations/*.sql` | The schema, one file per change: tables, the roster columns, runs, task control. Each is applied once and checksummed. |
| `seed.ts` | The roster of eight employees as data, plus an idempotent seeder. |
| `ai/types.ts` | `ChatRequest` / `ChatResult` and `ProviderError`. One shape for every vendor. |
| `ai/gemini.ts`, `ai/openai.ts`, `ai/anthropic.ts` | Adapters over plain `fetch`. No vendor SDKs. |
| `ai/pricing.ts` | USD per million tokens per provider and model, with dated windows. |
| `ai/gateway.ts` | `callModel`: budget check, fallback chain, every attempt recorded. |
| `ai/registry.ts` | One adapter and one key variable per provider. |
| `run-task.ts` | `runTask`: claim once, call, write the output and totals back. One task, one call: the old path, kept for the single-task route and the tests. |
| `hard-work.ts` | The protocol: work, plan, review, consultation and report contracts in Arabic and English, the JSON readers that repair a plan and refuse an unreadable verdict, and `routeSteps`, which sends each step to the specialist who owns it. |
| `memory.ts` | What the next piece of work is told: one employee's recent finished work, the briefs the company has already been given, and today's date. |
| `run-brief.ts` | `runBrief`: one owner brief becomes a plan, steps, a review of each step, a revision when a review fails, and a report written from the record. |
| `env.ts` | Reads `WORLD_DATABASE_URL` or `DATABASE_URL`. |
| `index.ts` | The public surface. |

## Running against a real database

```sh
npm ci
WORLD_DATABASE_URL='postgres://user:pass@host/db' node --experimental-strip-types scripts/world-migrate.ts
```

`--dry-run` lists the migrations and the seed without connecting to anything.
`--migrations-only` applies the pending SQL and stops: the seed is the half that
writes employee rows, and on a database that already has them it also refreshes
the prompt, temperature and output cap from the roster (`refreshed` in
`seed.ts`). Use it when a schema change is the only thing you want.

```sh
WORLD_DATABASE_URL='postgres://user:pass@host/db' node --experimental-strip-types scripts/world-migrate.ts --migrations-only
```

The script is never part of `npm run build`, `npm test` or the CI job: without a
connection string it exits with a message and changes nothing. It is safe to
run twice; an existing employee keeps the name, role, department, language,
model, fallback chain and budget the owner gave them. Two things do move on an
existing row, and both are reported: a row still carrying a placeholder name an
earlier seed wrote (`replacesName` in `seed.ts`) is refreshed and logged as
`replaced placeholder`, and the prompt, temperature and output cap follow the
roster and are logged as `refreshed settings`.

The Postgres tests (`tests/world-postgres-integration.test.ts`) are skipped
unless `WORLD_TEST_DATABASE_URL` is set. Point it at a disposable server only:
each test creates and drops its own database, and the file refuses to run when
the value equals `WORLD_DATABASE_URL`.

```sh
docker run --rm -d --name nexvora-test-pg -e POSTGRES_HOST_AUTH_METHOD=trust -p 55432:5432 postgres:16-alpine
WORLD_TEST_DATABASE_URL='postgres://postgres@127.0.0.1:55432/postgres' npm test
```

Then, in code:

```ts
import { createRepositoryFromEnv } from '@/lib/world';

const world = createRepositoryFromEnv();
const ceo = await world.getEmployeeBySlug('ceo');
```

`createRepositoryFromEnv` throws when no connection string is set rather than
falling back to memory, so missing configuration shows up immediately instead of
losing data on restart.

## Owner sign-in and the console

`/world` is the console: one form that creates a task and runs it, plus the last
ten tasks and the attempts behind the selected one. `/world/login` is the way in.
Both live inside `app/(world)/world`, so the marketing site never sees them.

**The password is not in the database.** It lives as a scrypt hash in
`WORLD_OWNER_PASSWORD_HASH`, and sessions are signed cookies with no server-side
store. For a company of one that is the safer shape: a database dump, a leaked
connection string or a stolen backup exposes tasks and costs, but not a login,
and revoking every session is one environment change. It also means no user
table, no password reset flow and no migration to get wrong. The tradeoff is
that adding a second owner later needs a real user store; that is a later
commit, not something to guess at now.

```sh
node --experimental-strip-types scripts/world-set-password.ts   # reads the password from stdin
```

prints `WORLD_OWNER_PASSWORD_HASH` and `WORLD_SESSION_SECRET` to paste into the
Vercel project, then redeploy. `--check` tests a password against the hash.

What the cookie is: `world_session=v1.<expiry>.<hmac>`, signed with
`WORLD_SESSION_SECRET`, `HttpOnly`, `SameSite=Lax`, `Secure` when served over
https, and valid for `WORLD_SESSION_HOURS` (default 168). A missing, malformed,
tampered or expired cookie is refused; the guard is `requireSession` and every
page and route runs it. Five wrong passwords from one address block that address
for fifteen minutes, per server instance.

The console speaks English and Arabic. The language is a cookie (`world_lang`),
set by the switch in the bar, so URLs stay stable; the layout sets `lang` and
`dir` from it and every rule in `world.css` uses logical properties, so Arabic
mirrors without a second stylesheet.

## When the database cannot be read

The console used to throw when a query failed, and Next.js turned that into a
500 with a digest and no explanation. That is exactly what the owner saw in
production after a successful sign-in, and it hid the fact that the deployed
function never opened a connection to the database at all.

`loadConsoleState` (`console.ts`) now turns a failed read into a page state
instead of an exception, and `diagnostics.ts` names the reason from the driver's
code:

| Kind | Code | What it means |
| --- | --- | --- |
| `bad_url` | `ERR_INVALID_URL` | `WORLD_DATABASE_URL` is set but is not a Postgres URL. |
| `unreachable` | `ENOTFOUND`, `ECONNREFUSED`, `ETIMEDOUT`, `ECONNRESET`, TLS codes | Nothing answered at that address. |
| `auth` | `28P01`, `28000` | The host answered and rejected the user or password. |
| `missing_database` | `3D000` | The host answered, but has no database with that name. |
| `missing_tables` | `42P01` | Connected, but no `world_` tables: a different database than the migrated one. |
| `outdated_schema` | `42703` | The tables exist but a column the console reads is missing: migrations behind the code. |
| `unknown` | anything else | Shown as unknown, with the code. |

The page draws one heading, one plain sentence and the fix for that reason, in
both languages, plus the target it tried (`host/database`, never the user or the
password) and the driver's code. The full error, with its stack, goes to the
deployment log on one tagged line: `[world] console could not read the database:
kind=… code=… target=…`. `handleCreateTask` does the same for a write and
redirects to `/world?e=db`, keeping the task id when the task was already
created. `app/(world)/world/error.tsx` is the backstop for everything else in
the world pages, so a failure there never lands on the site-wide error page.

A page that says which of seven problems it hit is worth more than a 500 that
says none, because six of the seven are configuration and only one is code.

## The gateway

`callModel({employee, task, request}, deps)` walks the employee's model chain:
its own `provider`/`model` first, then each entry of `fallbackChain`.

- **Before anything is called**: every model in the chain must be priced in
  `ai/pricing.ts`, and the employee's spend this calendar month must be under
  `monthlyBudgetUsd`. An unpriced model throws `UnknownModelError` and a spent
  budget throws `BudgetExhaustedError`; neither spends a token.
- **Moves to the next model on**: 429, 408, 5xx, a timeout (`timeoutMs`,
  default 45s per attempt) and a dead connection.
- **Stops the chain on**: any other 4xx, a blocked prompt, an empty answer.
  Trying another model cannot fix a bad request or a bad key.
- **Every attempt is a row** in `world_llm_calls` before the next one starts,
  including the ones skipped for a missing key, with its latency and cost. Cost
  comes from the pricing table, never from the provider's word.
- Keys come from `GEMINI_API_KEY` (or `GOOGLE_API_KEY`), `OPENAI_API_KEY` and
  `ANTHROPIC_API_KEY`. A provider with no key is skipped and recorded.

Gemini's 3.5+ models ignore `temperature` (Google deprecated it for those
models), so the employee's temperature has no effect on `gemini-flash-latest`.
It is still sent for models that honour it.

`runTask(taskId, deps)` claims a queued task with a conditional update, so two
callers racing on the same task cannot both run it: the loser gets
`{ran: false, reason: 'claim_lost'}` and makes no call. A failed run is written
onto the task (`failed` plus the reason) instead of thrown, so the record of what
happened survives.

## Cancelling, retrying, recovering

```
queued ──► running ──► succeeded
   │           ├─────► failed
   │           └─────► cancelled
   └─────────► cancelled
```

- `cancelled` is a terminal status of its own, not a failed run with a label.
  The owner cancels from the console; the row keeps the reason in `error` and
  the time in `cancelled_at`. A cancelled task cannot be claimed or finished.
- Cancellation is cooperative across instances. The request that cancels cannot
  stop a model call already in flight in another serverless instance: the call
  may still finish and be billed, but its output is discarded and the row stays
  `cancelled`. `runTask` treats the lost transition as the answer instead of
  throwing.
- A retry is a new task with `retry_of` pointing at the run it repeats, copying
  the employee, title, brief and input. The old row keeps its result and its
  calls, so the history shows every attempt. Only `failed` and `cancelled` tasks
  can be retried.
- A run whose instance died stays `running` with no progress. Any `running` task
  untouched for `STALE_TASK_MS` (ten minutes) is failed as abandoned, in one
  statement, by `POST /api/world/maintenance/recover` (owner only) and by the
  next single-task creation. A fresh run is never touched. A run row is not
  recovered this way: its steps are, but the run itself stays `running` until
  the owner starts another brief.

## The roster

Eight people, named by the owner, one per specialism, all on
`gemini-flash-latest` with `gemini-3.5-flash-lite` as the fallback, a
temperature of 0.3, an output cap of 8000 tokens, and a `monthly_budget_usd` of
5 each: forty dollars a month for the whole company until the owner raises it.
Every system prompt is a role definition: what the person owns, how they work,
what a deliverable in their field looks like, what they refuse, and the point at
which they stop and escalate.

| Slug | Arabic | English | Title | Department | Language |
| --- | --- | --- | --- | --- | --- |
| `ceo` | يوسف | Youssef | Chief Executive Officer | Executive | ar |
| `cto` | كريم | Karim | Chief Technology Officer | Technology | en |
| `cmo` | سلمى | Salma | Chief Marketing Officer | Marketing | ar |
| `cfo` | مروان | Marwan | Chief Financial Officer | Finance | ar |
| `coo` | هبة | Heba | Chief Operating Officer | Operations | ar |
| `cdo` | نور | Nour | Chief Design Officer | Design | en |
| `cro` | أحمد | Ahmed | Chief Research Officer | Research | en |
| `clo` | إيلا | Ella | Chief Legal and Compliance Officer | Legal & Compliance | ar |

`name` is the English name, `name_ar` the Arabic one, and `language` is the
language that person works in: every system prompt is written in it, and says
what the employee does not do as well as what they do. The CEO's prompt carries
the roster itself, with the hard rule that he names nobody outside it and says
what is missing instead of inventing a colleague; the first real run failed
exactly there, inventing five people the company did not have.

## A run: how one brief is worked

`runBrief(runId, deps)` is the whole pipeline. Every model call it makes is a row
in `world_tasks` with a `kind`, so the office, the console and the spend record
see the work as it happens, and a run can be read afterwards step by step.

1. **Plan** (`kind: plan`, the director). The brief becomes a goal and 1..N
   steps, each naming an employee by slug and carrying a checkable acceptance
   line. The reply is repaired rather than trusted: an unknown slug keeps its
   step, a missing criterion gets the default one, and a plan that cannot be read
   at all becomes one step and says so in the report.
2. **Route** (`routeSteps`). The director is not a worker. A step planned for the
   director or for nobody, and a step whose named specialist clearly does not own
   the work, goes to the specialist whose own definition of the job matches it.
   Every correction is written onto the step and into the report.
3. **Work** (`kind: work`). The named employee gets the owner's brief, the goal,
   the step's instruction and criterion, the earlier steps' results, their own
   recent finished work, the roster, and today's date. They may ask one colleague
   one question, by ending with `{"ask": {...}}`; the pipeline runs that colleague
   (`kind: consult`) and gives the answer back to them for their final answer.
4. **Review** (`kind: review`). Someone who is not the author reads the output
   against the acceptance criterion and returns `{"verdict": "pass"|"fail",
   "problems": [...], "must_fix": [...]}`. Stopping at a decision that belongs to
   the owner is a pass; inventing a number to satisfy a criterion is not.
5. **Revise** (`kind: revision`) once, with the reviewer's problems and required
   fixes attached. A step that fails twice, or whose review never returns a
   readable verdict, is recorded `unverified`, never done.
6. **Report** (`kind: report`, the director) from the record only. If that call
   cannot run, `mechanicalReport` assembles the same facts from the record, so a
   failed call never loses the work.

Ceilings: `DEFAULT_MAX_RUN_COST_USD` stops the spending, `DEFAULT_MAX_RUN_MS` the
clock. Both are measured, not rounded: a call takes 2-3s when it works and up to
the 30s per-attempt timeout when the primary model refuses and the fallback
answers, so a run of N steps is `2 + 2N + 2` calls. `runEstimate(steps)` returns
that count, the minutes and the dollars before a run starts. The gateway also
refuses a call once an employee's month is spent, so a step that cannot run is
reported as failed with the reason, never quietly skipped.

A run's verdict is `pass` when every step was checked and held, `fail` when a
step did not finish, and `unverified` when anything was left unchecked. The
console shows that per step, with the reviewer's own words.

## Rules the stores enforce

- One employee per slug; slugs are lowercase and hyphenated.
- A task belongs to an existing employee and starts `queued`.
- A task is claimed once (`queued` to `running`); a second claim returns `null`.
- Only `running` tasks can finish, as `succeeded` or `failed`; a `queued` or
  `running` task can be `cancelled` instead, and `cancelled` is terminal.
- A retry points at the task it repeats (`retry_of`) and starts `queued`.
- Every model attempt is a row in `world_llm_calls`, so spend per employee per
  month is a query, not a guess.
- A run is claimed once and finishes once, like a task.
- A task keeps its own lifecycle whatever a reviewer decided: a verdict is
  metadata, not a status, so the record shows both what happened and what was
  thought of it.
- Money is USD rounded to six decimals.

The tables are prefixed `world_` so they can share a database with anything the
site adds later.

## The office

`/world/office` is the floor: eight desks, one per employee, drawn with Three.js
(`app/(world)/world/office/`). The room holds no state of its own. `lib/world/office.ts`
turns `world_tasks` and `world_llm_calls` into one record per person, the page
draws the first frame on the server, and `GET /api/world/office` returns the same
record every four seconds so the room can reconcile.

| File | What it is |
| --- | --- |
| `office.ts` | `buildOfficeView` (rows to one state per person), `stateForTask` (the rules), `loadOfficeState` (a failed read becomes a page state). |
| `failures.ts` | The seven database failures, with the words both world screens use. |
| `app/(world)/world/office/office-scene.js` | The view layer: room, desks, characters, walking, selection. One input: `apply({ id: { state, label } })`. |
| `app/(world)/world/office/OfficeRoom.tsx` | Polls the route, feeds the scene, draws the dock and the panel. |
| `app/(world)/world/office/roster.ts` | Who wears what colour, and the Arabic job titles. |

The states are `idle`, `thinking`, `working`, `done` and `failed`. `thinking` is a
queued task or a running one with no answer recorded yet; `working` is a running
task with at least one attempt already back; `done` and `failed` last two minutes
after a run finishes, then the character sits back down. A running task nobody
has touched for ten minutes is treated as abandoned and shown as `idle`, because
a serverless instance can die mid-run. Nothing in the room moves without a row
behind it, and there is no demo loop.
