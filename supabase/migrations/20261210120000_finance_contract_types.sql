-- Add contract types. Existing rows stay as they are.
alter table public.finance_contracts drop constraint if exists finance_contracts_type;
alter table public.finance_contracts
  add constraint finance_contracts_type
  check (type in ('dum', 'auto', 'zivot', 'hypoteka', 'energie', 'telefon', 'jine'));
