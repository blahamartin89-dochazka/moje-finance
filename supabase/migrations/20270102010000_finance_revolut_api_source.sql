-- Allow Revolut transactions synced read-only from Enable Banking (PSD2).
-- Keeps all existing source values. Inserts are done directly (service role),
-- because public.finance_import_transaction only accepts csob_email/manual/apple_pay.
alter table public.finance_transactions drop constraint if exists finance_transactions_source;
alter table public.finance_transactions
  add constraint finance_transactions_source
  check (source = any (array['csob_email'::text, 'manual'::text, 'apple_pay'::text, 'revolut_api'::text]));
