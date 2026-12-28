-- Task control: cancellation is a real terminal state, and a retry points back
-- at the run it repeats. Both are additive; the constraint swap keeps the old
-- names so a future migration can find them.

alter table world_tasks add column if not exists retry_of uuid
  references world_tasks (id) on delete set null;
alter table world_tasks add column if not exists cancelled_at timestamptz;

alter table world_tasks drop constraint if exists world_tasks_status_check;
alter table world_tasks add constraint world_tasks_status_check
  check (status in ('queued', 'running', 'succeeded', 'failed', 'cancelled'));

-- A cancelled task needs no output and no error, but may carry the reason.
alter table world_tasks drop constraint if exists world_tasks_outcome;
alter table world_tasks add constraint world_tasks_outcome check (
  (status = 'succeeded' and output is not null) or
  (status = 'failed' and error is not null) or
  (status = 'cancelled') or
  (status in ('queued', 'running'))
);

create index if not exists world_tasks_stale_idx on world_tasks (status, updated_at)
  where status = 'running';
create index if not exists world_tasks_retry_idx on world_tasks (retry_of)
  where retry_of is not null;
