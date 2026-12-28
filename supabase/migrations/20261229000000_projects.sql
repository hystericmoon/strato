-- Project board: references sorted into Steal this, Learn from and Avoid for one project.
-- A reference can be on several boards with a different verdict on each, so the verdict
-- lives on the link between them, never on the item.
-- Additive: clients that don't know these tables keep working.

create table public.projects (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 120),
  question    text check (char_length(question) <= 300),   -- "How might we ...?"
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,               -- tombstone, as in collections
  rev         bigint not null default nextval('public.change_rev')
);

create index projects_user_rev_idx on public.projects (user_id, rev);

create trigger projects_touch
  before insert or update on public.projects
  for each row execute function public.touch_row();

-- Links stay in place when their project or item is soft-deleted, so Undo brings the
-- board back as it was. Clients hide a link whose project or item is not live.
create table public.project_items (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id  uuid not null references public.projects (id) on delete cascade,
  item_id     uuid not null references public.items (id) on delete cascade,
  verdict     text not null check (verdict in ('steal', 'learn', 'avoid')),
  position    double precision not null default 0,   -- ascending within a lane
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  rev         bigint not null default nextval('public.change_rev'),
  -- Includes tombstones: adding a removed reference again revives its row (upsert).
  unique (project_id, item_id)
);

create index project_items_user_rev_idx on public.project_items (user_id, rev);
create index project_items_item_idx     on public.project_items (item_id);

create trigger project_items_touch
  before insert or update on public.project_items
  for each row execute function public.touch_row();

-- --------------------------------------------------------------------- RLS
alter table public.projects      enable row level security;
alter table public.project_items enable row level security;

create policy "own projects" on public.projects
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "own project items" on public.project_items
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.items i
      where i.id = item_id and i.user_id = (select auth.uid())
    )
  );

-- Explicit, because Supabase projects can turn off automatic grants on new tables.
grant select, insert, update, delete on public.projects, public.project_items to authenticated;

-- ---------------------------------------------------------------- realtime
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.projects, public.project_items;
  end if;
end;
$$;
