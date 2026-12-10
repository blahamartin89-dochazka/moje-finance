-- Anycoin buys and sells. Insert-only. Does not change existing tables or payments.

create table if not exists public.finance_crypto_trades (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  traded_at timestamptz not null,
  asset text not null default 'BTC',
  side text not null default 'buy',
  quantity numeric(20, 10) not null,
  price_czk numeric(14, 2) not null,
  source text not null default 'anycoin_email',
  external_id text not null,
  note text,
  created_at timestamptz not null default now(),
  constraint finance_crypto_trades_side check (side in ('buy', 'sell')),
  constraint finance_crypto_trades_quantity check (quantity > 0),
  constraint finance_crypto_trades_price check (price_czk >= 0),
  constraint finance_crypto_trades_asset check (char_length(asset) between 1 and 20),
  constraint finance_crypto_trades_user_external unique (user_id, external_id)
);

create index if not exists finance_crypto_trades_user_time_idx
  on public.finance_crypto_trades (user_id, traded_at desc);

alter table public.finance_crypto_trades enable row level security;

do $finance_crypto_trades_policies$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'finance_crypto_trades' and policyname = 'finance_crypto_trades_owner_select'
  ) then
    create policy finance_crypto_trades_owner_select on public.finance_crypto_trades
      for select to authenticated
      using ((select auth.uid()) = user_id);
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'finance_crypto_trades' and policyname = 'finance_crypto_trades_owner_insert'
  ) then
    create policy finance_crypto_trades_owner_insert on public.finance_crypto_trades
      for insert to authenticated
      with check ((select auth.uid()) = user_id);
  end if;
end
$finance_crypto_trades_policies$;

revoke all on table public.finance_crypto_trades from public, anon, authenticated, service_role;
grant select, insert on public.finance_crypto_trades to authenticated;
grant select, insert on public.finance_crypto_trades to service_role;

-- Optional absolute correction. Latest row for an asset wins. Not required.
create table if not exists public.finance_crypto_holdings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  asset text not null default 'BTC',
  quantity numeric(20, 10) not null,
  as_of timestamptz not null default now(),
  note text,
  created_at timestamptz not null default now(),
  constraint finance_crypto_holdings_quantity check (quantity >= 0),
  constraint finance_crypto_holdings_asset check (char_length(asset) between 1 and 20)
);

create index if not exists finance_crypto_holdings_user_idx
  on public.finance_crypto_holdings (user_id, asset, as_of desc, created_at desc);

alter table public.finance_crypto_holdings enable row level security;

do $finance_crypto_holdings_policies$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'finance_crypto_holdings' and policyname = 'finance_crypto_holdings_owner_select'
  ) then
    create policy finance_crypto_holdings_owner_select on public.finance_crypto_holdings
      for select to authenticated
      using ((select auth.uid()) = user_id);
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'finance_crypto_holdings' and policyname = 'finance_crypto_holdings_owner_insert'
  ) then
    create policy finance_crypto_holdings_owner_insert on public.finance_crypto_holdings
      for insert to authenticated
      with check ((select auth.uid()) = user_id);
  end if;
end
$finance_crypto_holdings_policies$;

revoke all on table public.finance_crypto_holdings from public, anon, authenticated, service_role;
grant select, insert on public.finance_crypto_holdings to authenticated;
grant select, insert on public.finance_crypto_holdings to service_role;
