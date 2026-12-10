-- Remembers which Co je nového version was closed, so a reinstall does not show it again.
alter table public.finance_settings
  add column if not exists changelog_seen text;
