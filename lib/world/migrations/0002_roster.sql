-- The roster: every employee now carries the Arabic and the English name the
-- owner gave them, the department they belong to, and the language they work in.
--
-- `name` keeps its meaning from 0001: the English name. `name_ar` is new, so the
-- column arrives with an empty default for the rows that already exist and the
-- default is dropped in the same migration: a row written from now on has to
-- carry a real value. The seeder fills the existing placeholder from the roster.
-- Every statement is idempotent, so a half-finished run can be repeated.

alter table world_employees add column if not exists name_ar text not null default '';
alter table world_employees add column if not exists department text not null default '';
alter table world_employees add column if not exists language text not null default 'en';

alter table world_employees alter column name_ar drop default;
alter table world_employees alter column department drop default;

-- A check constraint cannot be added twice, so it is guarded.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'world_employees_language_check') then
    alter table world_employees add constraint world_employees_language_check check (language in ('ar', 'en'));
  end if;
end $$;
