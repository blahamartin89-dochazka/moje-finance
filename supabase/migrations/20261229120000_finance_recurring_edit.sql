-- Standing payments can be edited and deleted by their owner.
-- Adds a stored group for the Co platím overview. Existing rows stay as they are.

alter table public.finance_recurring_payments
  add column if not exists pay_group text;

alter table public.finance_recurring_payments
  drop constraint if exists finance_recurring_payments_pay_group;

alter table public.finance_recurring_payments
  add constraint finance_recurring_payments_pay_group
  check (pay_group is null or pay_group in ('domov', 'auto', 'predplatne', 'rodina', 'ostatni'));

create or replace function public.finance_recurring_edit()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  if new.id is distinct from old.id
     or new.user_id is distinct from old.user_id
     or new.created_at is distinct from old.created_at
  then
    raise exception 'id, user_id and created_at cannot change';
  end if;
  return new;
end;
$$;

drop trigger if exists finance_recurring_day_only on public.finance_recurring_payments;
drop trigger if exists finance_recurring_edit on public.finance_recurring_payments;
create trigger finance_recurring_edit
  before update on public.finance_recurring_payments
  for each row execute function public.finance_recurring_edit();

drop function if exists public.finance_recurring_day_only();

do $finance_recurring_delete_policy$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'finance_recurring_payments'
      and policyname = 'finance_recurring_payments_owner_delete'
  ) then
    create policy finance_recurring_payments_owner_delete on public.finance_recurring_payments
      for delete to authenticated
      using ((select auth.uid()) = user_id);
  end if;
end
$finance_recurring_delete_policy$;

grant delete on public.finance_recurring_payments to authenticated;
