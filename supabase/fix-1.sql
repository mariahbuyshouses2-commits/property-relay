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
