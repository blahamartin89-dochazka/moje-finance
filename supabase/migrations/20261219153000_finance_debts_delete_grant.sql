-- Owner delete policies already exist. The authenticated role also needs the table privilege.
grant delete on public.finance_debts to authenticated;
grant delete on public.finance_debt_installments to authenticated;
