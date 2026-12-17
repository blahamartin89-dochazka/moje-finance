-- Allow a separate joint Revolut balance. Existing rows stay as they are.

alter table public.finance_account_balances drop constraint if exists finance_account_balances_account_check;

alter table public.finance_account_balances
  add constraint finance_account_balances_account_check
  check (account in ('csob', 'airbank', 'revolut', 'revolut_joint'));
