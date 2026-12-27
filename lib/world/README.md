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
| `migrations/0001_world.sql` | The tables, constraints and indexes. |
| `seed.ts` | The first employee (the CEO) as data, plus an idempotent seeder. |
| `env.ts` | Reads `WORLD_DATABASE_URL` or `DATABASE_URL`. |
| `index.ts` | The public surface. |

## Running against a real database

```sh
npm ci
WORLD_DATABASE_URL='postgres://user:pass@host/db' node --experimental-strip-types scripts/world-migrate.ts
```

`--dry-run` lists the migrations and the seed without connecting to anything.
The script is never part of `npm run build`, `npm test` or the CI job: without a
connection string it exits with a message and changes nothing. It is safe to
run twice; an existing employee is left exactly as it is.

Then, in code:

```ts
import { createRepositoryFromEnv } from '@/lib/world';

const world = createRepositoryFromEnv();
const ceo = await world.getEmployeeBySlug('ceo');
```

`createRepositoryFromEnv` throws when no connection string is set rather than
falling back to memory, so missing configuration shows up immediately instead of
losing data on restart.

## Rules the stores enforce

- One employee per slug; slugs are lowercase and hyphenated.
- A task belongs to an existing employee and starts `queued`.
- A task is claimed once (`queued` to `running`); a second claim returns `null`.
- Only `running` tasks can finish, as `succeeded` or `failed`.
- Every model attempt is a row in `world_llm_calls`, so spend per employee per
  month is a query, not a guess.
- Money is USD rounded to six decimals.

The tables are prefixed `world_` so they can share a database with anything the
site adds later.
