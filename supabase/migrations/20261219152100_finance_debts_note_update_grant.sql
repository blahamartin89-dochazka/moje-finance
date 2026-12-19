-- The note field can be saved only if authenticated users may update their own debt row.
grant update on public.finance_debts to authenticated;
