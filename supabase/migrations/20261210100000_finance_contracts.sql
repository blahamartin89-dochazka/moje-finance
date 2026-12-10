-- Contracts for Moje finance. New finance_* tables, a private bucket,
-- and a separate assistant token. Does not update existing finance rows.

create table if not exists public.finance_contracts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  type text not null,
  title text not null,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  constraint finance_contracts_type check (type in ('dum', 'auto', 'zivot', 'hypoteka', 'jine')),
  constraint finance_contracts_status check (status in ('pending', 'ready')),
  constraint finance_contracts_title_len check (char_length(title) between 1 and 120)
);

create table if not exists public.finance_contract_files (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references public.finance_contracts (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  storage_path text not null,
  file_name text not null,
  content_type text,
  created_at timestamptz not null default now(),
  constraint finance_contract_files_path_len check (char_length(storage_path) between 1 and 500),
  constraint finance_contract_files_name_len check (char_length(file_name) between 1 and 200)
);

create table if not exists public.finance_contract_terms (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references public.finance_contracts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text,
  contract_number text,
  start_date date,
  end_date date,
  notice_period text,
  cancel_deadline date,
  premium_amount numeric(14, 2),
  premium_frequency text,
  mortgage_balance numeric(14, 2),
  mortgage_rate numeric(7, 3),
  fixation_end date,
  monthly_payment numeric(14, 2),
  notes text,
  extracted_at timestamptz not null default now(),
  constraint finance_contract_terms_amounts check (
    (premium_amount is null or premium_amount >= 0)
    and (mortgage_balance is null or mortgage_balance >= 0)
    and (monthly_payment is null or monthly_payment >= 0)
    and (mortgage_rate is null or (mortgage_rate >= 0 and mortgage_rate <= 100))
  )
);

create table if not exists public.finance_agent_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  token_hash text not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  constraint finance_agent_tokens_hash_unique unique (token_hash),
  constraint finance_agent_tokens_hash_hex check (token_hash ~ '^[0-9a-f]{64}$')
);

create index if not exists finance_contracts_user_idx on public.finance_contracts (user_id, created_at desc);
create index if not exists finance_contract_files_contract_idx on public.finance_contract_files (contract_id);
create index if not exists finance_contract_terms_contract_idx on public.finance_contract_terms (contract_id, extracted_at desc);
create index if not exists finance_agent_tokens_user_idx on public.finance_agent_tokens (user_id);

alter table public.finance_contracts enable row level security;
alter table public.finance_contract_files enable row level security;
alter table public.finance_contract_terms enable row level security;
alter table public.finance_agent_tokens enable row level security;

do $finance_contract_policies$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'finance_contracts' and policyname = 'finance_contracts_owner') then
    create policy finance_contracts_owner on public.finance_contracts
      for all to authenticated
      using ((select auth.uid()) = user_id)
      with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'finance_contract_files' and policyname = 'finance_contract_files_owner') then
    create policy finance_contract_files_owner on public.finance_contract_files
      for all to authenticated
      using ((select auth.uid()) = user_id)
      with check (
        (select auth.uid()) = user_id
        and exists (
          select 1 from public.finance_contracts as contract
          where contract.id = contract_id and contract.user_id = (select auth.uid())
        )
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'finance_contract_terms' and policyname = 'finance_contract_terms_owner_select') then
    create policy finance_contract_terms_owner_select on public.finance_contract_terms
      for select to authenticated
      using ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'finance_agent_tokens' and policyname = 'finance_agent_tokens_owner_select') then
    create policy finance_agent_tokens_owner_select on public.finance_agent_tokens
      for select to authenticated
      using ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'finance_agent_tokens' and policyname = 'finance_agent_tokens_owner_insert') then
    create policy finance_agent_tokens_owner_insert on public.finance_agent_tokens
      for insert to authenticated
      with check ((select auth.uid()) = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'finance_agent_tokens' and policyname = 'finance_agent_tokens_owner_delete') then
    create policy finance_agent_tokens_owner_delete on public.finance_agent_tokens
      for delete to authenticated
      using ((select auth.uid()) = user_id);
  end if;
end
$finance_contract_policies$;

revoke all on table public.finance_contracts from public, anon;
revoke all on table public.finance_contract_files from public, anon;
revoke all on table public.finance_contract_terms from public, anon;
revoke all on table public.finance_agent_tokens from public, anon;

grant select, insert, update, delete on public.finance_contracts to authenticated, service_role;
grant select, insert, update, delete on public.finance_contract_files to authenticated, service_role;
grant select on public.finance_contract_terms to authenticated;
grant select, insert on public.finance_contract_terms to service_role;
grant select, insert, delete on public.finance_agent_tokens to authenticated;
grant select, insert, update, delete on public.finance_agent_tokens to service_role;

create or replace function public.finance_contract_terms_mark_ready()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.finance_contracts
    set status = 'ready'
    where id = new.contract_id
      and user_id = new.user_id
      and status is distinct from 'ready';
  return new;
end;
$$;

revoke all on function public.finance_contract_terms_mark_ready() from public, anon, authenticated;
grant execute on function public.finance_contract_terms_mark_ready() to service_role;

drop trigger if exists finance_contract_terms_mark_ready on public.finance_contract_terms;
create trigger finance_contract_terms_mark_ready
  after insert on public.finance_contract_terms
  for each row execute function public.finance_contract_terms_mark_ready();

insert into storage.buckets (id, name, public, file_size_limit)
values ('finance-contracts', 'finance-contracts', false, 20971520)
on conflict (id) do nothing;

do $finance_storage_policies$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'finance_contracts_storage_select') then
    create policy finance_contracts_storage_select on storage.objects
      for select to authenticated
      using (
        bucket_id = 'finance-contracts'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'finance_contracts_storage_insert') then
    create policy finance_contracts_storage_insert on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'finance-contracts'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'finance_contracts_storage_delete') then
    create policy finance_contracts_storage_delete on storage.objects
      for delete to authenticated
      using (
        bucket_id = 'finance-contracts'
        and (storage.foldername(name))[1] = (select auth.uid())::text
      );
  end if;
end
$finance_storage_policies$;
