-- Default privileges also granted update and delete to service_role.
-- This table stays insert and select only.

revoke all on table public.finance_holdings_snapshots from service_role;
grant select, insert on public.finance_holdings_snapshots to service_role;
