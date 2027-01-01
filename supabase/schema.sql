-- =====================================================================
-- meowxX0 Atelier — Supabase Database Schema & Atomic Quota Functions
-- Run this once inside: Supabase Dashboard -> SQL Editor -> New Query
-- =====================================================================

-- 1. User profiles holding credit balance & daily free status
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  credits integer not null default 0 check (credits >= 0),
  last_free_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Generation audit log (no raw uploaded user photos stored here)
create table if not exists public.generations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  preset_id text not null,
  used_type text not null check (used_type in ('free', 'credit')),
  had_outfit boolean not null default false,
  status text not null default 'succeeded' check (status in ('pending', 'succeeded', 'refunded')),
  created_at timestamptz not null default now()
);

-- 3. Payment / credit top-up ledger (prevents double-crediting webhooks)
create table if not exists public.credit_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,
  external_payment_id text not null unique,
  credits_added integer not null check (credits_added > 0),
  amount_label text,
  created_at timestamptz not null default now()
);

-- Enable Row Level Security (RLS)
alter table public.profiles enable row level security;
alter table public.generations enable row level security;
alter table public.credit_transactions enable row level security;

-- Users can ONLY read their own profile and history; they CANNOT edit credits directly!
drop policy if exists "Users read own profile" on public.profiles;
create policy "Users read own profile"
  on public.profiles for select
  using (auth.uid() = id);

drop policy if exists "Users read own generations" on public.generations;
create policy "Users read own generations"
  on public.generations for select
  using (auth.uid() = user_id);

drop policy if exists "Users read own credit transactions" on public.credit_transactions;
create policy "Users read own credit transactions"
  on public.credit_transactions for select
  using (auth.uid() = user_id);

-- Auto-create profile row whenever a new user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Atomic quota check & deduction (called ONLY by server using service_role key)
create or replace function public.consume_generation_quota(p_user_id uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  v_today date := (now() at time zone 'utc')::date;
  v_profile public.profiles%rowtype;
begin
  -- Ensure profile row exists
  insert into public.profiles (id)
  values (p_user_id)
  on conflict (id) do nothing;

  -- Lock row to prevent race conditions / double-click abuse
  select * into v_profile
  from public.profiles
  where id = p_user_id
  for update;

  -- Use 1 free daily portrait first
  if v_profile.last_free_date is null or v_profile.last_free_date < v_today then
    update public.profiles
    set last_free_date = v_today,
        updated_at = now()
    where id = p_user_id;

    return jsonb_build_object(
      'allowed', true,
      'used_type', 'free',
      'free_remaining', 0,
      'credits_remaining', v_profile.credits
    );
  end if;

  -- Otherwise spend 1 credit
  if v_profile.credits > 0 then
    update public.profiles
    set credits = credits - 1,
        updated_at = now()
    where id = p_user_id;

    return jsonb_build_object(
      'allowed', true,
      'used_type', 'credit',
      'free_remaining', 0,
      'credits_remaining', v_profile.credits - 1
    );
  end if;

  -- Out of quota
  return jsonb_build_object(
    'allowed', false,
    'used_type', null,
    'free_remaining', 0,
    'credits_remaining', 0
  );
end;
$$;

-- Refund helper if upstream AI generation fails
create or replace function public.refund_generation_quota(p_user_id uuid, p_used_type text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_today date := (now() at time zone 'utc')::date;
begin
  if p_used_type = 'free' then
    update public.profiles
    set last_free_date = case when last_free_date = v_today then null else last_free_date end,
        updated_at = now()
    where id = p_user_id;
  elsif p_used_type = 'credit' then
    update public.profiles
    set credits = credits + 1,
        updated_at = now()
    where id = p_user_id;
  end if;
end;
$$;

-- Atomic credit top-up for payment webhooks (idempotent by external_payment_id)
create or replace function public.add_credits_idempotent(
  p_user_id uuid,
  p_provider text,
  p_external_payment_id text,
  p_credits integer,
  p_amount_label text default null
)
returns boolean
language plpgsql
security definer set search_path = public
as $$
declare
  v_inserted integer;
begin
  insert into public.credit_transactions (user_id, provider, external_payment_id, credits_added, amount_label)
  values (p_user_id, p_provider, p_external_payment_id, p_credits, p_amount_label)
  on conflict (external_payment_id) do nothing;

  get diagnostics v_inserted = row_count;

  if v_inserted = 0 then
    return false; -- Already processed
  end if;

  update public.profiles
  set credits = credits + p_credits,
      updated_at = now()
  where id = p_user_id;

  return true;
end;
$$;

-- Restrict RPC execution strictly to the backend service_role key
revoke execute on function public.consume_generation_quota(uuid) from public, anon, authenticated;
revoke execute on function public.refund_generation_quota(uuid, text) from public, anon, authenticated;
revoke execute on function public.add_credits_idempotent(uuid, text, text, integer, text) from public, anon, authenticated;

grant execute on function public.consume_generation_quota(uuid) to service_role;
grant execute on function public.refund_generation_quota(uuid, text) to service_role;
grant execute on function public.add_credits_idempotent(uuid, text, text, integer, text) to service_role;
