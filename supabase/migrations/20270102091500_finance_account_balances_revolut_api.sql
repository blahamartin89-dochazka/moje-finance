-- Allow automatic Revolut balance snapshots. Keeps all existing source values.
alter table public.finance_account_balances drop constraint if exists finance_account_balances_source_check;
alter table public.finance_account_balances
  add constraint finance_account_balances_source_check
  check (source in ('email', 'manual', 'revolut_api'));
