-- Bank balances from e-mail or a manual entry. Insert-only. Does not change existing tables.

create table if not exists public.finance_account_balances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  account text not null,
  balance_czk numeric(14, 2) not null,
  taken_at timestamptz not null,
  source text not null default 'manual',
  external_id text,
  note text,
  created_at timestamptz not null default now(),
  constraint finance_account_balances_account check (account in ('csob', 'airbank', 'revolut')),
  constraint finance_account_balances_source check (source in ('email', 'manual')),
  constraint finance_account_balances_note_check check (note is null or char_length(note) <= 500),
  constraint finance_account_balances_user_external_key unique (user_id, external_id)
);

create index if not exists finance_account_balances_user_idx
  on public.finance_account_balances (user_id, account, taken_at desc, created_at desc);

alter table public.finance_account_balances enable row level security;

do $finance_account_balances_policies$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'finance_account_balances' and policyname = 'finance_account_balances_owner_select'
  ) then
    create policy finance_account_balances_owner_select on public.finance_account_balances
      for select to authenticated
      using ((select auth.uid()) = user_id);
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'finance_account_balances' and policyname = 'finance_account_balances_owner_insert'
  ) then
    create policy finance_account_balances_owner_insert on public.finance_account_balances
      for insert to authenticated
      with check ((select auth.uid()) = user_id);
  end if;
end
$finance_account_balances_policies$;

revoke all on table public.finance_account_balances from public, anon, authenticated, service_role;
grant select, insert on public.finance_account_balances to authenticated;
grant select, insert on public.finance_account_balances to service_role;
