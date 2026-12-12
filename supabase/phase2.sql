-- Phase 2: property data usage and spending controls. Run once in Supabase SQL Editor. Safe to run again.
-- Properties, lists, saved searches and pipeline leads live in the existing items table (workspace RLS already applies).

-- Per-workspace limits. Members can read; only the workspace owner can change them.
create table if not exists public.usage_limits (
  workspace_id uuid primary key references public.workspaces on delete cascade,
  monthly_records int not null default 1000,     -- property records per calendar month
  confirm_over int not null default 25,          -- ask before any single search returning more than this
  per_minute int not null default 20,            -- property data calls per minute
  updated_at timestamptz not null default now()
);
alter table public.usage_limits enable row level security;
drop policy if exists ul_read on public.usage_limits;
create policy ul_read on public.usage_limits for select using (is_member(workspace_id));
drop policy if exists ul_write on public.usage_limits;
create policy ul_write on public.usage_limits for all
  using (exists (select 1 from members where workspace_id = usage_limits.workspace_id and user_id = auth.uid() and role = 'owner'))
  with check (exists (select 1 from members where workspace_id = usage_limits.workspace_id and user_id = auth.uid() and role = 'owner'));

-- Every property data call. Written only by the server; members can read their own workspace's rows.
create table if not exists public.api_usage (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces on delete cascade,
  user_id uuid,
  provider text not null default 'realestateapi',
  endpoint text not null,
  records int not null default 0,
  cached boolean not null default false,
  ok boolean not null default true,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists api_usage_ws_time on public.api_usage (workspace_id, created_at desc);
alter table public.api_usage enable row level security;
drop policy if exists au_read on public.api_usage;
create policy au_read on public.api_usage for select using (is_member(workspace_id));

-- Short-lived response cache, per workspace. Server only: no client policies at all.
create table if not exists public.api_cache (
  key text primary key,
  workspace_id uuid not null references public.workspaces on delete cascade,
  endpoint text not null,
  response jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists api_cache_time on public.api_cache (created_at);
alter table public.api_cache enable row level security;
