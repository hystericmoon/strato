-- "Why are you saving this?": the user's own words, kept apart from `description`
-- (the page's summary, or the body of a note item) so a scrape never overwrites it.
-- Additive and nullable: clients that don't know the column keep working.
alter table public.items
  add column note text check (char_length(note) <= 2000);
