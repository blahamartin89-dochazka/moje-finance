-- Standing payments and installment debts. Insert-only, except the day of a standing payment and paid_at on an installment.

create table if not exists public.finance_recurring_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  amount_czk numeric(14, 2) not null,
  day_of_month smallint,
  account text,
  kind text not null,
  note text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint finance_recurring_payments_day check (day_of_month is null or day_of_month between 1 and 31),
  constraint finance_recurring_payments_kind check (kind in ('trvala', 'hypoteka', 'splatka', 'predplatne')),
  constraint finance_recurring_payments_amount check (amount_czk >= 0)
);

create index if not exists finance_recurring_payments_user_idx
  on public.finance_recurring_payments (user_id, active);

alter table public.finance_recurring_payments enable row level security;

create table if not exists public.finance_debts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  creditor text not null,
  label text not null,
  principal_czk numeric(14, 2) not null,
  created_at timestamptz not null default now(),
  constraint finance_debts_principal check (principal_czk >= 0)
);

create index if not exists finance_debts_user_idx
  on public.finance_debts (user_id, created_at desc);

alter table public.finance_debts enable row level security;

create table if not exists public.finance_debt_installments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  debt_id uuid not null references public.finance_debts (id) on delete cascade,
  due_date date not null,
  amount_czk numeric(14, 2) not null,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  constraint finance_debt_installments_amount check (amount_czk >= 0)
);

create index if not exists finance_debt_installments_debt_idx
  on public.finance_debt_installments (debt_id, due_date);

alter table public.finance_debt_installments enable row level security;

create or replace function public.finance_recurring_day_only()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  if new.id is distinct from old.id
     or new.user_id is distinct from old.user_id
     or new.name is distinct from old.name
     or new.amount_czk is distinct from old.amount_czk
     or new.account is distinct from old.account
     or new.kind is distinct from old.kind
     or new.note is distinct from old.note
     or new.active is distinct from old.active
     or new.created_at is distinct from old.created_at
  then
    raise exception 'only day_of_month can change';
  end if;
  return new;
end;
$$;

drop trigger if exists finance_recurring_day_only on public.finance_recurring_payments;
create trigger finance_recurring_day_only
  before update on public.finance_recurring_payments
  for each row execute function public.finance_recurring_day_only();

create or replace function public.finance_installment_paid_only()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  if new.id is distinct from old.id
     or new.user_id is distinct from old.user_id
     or new.debt_id is distinct from old.debt_id
     or new.due_date is distinct from old.due_date
     or new.amount_czk is distinct from old.amount_czk
     or new.created_at is distinct from old.created_at
  then
    raise exception 'only paid_at can change';
  end if;
  return new;
end;
$$;

drop trigger if exists finance_installment_paid_only on public.finance_debt_installments;
create trigger finance_installment_paid_only
  before update on public.finance_debt_installments
  for each row execute function public.finance_installment_paid_only();

do $finance_upcoming_policies$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'finance_recurring_payments' and policyname = 'finance_recurring_payments_owner_select') then
    create policy finance_recurring_payments_owner_select on public.finance_recurring_payments
      for select to authenticated using ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'finance_recurring_payments' and policyname = 'finance_recurring_payments_owner_insert') then
    create policy finance_recurring_payments_owner_insert on public.finance_recurring_payments
      for insert to authenticated with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'finance_recurring_payments' and policyname = 'finance_recurring_payments_owner_update') then
    create policy finance_recurring_payments_owner_update on public.finance_recurring_payments
      for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'finance_debts' and policyname = 'finance_debts_owner_select') then
    create policy finance_debts_owner_select on public.finance_debts
      for select to authenticated using ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'finance_debts' and policyname = 'finance_debts_owner_insert') then
    create policy finance_debts_owner_insert on public.finance_debts
      for insert to authenticated with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'finance_debt_installments' and policyname = 'finance_debt_installments_owner_select') then
    create policy finance_debt_installments_owner_select on public.finance_debt_installments
      for select to authenticated using ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'finance_debt_installments' and policyname = 'finance_debt_installments_owner_insert') then
    create policy finance_debt_installments_owner_insert on public.finance_debt_installments
      for insert to authenticated with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'finance_debt_installments' and policyname = 'finance_debt_installments_owner_update') then
    create policy finance_debt_installments_owner_update on public.finance_debt_installments
      for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  end if;
end
$finance_upcoming_policies$;

revoke all on table public.finance_recurring_payments from public, anon, authenticated, service_role;
grant select, insert, update on public.finance_recurring_payments to authenticated;
grant select, insert, update on public.finance_recurring_payments to service_role;

revoke all on table public.finance_debts from public, anon, authenticated, service_role;
grant select, insert on public.finance_debts to authenticated;
grant select, insert on public.finance_debts to service_role;

revoke all on table public.finance_debt_installments from public, anon, authenticated, service_role;
grant select, insert, update on public.finance_debt_installments to authenticated;
grant select, insert, update on public.finance_debt_installments to service_role;

insert into public.finance_recurring_payments (user_id, name, amount_czk, day_of_month, account, kind, note)
select v.user_id, v.name, v.amount_czk, v.day_of_month, v.account, v.kind, v.note
from (
  values
    ('0ad9f1b3-ad97-4c32-9a49-195793111cfb'::uuid, 'Životní pojištění', 2362::numeric, 15::smallint, 'csob', 'trvala', 'Martin + Klárka. Trvalý příkaz na 115-6654290227/0100, účet 213293054'),
    ('0ad9f1b3-ad97-4c32-9a49-195793111cfb'::uuid, 'Rizikové pojištění Max', 294::numeric, 15::smallint, 'csob', 'trvala', 'Trvalý příkaz na 115-6654290227/0100, účet 213293054'),
    ('0ad9f1b3-ad97-4c32-9a49-195793111cfb'::uuid, 'Max strava', 700::numeric, 10::smallint, 'csob', 'trvala', 'Trvalý příkaz na 115-5494990237/0100'),
    ('0ad9f1b3-ad97-4c32-9a49-195793111cfb'::uuid, 'Rozhlasový poplatek', 55::numeric, 9::smallint, null, 'trvala', null),
    ('0ad9f1b3-ad97-4c32-9a49-195793111cfb'::uuid, 'Televizní poplatek', 150::numeric, 3::smallint, null, 'trvala', null),
    ('0ad9f1b3-ad97-4c32-9a49-195793111cfb'::uuid, 'Hypotéka', 4878.80::numeric, 25::smallint, 'csob', 'hypoteka', 'inkaso ČSOB. Martinův podíl 2 439,40 Kč. Zbývá 981 312 Kč, podíl 490 656 Kč. Sazba 2,29 %. fixace:2029-11-07')
) as v(user_id, name, amount_czk, day_of_month, account, kind, note)
where not exists (
  select 1 from public.finance_recurring_payments p
  where p.user_id = v.user_id and p.name = v.name
);

insert into public.finance_debts (user_id, creditor, label, principal_czk)
select '0ad9f1b3-ad97-4c32-9a49-195793111cfb'::uuid, 'Home Credit', 'Nákup na 1/4', 19049
where not exists (
  select 1 from public.finance_debts d
  where d.user_id = '0ad9f1b3-ad97-4c32-9a49-195793111cfb'
    and d.creditor = 'Home Credit'
    and d.label = 'Nákup na 1/4'
);

insert into public.finance_debt_installments (user_id, debt_id, due_date, amount_czk)
select d.user_id, d.id, v.due_date, 4861
from public.finance_debts d
cross join (
  values
    ('2027-01-20'::date),
    ('2027-02-20'::date),
    ('2027-03-20'::date),
    ('2027-04-20'::date)
) as v(due_date)
where d.user_id = '0ad9f1b3-ad97-4c32-9a49-195793111cfb'
  and d.creditor = 'Home Credit'
  and d.label = 'Nákup na 1/4'
  and not exists (
    select 1 from public.finance_debt_installments i
    where i.debt_id = d.id and i.due_date = v.due_date
  );
