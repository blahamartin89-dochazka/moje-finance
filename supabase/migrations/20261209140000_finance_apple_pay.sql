-- Apple Pay import tokens and the source value the shortcut writes.
-- Adds finance_import_tokens. Widens two checks on finance_transactions
-- so source apple_pay can be stored. Does not update or delete existing rows.

alter table public.finance_transactions drop constraint if exists finance_transactions_source;
alter table public.finance_transactions
  add constraint finance_transactions_source
  check (source in ('csob_email', 'manual', 'apple_pay'));

alter table public.finance_transactions drop constraint if exists finance_transactions_kind;
alter table public.finance_transactions
  add constraint finance_transactions_kind
  check (kind is null or kind in ('card_auth', 'account_notice', 'manual', 'apple_pay'));

create table if not exists public.finance_import_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  token_hash text not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  constraint finance_import_tokens_hash_unique unique (token_hash),
  constraint finance_import_tokens_hash_hex check (token_hash ~ '^[0-9a-f]{64}$')
);

create index if not exists finance_import_tokens_user_idx
  on public.finance_import_tokens (user_id);

alter table public.finance_import_tokens enable row level security;

do $finance_token_policies$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'finance_import_tokens'
      and policyname = 'finance_import_tokens_owner_select'
  ) then
    create policy finance_import_tokens_owner_select
      on public.finance_import_tokens
      for select
      to authenticated
      using ((select auth.uid()) = user_id);
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'finance_import_tokens'
      and policyname = 'finance_import_tokens_owner_insert'
  ) then
    create policy finance_import_tokens_owner_insert
      on public.finance_import_tokens
      for insert
      to authenticated
      with check ((select auth.uid()) = user_id);
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'finance_import_tokens'
      and policyname = 'finance_import_tokens_owner_delete'
  ) then
    create policy finance_import_tokens_owner_delete
      on public.finance_import_tokens
      for delete
      to authenticated
      using ((select auth.uid()) = user_id);
  end if;
end
$finance_token_policies$;

revoke all on table public.finance_import_tokens from public, anon;
grant select, insert, delete on public.finance_import_tokens to authenticated;
grant select, insert, update, delete on public.finance_import_tokens to service_role;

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
  v_booked timestamptz;
  v_amount numeric(14, 2);
  v_currency text;
  v_card text;
  v_direction text;
  v_kind text;
  v_category text;
  v_source text;
  v_merchant text;
  v_new public.finance_transactions%rowtype;
  v_match public.finance_transactions%rowtype;
  v_new_score integer;
  v_match_score integer;
  v_kept_category text;
  v_cross boolean;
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

  v_source := coalesce(nullif(payload->>'source', ''), 'csob_email');
  if v_source not in ('csob_email', 'manual', 'apple_pay') then
    raise exception 'invalid source' using errcode = '22023';
  end if;

  v_amount := (payload->>'amount')::numeric(14, 2);
  if v_amount is null or v_amount < 0 then
    raise exception 'amount must be a non-negative number' using errcode = '22023';
  end if;

  v_booked := (payload->>'booked_at')::timestamptz;
  v_currency := upper(coalesce(nullif(payload->>'currency', ''), 'CZK'));
  v_card := nullif(payload->>'card_last4', '');
  v_kind := nullif(payload->>'kind', '');
  v_category := nullif(payload->>'category', '');
  v_merchant := nullif(btrim(regexp_replace(coalesce(payload->>'merchant', ''), '[[:space:]]+', ' ', 'g')), '');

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

  if v_source = 'apple_pay' then
    select t.id into v_existing_id
    from public.finance_transactions as t
    where t.user_id = v_user
      and t.source = 'apple_pay'
      and t.duplicate_of is null
      and t.currency = v_currency
      and t.direction = v_direction
      and t.amount = v_amount
      and lower(btrim(regexp_replace(coalesce(t.merchant, ''), '[[:space:]]+', ' ', 'g')))
        = lower(coalesce(v_merchant, ''))
      and t.booked_at between v_booked - interval '2 minutes' and v_booked + interval '2 minutes'
    order by t.booked_at desc
    limit 1;

    if v_existing_id is not null then
      return jsonb_build_object('status', 'exists', 'id', v_existing_id);
    end if;
  end if;

  insert into public.finance_transactions (
    user_id, booked_at, amount, currency, merchant, card_last4, account,
    direction, category, note, source, external_id, kind, subject
  ) values (
    v_user,
    v_booked,
    v_amount,
    v_currency,
    v_merchant,
    v_card,
    nullif(payload->>'account', ''),
    v_direction,
    v_category,
    nullif(payload->>'note', ''),
    v_source,
    payload->>'external_id',
    v_kind,
    nullif(payload->>'subject', '')
  )
  returning id into v_new_id;

  if v_card is not null then
    select t.id into v_match_id
    from public.finance_transactions as t
    where t.user_id = v_user
      and t.id <> v_new_id
      and t.duplicate_of is null
      and t.split_parent_id is null
      and not exists (
        select 1 from public.finance_transactions as child where child.split_parent_id = t.id
      )
      and t.card_last4 = v_card
      and t.currency = v_currency
      and t.direction = v_direction
      and t.amount = v_amount
      and t.booked_at between v_booked - interval '48 hours' and v_booked + interval '48 hours'
    order by t.booked_at asc
    limit 1;
  end if;

  if v_match_id is null and v_source in ('apple_pay', 'csob_email') then
    select t.id into v_match_id
    from public.finance_transactions as t
    where t.user_id = v_user
      and t.id <> v_new_id
      and t.duplicate_of is null
      and t.split_parent_id is null
      and not exists (
        select 1 from public.finance_transactions as child where child.split_parent_id = t.id
      )
      and t.currency = v_currency
      and t.direction = v_direction
      and t.amount = v_amount
      and t.booked_at between v_booked - interval '48 hours' and v_booked + interval '48 hours'
      and (
        (v_source = 'apple_pay' and t.source = 'csob_email')
        or (v_source = 'csob_email' and t.source = 'apple_pay')
      )
    order by abs(extract(epoch from (t.booked_at - v_booked)))
    limit 1;
  end if;

  if v_match_id is null then
    return jsonb_build_object('status', 'inserted', 'id', v_new_id);
  end if;

  select * into v_new from public.finance_transactions where id = v_new_id;
  select * into v_match from public.finance_transactions where id = v_match_id;
  v_cross := (v_new.source = 'apple_pay' and v_match.source = 'csob_email')
    or (v_new.source = 'csob_email' and v_match.source = 'apple_pay');
  v_kept_category := coalesce(v_match.category, v_new.category);

  if v_cross then
    v_new_score :=
      (case when nullif(btrim(coalesce(v_new.merchant, '')), '') is not null then 2 else 0 end)
      + (case when v_new.card_last4 is not null then 2 else 0 end)
      + (case when nullif(btrim(coalesce(v_new.account, '')), '') is not null then 1 else 0 end)
      + (case when nullif(btrim(coalesce(v_new.note, '')), '') is not null then 1 else 0 end)
      + (case when nullif(btrim(coalesce(v_new.subject, '')), '') is not null then 1 else 0 end)
      + (case when v_new.kind = 'account_notice' then 1 else 0 end);
    v_match_score :=
      (case when nullif(btrim(coalesce(v_match.merchant, '')), '') is not null then 2 else 0 end)
      + (case when v_match.card_last4 is not null then 2 else 0 end)
      + (case when nullif(btrim(coalesce(v_match.account, '')), '') is not null then 1 else 0 end)
      + (case when nullif(btrim(coalesce(v_match.note, '')), '') is not null then 1 else 0 end)
      + (case when nullif(btrim(coalesce(v_match.subject, '')), '') is not null then 1 else 0 end)
      + (case when v_match.kind = 'account_notice' then 1 else 0 end);

    if v_new_score > v_match_score then
      update public.finance_transactions
        set category = v_kept_category,
            merchant = coalesce(merchant, v_match.merchant),
            card_last4 = coalesce(card_last4, v_match.card_last4),
            account = coalesce(account, v_match.account),
            note = coalesce(note, v_match.note),
            subject = coalesce(subject, v_match.subject)
        where id = v_new_id;
      update public.finance_transactions
        set duplicate_of = v_new_id
        where id = v_match_id;
      return jsonb_build_object('status', 'merged', 'id', v_new_id, 'duplicate_of', v_match_id, 'canonical', 'new');
    end if;

    update public.finance_transactions
      set category = v_kept_category,
          merchant = coalesce(merchant, v_new.merchant),
          card_last4 = coalesce(card_last4, v_new.card_last4),
          account = coalesce(account, v_new.account),
          note = coalesce(note, v_new.note),
          subject = coalesce(subject, v_new.subject)
      where id = v_match_id;
    update public.finance_transactions
      set duplicate_of = v_match_id,
          category = v_kept_category
      where id = v_new_id;
    return jsonb_build_object('status', 'merged', 'id', v_new_id, 'duplicate_of', v_match_id, 'canonical', 'existing');
  end if;

  if v_new.kind = 'account_notice' and v_match.kind = 'card_auth' then
    update public.finance_transactions set duplicate_of = v_new_id where id = v_match_id;
    if v_new.category is null and v_match.category is not null then
      update public.finance_transactions set category = v_match.category where id = v_new_id;
    end if;
    return jsonb_build_object('status', 'merged', 'id', v_new_id, 'duplicate_of', v_match_id, 'canonical', 'new');
  end if;

  update public.finance_transactions
    set duplicate_of = v_match_id,
        category = coalesce(category, v_match.category)
    where id = v_new_id;
  if v_match.category is null and v_new.category is not null then
    update public.finance_transactions set category = v_new.category where id = v_match_id;
  end if;
  return jsonb_build_object('status', 'merged', 'id', v_new_id, 'duplicate_of', v_match_id, 'canonical', 'existing');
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
  'Idempotent finance import. Apple Pay double-fires within 2 minutes collapse. An Apple Pay row and a ČSOB email with the same amount within 48 hours merge, keeping the category and the richer row. Executable by service_role only.';
