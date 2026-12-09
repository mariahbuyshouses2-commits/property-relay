-- Property Relay database. Run this once in Supabase: SQL Editor > New query > paste > Run.

create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'My workspace',
  created_at timestamptz not null default now()
);

create table if not exists public.members (
  workspace_id uuid not null references public.workspaces on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  email text,
  role text not null default 'member',
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create table if not exists public.invites (
  workspace_id uuid not null references public.workspaces on delete cascade,
  email text not null,
  created_at timestamptz not null default now(),
  primary key (workspace_id, email)
);

-- Every lead, deal, work order, message, event, application and property is one row.
create table if not exists public.items (
  workspace_id uuid not null references public.workspaces on delete cascade,
  kind text not null,
  id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  primary key (workspace_id, kind, id)
);
create index if not exists items_msg_phone on public.items ((data->>'phoneE164')) where kind = 'msg';

create or replace function public.is_member(ws uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where workspace_id = ws and user_id = auth.uid());
$$;

alter table public.workspaces enable row level security;
alter table public.members enable row level security;
alter table public.invites enable row level security;
alter table public.items enable row level security;

drop policy if exists ws_read on public.workspaces;
create policy ws_read on public.workspaces for select using (is_member(id));
drop policy if exists ws_rename on public.workspaces;
create policy ws_rename on public.workspaces for update using (is_member(id));

drop policy if exists mem_read on public.members;
create policy mem_read on public.members for select using (is_member(workspace_id));
drop policy if exists mem_remove on public.members;
create policy mem_remove on public.members for delete using (is_member(workspace_id) and user_id <> auth.uid());

drop policy if exists inv_all on public.invites;
create policy inv_all on public.invites for all using (is_member(workspace_id)) with check (is_member(workspace_id));

drop policy if exists items_all on public.items;
create policy items_all on public.items for all using (is_member(workspace_id)) with check (is_member(workspace_id));

-- Called after sign-in: joins any workspace that invited this email, otherwise makes one.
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

-- Live updates between teammates.
do $$ begin
  alter publication supabase_realtime add table public.items;
exception when duplicate_object then null; end $$;
alter table public.items replica identity full;
