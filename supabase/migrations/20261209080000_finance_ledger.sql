-- Additive ledger for Moje finance.
-- Creates only new public objects whose names start with finance_.
-- Does not read, update, drop, or lock any existing table.

create table if not exists public.finance_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  booked_at timestamptz not null,
  amount numeric(14, 2) not null,
  currency text not null default 'CZK',
  merchant text,
  card_last4 text,
  account text,
  direction text not null,
  category text,
  note text,
  source text not null,
  external_id text,
  split_parent_id uuid,
  duplicate_of uuid,
  kind text,
  subject text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint finance_transactions_amount_nonnegative check (amount >= 0),
  constraint finance_transactions_currency_code check (currency ~ '^[A-Z]{3}$'),
  constraint finance_transactions_direction check (direction in ('in', 'out')),
  constraint finance_transactions_source check (source in ('csob_email', 'manual')),
  constraint finance_transactions_card_last4 check (card_last4 is null or card_last4 ~ '^\d{4}$'),
  constraint finance_transactions_kind check (
    kind is null or kind in ('card_auth', 'account_notice', 'manual')
  ),
  constraint finance_transactions_split_parent_fk
    foreign key (split_parent_id) references public.finance_transactions (id) on delete cascade,
  constraint finance_transactions_duplicate_fk
    foreign key (duplicate_of) references public.finance_transactions (id) on delete set null
);

create table if not exists public.finance_settings (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  living_budget numeric(14, 2) not null default 20000,
  fixed_costs numeric(14, 2) not null default 15377,
  credit_balance numeric(14, 2) not null default 3365,
  reserve_target numeric(14, 2) not null default 30000,
  reserve_current numeric(14, 2) not null default 3351,
  categories jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  constraint finance_settings_amounts_nonnegative check (
    living_budget >= 0
    and fixed_costs >= 0
    and credit_balance >= 0
    and reserve_target >= 0
    and reserve_current >= 0
  )
);

create table if not exists public.finance_month_incomes (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  month text not null,
  income numeric(14, 2) not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, month),
  constraint finance_month_incomes_month_format check (month ~ '^\d{4}-\d{2}$'),
  constraint finance_month_incomes_income_nonnegative check (income >= 0)
);

create unique index if not exists finance_transactions_external_id_uidx
  on public.finance_transactions (user_id, external_id)
  where external_id is not null;

create index if not exists finance_transactions_user_booked_idx
  on public.finance_transactions (user_id, booked_at desc);

create index if not exists finance_transactions_split_parent_id_idx
  on public.finance_transactions (split_parent_id);

create index if not exists finance_transactions_duplicate_of_idx
  on public.finance_transactions (duplicate_of);

create index if not exists finance_transactions_unassigned_idx
  on public.finance_transactions (user_id, booked_at desc)
  where category is null
    and duplicate_of is null
    and split_parent_id is null
    and direction = 'out';

create index if not exists finance_month_incomes_user_idx
  on public.finance_month_incomes (user_id);

create or replace function public.finance_touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = pg_catalog.now();
  return new;
end;
$$;

revoke all on function public.finance_touch_updated_at() from public, anon, authenticated;
grant execute on function public.finance_touch_updated_at() to authenticated, service_role;

do $finance_triggers$
begin
  if not exists (
    select 1 from pg_trigger where tgname = 'finance_transactions_touch_updated_at'
  ) then
    create trigger finance_transactions_touch_updated_at
      before update on public.finance_transactions
      for each row execute function public.finance_touch_updated_at();
  end if;
  if not exists (
    select 1 from pg_trigger where tgname = 'finance_settings_touch_updated_at'
  ) then
    create trigger finance_settings_touch_updated_at
      before update on public.finance_settings
      for each row execute function public.finance_touch_updated_at();
  end if;
  if not exists (
    select 1 from pg_trigger where tgname = 'finance_month_incomes_touch_updated_at'
  ) then
    create trigger finance_month_incomes_touch_updated_at
      before update on public.finance_month_incomes
      for each row execute function public.finance_touch_updated_at();
  end if;
end
$finance_triggers$;

alter table public.finance_transactions enable row level security;
alter table public.finance_settings enable row level security;
alter table public.finance_month_incomes enable row level security;

do $finance_policies$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'finance_transactions'
      and policyname = 'finance_transactions_owner'
  ) then
    create policy finance_transactions_owner
      on public.finance_transactions
      for all
      to authenticated
      using ((select auth.uid()) = user_id)
      with check ((select auth.uid()) = user_id);
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'finance_settings'
      and policyname = 'finance_settings_owner'
  ) then
    create policy finance_settings_owner
      on public.finance_settings
      for all
      to authenticated
      using ((select auth.uid()) = user_id)
      with check ((select auth.uid()) = user_id);
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'finance_month_incomes'
      and policyname = 'finance_month_incomes_owner'
  ) then
    create policy finance_month_incomes_owner
      on public.finance_month_incomes
      for all
      to authenticated
      using ((select auth.uid()) = user_id)
      with check ((select auth.uid()) = user_id);
  end if;
end
$finance_policies$;

revoke all on table public.finance_transactions from public, anon;
revoke all on table public.finance_settings from public, anon;
revoke all on table public.finance_month_incomes from public, anon;

grant select, insert, update, delete on public.finance_transactions to authenticated, service_role;
grant select, insert, update, delete on public.finance_settings to authenticated, service_role;
grant select, insert, update, delete on public.finance_month_incomes to authenticated, service_role;

-- Server-side importer. Duplicate rule: same user, amount, card and a time within 48 hours.
-- A later account booking becomes the kept row and the card authorization is marked duplicate.
-- Only service_role may execute this. anon and authenticated cannot call it.
create or replace function public.finance_import_transaction(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_existing_id uuid;
  v_new_id uuid;
  v_match_id uuid;
  v_match_kind text;
  v_match_category text;
  v_booked timestamptz;
  v_amount numeric(14, 2);
  v_currency text;
  v_card text;
  v_direction text;
  v_kind text;
  v_category text;
begin
  v_user := nullif(payload->>'user_id', '')::uuid;
  if v_user is null or not exists (select 1 from auth.users where id = v_user) then
    raise exception 'user_id is required' using errcode = '22023';
  end if;

  if coalesce(payload->>'external_id', '') = '' then
    raise exception 'external_id is required' using errcode = '22023';
  end if;

  v_direction := payload->>'direction';
  if v_direction not in ('in', 'out') then
    raise exception 'direction must be in or out' using errcode = '22023';
  end if;

  if coalesce(payload->>'source', 'csob_email') not in ('csob_email', 'manual') then
    raise exception 'invalid source' using errcode = '22023';
  end if;

  v_amount := (payload->>'amount')::numeric(14, 2);
  if v_amount is null or v_amount < 0 then
    raise exception 'amount must be a non-negative number' using errcode = '22023';
  end if;

  v_booked := (payload->>'booked_at')::timestamptz;
  v_currency := coalesce(nullif(payload->>'currency', ''), 'CZK');
  v_card := nullif(payload->>'card_last4', '');
  v_kind := nullif(payload->>'kind', '');
  v_category := nullif(payload->>'category', '');

  if v_card is not null and v_card !~ '^\d{4}$' then
    raise exception 'card_last4 must be 4 digits' using errcode = '22023';
  end if;

  select t.id into v_existing_id
  from public.finance_transactions as t
  where t.user_id = v_user
    and t.external_id = payload->>'external_id';

  if v_existing_id is not null then
    return jsonb_build_object('status', 'exists', 'id', v_existing_id);
  end if;

  insert into public.finance_transactions (
    user_id,
    booked_at,
    amount,
    currency,
    merchant,
    card_last4,
    account,
    direction,
    category,
    note,
    source,
    external_id,
    kind,
    subject
  ) values (
    v_user,
    v_booked,
    v_amount,
    v_currency,
    nullif(payload->>'merchant', ''),
    v_card,
    nullif(payload->>'account', ''),
    v_direction,
    v_category,
    nullif(payload->>'note', ''),
    coalesce(nullif(payload->>'source', ''), 'csob_email'),
    payload->>'external_id',
    v_kind,
    nullif(payload->>'subject', '')
  )
  returning id into v_new_id;

  if v_card is not null then
    select t.id, t.kind, t.category
      into v_match_id, v_match_kind, v_match_category
    from public.finance_transactions as t
    where t.user_id = v_user
      and t.id <> v_new_id
      and t.duplicate_of is null
      and t.split_parent_id is null
      and not exists (
        select 1
        from public.finance_transactions as child
        where child.split_parent_id = t.id
      )
      and t.card_last4 = v_card
      and t.currency = v_currency
      and t.direction = v_direction
      and t.amount = v_amount
      and t.booked_at between v_booked - interval '48 hours' and v_booked + interval '48 hours'
    order by t.booked_at asc
    limit 1;
  end if;

  if v_match_id is not null and v_kind = 'account_notice' and v_match_kind = 'card_auth' then
    update public.finance_transactions
      set duplicate_of = v_new_id
      where id = v_match_id;
    if v_category is null and v_match_category is not null then
      update public.finance_transactions
        set category = v_match_category
        where id = v_new_id;
    end if;
    return jsonb_build_object(
      'status', 'merged',
      'id', v_new_id,
      'duplicate_of', v_match_id,
      'canonical', 'new'
    );
  end if;

  if v_match_id is not null then
    update public.finance_transactions
      set duplicate_of = v_match_id,
          category = coalesce(category, v_match_category)
      where id = v_new_id;
    if v_match_category is null and v_category is not null then
      update public.finance_transactions
        set category = v_category
        where id = v_match_id;
    end if;
    return jsonb_build_object(
      'status', 'merged',
      'id', v_new_id,
      'duplicate_of', v_match_id,
      'canonical', 'existing'
    );
  end if;

  return jsonb_build_object('status', 'inserted', 'id', v_new_id);
exception
  when unique_violation then
    select t.id into v_existing_id
    from public.finance_transactions as t
    where t.user_id = v_user
      and t.external_id = payload->>'external_id';
    return jsonb_build_object('status', 'exists', 'id', v_existing_id);
end;
$$;

revoke all on function public.finance_import_transaction(jsonb) from public, anon, authenticated;
grant execute on function public.finance_import_transaction(jsonb) to service_role;

comment on function public.finance_import_transaction(jsonb) is
  'Idempotent finance import for one user. Executable by service_role only.';
