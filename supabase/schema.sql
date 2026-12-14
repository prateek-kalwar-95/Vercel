-- Pushport Supabase Schema (Project: wgrabvvbeewhjddpekzq)
-- Run this entire script once in Supabase Dashboard -> SQL Editor -> New Query

-- 1. User Profiles (automatically populated on signup)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  avatar_url text,
  github_username text,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id);

-- Trigger to create profile row on auth.users insert
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url, github_username)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    new.raw_user_meta_data ->> 'avatar_url',
    new.raw_user_meta_data ->> 'user_name'
  )
  on conflict (id) do update
  set
    email = excluded.email,
    full_name = coalesce(excluded.full_name, public.profiles.full_name),
    avatar_url = coalesce(excluded.avatar_url, public.profiles.avatar_url),
    github_username = coalesce(excluded.github_username, public.profiles.github_username);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 2. Deployments (nullable user_id supports temporary anonymous guest deploys)
create table if not exists public.deployments (
  id text primary key,
  user_id uuid references auth.users(id) on delete set null,
  user_email text,
  repo_url text not null,
  repo_name text not null,
  root_dir text not null default '',
  branch text,
  commit_hash text,
  commit_message text,
  alias_id text not null,
  redeploy_of text,
  status text not null default 'cloning',
  url text,
  snapshot_url text,
  s3_prefix text,
  dist_prefix text,
  duration integer,
  error text,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.deployments
  add column if not exists user_email text;

alter table public.deployments
  add column if not exists s3_prefix text;

alter table public.deployments
  add column if not exists dist_prefix text;

alter table public.deployments
  add column if not exists commit_hash text;

alter table public.deployments
  add column if not exists commit_message text;

create index if not exists idx_deployments_user_created
  on public.deployments (user_id, created_at desc);

create index if not exists idx_deployments_user_email
  on public.deployments (user_email, created_at desc);

create index if not exists idx_deployments_expires_at
  on public.deployments (expires_at)
  where expires_at is not null;

alter table public.deployments enable row level security;

drop policy if exists "Users can view own deployments" on public.deployments;
create policy "Users can view own deployments"
  on public.deployments for select
  using (auth.uid() = user_id);

-- 3. Active Production Aliases (durable backup for Redis alias:<subdomain>)
create table if not exists public.active_aliases (
  alias_id text primary key,
  deployment_id text not null references public.deployments(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.active_aliases enable row level security;

drop policy if exists "Users can view own aliases" on public.active_aliases;
create policy "Users can view own aliases"
  on public.active_aliases for select
  using (auth.uid() = user_id);

-- 4. Build-Time Environment Variables (durable backup for Redis deployment-env:<id>)
create table if not exists public.deployment_env_vars (
  deployment_id text primary key references public.deployments(id) on delete cascade,
  items jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.deployment_env_vars enable row level security;

drop policy if exists "Users can view own deployment env vars" on public.deployment_env_vars;
create policy "Users can view own deployment env vars"
  on public.deployment_env_vars for select
  using (
    exists (
      select 1 from public.deployments d
      where d.id = deployment_id and d.user_id = auth.uid()
    )
  );
