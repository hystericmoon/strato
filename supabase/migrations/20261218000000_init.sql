-- Strato schema: the single contract shared by web, extension and Android.
-- Change it only through new migrations; regenerate packages/shared types after.

create extension if not exists pgcrypto;

-- Monotonic change counter. Clients sync with `rev > last_seen_rev` instead of
-- comparing timestamps, so clock skew and equal timestamps never drop a change.
create sequence public.change_rev;

create or replace function public.touch_row()
returns trigger
language plpgsql
as $$
begin
  new.rev := nextval('public.change_rev');
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.created_at := coalesce(new.created_at, now());
  else
    new.created_at := old.created_at;   -- immutable
    new.user_id := old.user_id;         -- ownership cannot move
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------- collections
create table public.collections (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  parent_id   uuid references public.collections (id) on delete set null,
  name        text not null check (char_length(name) between 1 and 120),
  icon        text,
  color       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,               -- tombstone; clients hide, sync propagates
  rev         bigint not null default nextval('public.change_rev'),
  check (parent_id is distinct from id)
);

create index collections_user_rev_idx on public.collections (user_id, rev);
create index collections_parent_idx   on public.collections (parent_id);

create trigger collections_touch
  before insert or update on public.collections
  for each row execute function public.touch_row();

-- -------------------------------------------------------------------- items
create table public.items (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  collection_id  uuid references public.collections (id) on delete set null,
  type           text not null check (type in ('link', 'image', 'note')),
  url            text check (url is null or url ~* '^https?://'),
  title          text not null default '' check (char_length(title) <= 500),
  description    text check (char_length(description) <= 20000),   -- link/image summary or note body
  image_url      text,      -- display image for links (og:image). Never a storage URL.
  media_path     text,      -- object path in the private `media` bucket: {user_id}/{file}
  tags           text[] not null default '{}' check (cardinality(tags) <= 50),
  is_favorite    boolean not null default false,
  source         text check (source in ('web', 'extension', 'android')),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz,
  rev            bigint not null default nextval('public.change_rev'),
  check (type <> 'link'  or url is not null),
  check (type <> 'image' or media_path is not null or image_url is not null),
  check (media_path is null or media_path like user_id::text || '/%')
);

create index items_user_rev_idx        on public.items (user_id, rev);
create index items_user_created_idx    on public.items (user_id, created_at desc) where deleted_at is null;
create index items_collection_idx      on public.items (collection_id);
create index items_tags_idx            on public.items using gin (tags);

create trigger items_touch
  before insert or update on public.items
  for each row execute function public.touch_row();

-- A soft-deleted collection releases its items to Unsorted, like a hard delete would.
create or replace function public.release_items_of_deleted_collection()
returns trigger
language plpgsql
as $$
begin
  if new.deleted_at is not null and old.deleted_at is null then
    update public.items set collection_id = null where collection_id = new.id;
    update public.collections set parent_id = null where parent_id = new.id;
  end if;
  return new;
end;
$$;

create trigger collections_release_items
  after update of deleted_at on public.collections
  for each row execute function public.release_items_of_deleted_collection();

-- --------------------------------------------------------------------- RLS
alter table public.collections enable row level security;
alter table public.items       enable row level security;

create policy "own collections" on public.collections
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "own items" on public.items
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (collection_id is null or exists (
      select 1 from public.collections c
      where c.id = collection_id and c.user_id = (select auth.uid())
    ))
  );

-- Parent collection must belong to the same user.
create or replace function public.check_collection_parent()
returns trigger
language plpgsql
as $$
begin
  if new.parent_id is not null and not exists (
    select 1 from public.collections where id = new.parent_id and user_id = new.user_id
  ) then
    raise exception 'parent collection not found' using errcode = '23503';
  end if;
  return new;
end;
$$;

create trigger collections_parent_owner
  before insert or update of parent_id on public.collections
  for each row execute function public.check_collection_parent();

-- ---------------------------------------------------------------- realtime
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.collections, public.items;
  end if;
end;
$$;

-- ------------------------------------------------------------------ storage
-- Private bucket: screenshots and clips can be sensitive. Clients use signed URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "media: read own" on storage.objects
  for select to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "media: upload own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "media: delete own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);
