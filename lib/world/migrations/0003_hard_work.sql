-- Hard work: one owner brief becomes a run with a plan, steps, reviews and a
-- report. A task stops being "one question, one answer" and becomes one part of
-- a piece of work that someone other than its author has checked.
--
-- Every statement is idempotent, so a half-finished run can be repeated.

create table if not exists world_runs (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) > 0),
  brief text not null check (length(btrim(brief)) > 0),
  status text not null default 'queued' check (status in ('queued', 'running', 'succeeded', 'failed')),
  -- {"goal": "...", "source": "model" | "fallback", "steps": [...]}
  plan jsonb,
  output text,
  error text,
  -- How the run ended: pass (every step verified), unverified (something was
  -- never checked), fail (a step did not finish). Null while it is running.
  verdict text check (verdict in ('pass', 'unverified', 'fail')),
  tokens_in integer not null default 0 check (tokens_in >= 0),
  tokens_out integer not null default 0 check (tokens_out >= 0),
  cost_usd numeric(12, 6) not null default 0 check (cost_usd >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  constraint world_runs_outcome check (
    (status = 'succeeded' and output is not null) or
    (status = 'failed' and error is not null) or
    (status in ('queued', 'running'))
  )
);

-- A task now knows which run it belongs to and what part of the work it is.
alter table world_tasks add column if not exists run_id uuid references world_runs (id) on delete cascade;
alter table world_tasks add column if not exists kind text not null default 'work';
alter table world_tasks add column if not exists acceptance text;
alter table world_tasks add column if not exists reviewed_by uuid references world_employees (id);
alter table world_tasks add column if not exists verdict text;
alter table world_tasks add column if not exists review_notes text;
alter table world_tasks add column if not exists round integer not null default 1 check (round >= 1);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'world_tasks_kind_check') then
    alter table world_tasks add constraint world_tasks_kind_check
      check (kind in ('work', 'plan', 'review', 'revision', 'consult', 'report'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'world_tasks_verdict_check') then
    alter table world_tasks add constraint world_tasks_verdict_check
      check (verdict is null or verdict in ('pass', 'fail', 'unverified'));
  end if;
end $$;

create index if not exists world_tasks_run_idx on world_tasks (run_id, created_at);
create index if not exists world_runs_queue_idx on world_runs (status, created_at);
