-- Server-only helper for finance-revolut-sync Edge Function to read Enable Banking secrets from Vault.
-- Callable ONLY by service_role; revoked from public, anon, and authenticated.
create or replace function public.finance_revolut_vault_secrets()
returns table (name text, decrypted_secret text)
language sql
security definer
set search_path = ''
as $$
  select s.name, s.decrypted_secret
  from vault.decrypted_secrets s
  where s.name in ('finance_enablebanking_private_key', 'finance_enablebanking_session_id');
$$;

revoke all on function public.finance_revolut_vault_secrets() from public, anon, authenticated;
grant execute on function public.finance_revolut_vault_secrets() to service_role;
