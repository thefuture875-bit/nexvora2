-- The content the owner edits: work entries and the public side of the AI team.
--
-- Applied by `scripts/world-migrate.ts`, and also applied by the admin itself on
-- first use (`lib/cms/schema.ts`), because the admin must work the moment it
-- deploys and nobody should have to remember a command for it. Every statement
-- is idempotent, so both paths can run in either order.
--
-- Nothing here touches the world, salon, booking or contact tables. `site_people`
-- refers to an employee by slug and copies none of their record: prompts, models,
-- budgets and state stay in `world_employees` and are edited only there.

create table if not exists site_works (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (length(btrim(slug)) > 0),
  kind text not null default 'concept' check (kind in ('delivered', 'concept')),
  published boolean not null default false,
  sort_order integer not null default 0 check (sort_order >= 0),
  image_url text,
  live_url text,
  name_ar text not null,
  name_en text not null,
  category_ar text not null default '',
  category_en text not null default '',
  title_ar text not null,
  title_en text not null,
  challenge_ar text not null default '',
  challenge_en text not null default '',
  solution_ar text not null default '',
  solution_en text not null default '',
  tools_ar text not null default '',
  tools_en text not null default '',
  description_ar text not null,
  description_en text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists site_works_published_idx on site_works (published, sort_order);

create table if not exists site_people (
  employee_slug text primary key check (length(btrim(employee_slug)) > 0),
  published boolean not null default false,
  role_ar text not null default '',
  blurb_ar text not null default '',
  blurb_en text not null default '',
  sort_order integer not null default 0 check (sort_order >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists site_people_published_idx on site_people (published, sort_order);
