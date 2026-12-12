-- Phase 2: property data usage and spending controls, plus Fix 1 (duplicate workspaces). Run once in Supabase SQL Editor. Safe to run again.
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

-- Fix 1 (Dec 9): stop duplicate workspaces on sign-in, and remove the empty duplicates it made.
create or replace function public.bootstrap() returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  my_email text := lower(coalesce(auth.jwt()->>'email', ''));
  ws uuid;
begin
  if me is null then raise exception 'not signed in'; end if;
  perform pg_advisory_xact_lock(hashtext(me::text));
  insert into members (workspace_id, user_id, email)
    select workspace_id, me, my_email from invites where lower(email) = my_email
    on conflict do nothing;
  delete from invites where lower(email) = my_email;
  select m.workspace_id into ws from members m where m.user_id = me
    order by (select count(*) from items i where i.workspace_id = m.workspace_id) desc, m.created_at limit 1;
  if ws is null then
    insert into workspaces default values returning id into ws;
    insert into members (workspace_id, user_id, email, role) values (ws, me, my_email, 'owner');
  end if;
  return ws;
end $$;
grant execute on function public.bootstrap() to authenticated;

delete from public.workspaces w
where (select count(*) from public.items i where i.workspace_id = w.id) <= 1
  and (select count(*) from public.members m where m.workspace_id = w.id) = 1
  and exists (
    select 1 from public.members m1
    join public.members m2 on m2.user_id = m1.user_id and m2.workspace_id <> m1.workspace_id
    where m1.workspace_id = w.id
      and (select count(*) from public.items i2 where i2.workspace_id = m2.workspace_id) > 1);
