-- Shared-expense calculator settings for the owner of this finance_settings row.
-- Adds one column on an existing finance_ table. Row level security stays owner-only.
alter table public.finance_settings
  add column if not exists shared_split jsonb not null default '{}'::jsonb;
