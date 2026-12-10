-- Additive sync and merge fields. Does not rewrite existing rows.

alter table public.finance_transactions
  add column if not exists client_updated_at timestamptz,
  add column if not exists possible_duplicate_of uuid references public.finance_transactions (id) on delete set null;

create or replace function public.finance_merchant_relation(a text, b text)
returns text
language sql
immutable
set search_path = ''
as $$
  with norm as (
    select
      nullif(pg_catalog.btrim(pg_catalog.regexp_replace(pg_catalog.translate(pg_catalog.lower(coalesce(a, '')), 'áčďéěíňóřšťúůýž', 'acdeeinorstuuyz'), '[^a-z0-9]+', ' ', 'g')), '') as left_name,
      nullif(pg_catalog.btrim(pg_catalog.regexp_replace(pg_catalog.translate(pg_catalog.lower(coalesce(b, '')), 'áčďéěíňóřšťúůýž', 'acdeeinorstuuyz'), '[^a-z0-9]+', ' ', 'g')), '') as right_name
  )
  select case
    when left_name is null or right_name is null then 'ambiguous'
    when left_name = right_name then 'same'
    when pg_catalog.length(left_name) >= 4 and pg_catalog.length(right_name) >= 4
      and (left_name like '%' || right_name || '%' or right_name like '%' || left_name || '%') then 'same'
    when pg_catalog.length(left_name) >= 5 and pg_catalog.length(right_name) >= 5
      and pg_catalog.left(left_name, 5) = pg_catalog.left(right_name, 5) then 'ambiguous'
    else 'different'
  end
  from norm;
$$;

revoke all on function public.finance_merchant_relation(text, text) from public, anon, authenticated;
grant execute on function public.finance_merchant_relation(text, text) to service_role;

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
      and public.finance_merchant_relation(t.merchant, v_merchant) = 'same'
    order by abs(extract(epoch from (t.booked_at - v_booked)))
    limit 1;

    if v_match_id is null then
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
        and public.finance_merchant_relation(t.merchant, v_merchant) = 'ambiguous'
      order by abs(extract(epoch from (t.booked_at - v_booked)))
      limit 1;

      if v_match_id is not null then
        update public.finance_transactions
          set possible_duplicate_of = v_match_id
          where id = v_new_id;
        return jsonb_build_object('status', 'possible', 'id', v_new_id, 'possible_duplicate_of', v_match_id);
      end if;
    end if;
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
