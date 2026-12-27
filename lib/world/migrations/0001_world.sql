-- NEXVORA AI WORLD: employees, tasks and the record of every model call.
--
-- Applied by `scripts/world-migrate.ts`. Every statement is idempotent so a
-- half-finished run can be repeated safely. Tables are prefixed `world_` so
-- they can live in the same database as anything else the site adds later.
-- Requires PostgreSQL 13+ for gen_random_uuid().

create table if not exists world_employees (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  role text not null,
  system_prompt text not null,
  provider text not null check (provider in ('openai', 'anthropic', 'gemini')),
  model text not null,
  temperature numeric(3, 2) not null default 0.70 check (temperature >= 0 and temperature <= 2),
  max_output_tokens integer not null default 2000 check (max_output_tokens > 0),
  -- Ordered list of {"provider": "...", "model": "..."} tried after the primary model.
  fallback_chain jsonb not null default '[]'::jsonb check (jsonb_typeof(fallback_chain) = 'array'),
  -- Ceiling in USD for one calendar month of this employee's spend. 0 means no spend allowed.
  monthly_budget_usd numeric(10, 4) not null default 0 check (monthly_budget_usd >= 0),
  status text not null default 'active' check (status in ('active', 'paused', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists world_tasks (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references world_employees (id) on delete restrict,
  title text not null check (length(btrim(title)) > 0),
  brief text not null check (length(btrim(brief)) > 0),
  status text not null default 'queued' check (status in ('queued', 'running', 'succeeded', 'failed')),
  -- Structured input for the employee, for example the variables a prompt needs.
  input jsonb not null default '{}'::jsonb check (jsonb_typeof(input) = 'object'),
  output text,
  error text,
  tokens_in integer not null default 0 check (tokens_in >= 0),
  tokens_out integer not null default 0 check (tokens_out >= 0),
  cost_usd numeric(12, 6) not null default 0 check (cost_usd >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  -- A finished task must carry an outcome; a live task must not.
  constraint world_tasks_outcome check (
    (status = 'succeeded' and output is not null) or
    (status = 'failed' and error is not null) or
    (status in ('queued', 'running'))
  )
);

create table if not exists world_llm_calls (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references world_tasks (id) on delete cascade,
  employee_id uuid not null references world_employees (id) on delete restrict,
  provider text not null check (provider in ('openai', 'anthropic', 'gemini')),
  model text not null,
  -- 1 for the employee's primary model, 2 for the first fallback, and so on.
  attempt integer not null default 1 check (attempt >= 1),
  tokens_in integer not null default 0 check (tokens_in >= 0),
  cached_tokens integer not null default 0 check (cached_tokens >= 0),
  tokens_out integer not null default 0 check (tokens_out >= 0),
  cost_usd numeric(12, 6) not null default 0 check (cost_usd >= 0),
  latency_ms integer not null default 0 check (latency_ms >= 0),
  status text not null check (status in ('ok', 'error')),
  error text,
  created_at timestamptz not null default now(),
  constraint world_llm_calls_error check (status <> 'error' or error is not null)
);

-- The claim query filters on status; the budget query filters on employee and time.
create index if not exists world_tasks_queue_idx on world_tasks (status, created_at);
create index if not exists world_tasks_employee_idx on world_tasks (employee_id, created_at desc);
create index if not exists world_llm_calls_task_idx on world_llm_calls (task_id, attempt);
create index if not exists world_llm_calls_employee_time_idx on world_llm_calls (employee_id, created_at);
