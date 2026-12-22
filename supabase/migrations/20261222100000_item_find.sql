-- "Find by what you remember": pattern, platform and colour.
-- Null means "nobody has set this yet", which is different from an empty answer:
--   patterns / platform null: clients show a guess from the item's words (never stored).
--   platform 'none': the user said it is neither, so don't guess again.
--   colors null: the image has not been analysed. '{}': analysed, nothing usable.
-- Vocabularies live in packages/shared/src/find.ts, so adding a pattern needs no migration.
-- Additive and nullable: clients that don't know these columns keep working.
alter table public.items
  add column patterns text[] check (cardinality(patterns) <= 5),
  add column platform text   check (platform in ('mobile', 'web', 'none')),
  add column colors   text[] check (cardinality(colors) <= 4);
