-- Overpayment and partial repayment need to change amount_czk.
-- Identity columns stay locked. Rows are never deleted; a retired tail is amount 0 and paid.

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
     or new.created_at is distinct from old.created_at
  then
    raise exception 'only paid_at and amount_czk can change';
  end if;
  if new.amount_czk < 0 then
    raise exception 'amount_czk cannot be negative';
  end if;
  return new;
end;
$$;
