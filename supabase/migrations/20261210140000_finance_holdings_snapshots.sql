-- Portfolio and cash balances Martin writes himself. Insert-only.
-- The app shows the newest row per kind. Does not change existing finance rows.

create table if not exists public.finance_holdings_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  taken_at date not null,
  kind text not null,
  value_czk numeric(14, 2) not null,
  note text,
  created_at timestamptz not null default now(),
  constraint finance_holdings_snapshots_kind check (kind in ('akcie', 'hotovost_t212', 'krypto')),
  constraint finance_holdings_snapshots_value check (value_czk >= 0),
  constraint finance_holdings_snapshots_note_len check (note is null or char_length(note) <= 500)
);

create index if not exists finance_holdings_snapshots_user_idx
  on public.finance_holdings_snapshots (user_id, kind, taken_at desc, created_at desc);

alter table public.finance_holdings_snapshots enable row level security;

do $finance_holdings_policies$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'finance_holdings_snapshots' and policyname = 'finance_holdings_snapshots_owner_select'
  ) then
    create policy finance_holdings_snapshots_owner_select on public.finance_holdings_snapshots
      for select to authenticated
      using ((select auth.uid()) = user_id);
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'finance_holdings_snapshots' and policyname = 'finance_holdings_snapshots_owner_insert'
  ) then
    create policy finance_holdings_snapshots_owner_insert on public.finance_holdings_snapshots
      for insert to authenticated
      with check ((select auth.uid()) = user_id);
  end if;
end
$finance_holdings_policies$;

revoke all on table public.finance_holdings_snapshots from public, anon, authenticated, service_role;
grant select, insert on public.finance_holdings_snapshots to authenticated;
grant select, insert on public.finance_holdings_snapshots to service_role;
