-- Shared Realtime signal core (team chat on Realtime, PR C1; spec sections 1.1, 1.2 and 1.9 with both review
-- resolutions). Reused by the seller Express signals and team chat in C1, and later by the customer chat and the team
-- groups. Rollback: docs/verification/team-chat-realtime-rollback.sql.
--
-- 1. One sender with a per-transaction outbox. realtime.send() runs its insert in its own subtransaction, and more than
--    64 of them in one transaction overflow the subtransaction cache and slow snapshots across the database. So writers
--    never call it directly: naturecare_private.live_enqueue() appends {topic,kind,id,revision} to a transaction-local
--    setting and, the first time in a transaction, inserts one marker row into the unlogged live_flush table. A deferred
--    constraint trigger on that row runs once at commit: it re-validates every topic and kind, dedupes (highest revision
--    per topic, kind and id), coalesces more than 10 ids of one kind on one topic (or a queued lane) into one lane signal
--    (id null), sends the access signals first under their own cap of 50, then at most 20 others, never more than 60
--    sends in all (each send is one subtransaction with its own XID), and drops the rest (receivers repair through their
--    sequence gap check or their next read). A rolled-back transaction sends nothing.
--    Only signals are ever capped, never the writes that queue them. Payload: exactly {kind,id,revision}.
-- 2. Two parameterless public wrappers, the only functions the realtime.messages policies call (Postgres checks EXECUTE
--    on every function in a policy for the calling role, and authenticated has no right on naturecare_private).
-- 3. The policy set on realtime.messages after this migration is exactly: captain_live_receive (the captain's own,
--    unchanged), nc_live_receive, nc_live_presence, and two generic restrictive policies that replace the captain's
--    captain_live_receive_only_own and captain_live_no_client_send for every family (captain, seller, team, chat, group):
--    no client broadcast on a family topic, and no receive of a family topic unless a wrapper or the captain's own-topic
--    rule allows it. The 'group:' family is reserved for the team groups (C3) and denied until C3 adds its branch; 'chat:'
--    is denied until the customer chat (C2) adds its branch. The captain's senders and topic stay as they are.
--
-- Guards, so the chain builds both on Supabase and on PGlite without a realtime schema: live_signals_off() is true when
-- realtime.send() is absent (the outbox is then silent), the wrappers answer false when realtime.topic() is absent, and the
-- policies are created only where realtime.messages exists. `set local naturecare.realtime = 'off'` silences one
-- transaction (bulk jobs, backfills, restores, test seeding).
begin;

create or replace function naturecare_private.live_signals_off() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(current_setting('naturecare.realtime', true), '') = 'off'
      or to_regprocedure('realtime.send(jsonb,text,text,boolean)') is null
$$;
revoke all on function naturecare_private.live_signals_off() from public, anon, authenticated;

-- One marker row per transaction (per flush). Unlogged: it lives only between the first enqueue and the commit.
create unlogged table if not exists naturecare_private.live_flush(
  txid xid8 primary key default pg_current_xact_id()
);
alter table naturecare_private.live_flush enable row level security;
revoke all on table naturecare_private.live_flush from public, anon, authenticated;

create or replace function naturecare_private.live_enqueue(p_topic text, p_kind text, p_id uuid, p_revision bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  box text := nullif(current_setting('naturecare.live_outbox', true), '');
begin
  if p_topic is null or p_kind is null or naturecare_private.live_signals_off() then return; end if;
  if box is null then
    insert into naturecare_private.live_flush default values on conflict do nothing;
    box := '[]';
  end if;
  perform set_config('naturecare.live_outbox',
    (box::jsonb || jsonb_build_array(jsonb_build_object('t', p_topic, 'k', p_kind, 'i', p_id, 'r', p_revision)))::text, true);
end $$;
revoke all on function naturecare_private.live_enqueue(text, text, uuid, bigint) from public, anon, authenticated;

-- Runs once per marker row at commit (or at `set constraints … immediate`). It clears the outbox and the marker first, so
-- a later enqueue in the same transaction starts a new outbox and a new flush.
create or replace function naturecare_private.live_flush_commit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  box jsonb := nullif(current_setting('naturecare.live_outbox', true), '')::jsonb;
  r record;
  n_access integer := 0;
  n_other integer := 0;
begin
  perform set_config('naturecare.live_outbox', '', true);
  delete from naturecare_private.live_flush where txid = new.txid;
  if box is null or jsonb_array_length(box) = 0 or naturecare_private.live_signals_off() then return null; end if;
  for r in
    with q as (
      select x.t topic, x.k kind, x.i id, x.r rev, o.ord
      from jsonb_array_elements(box) with ordinality o(e, ord),
        jsonb_to_record(o.e) x(t text, k text, i uuid, r bigint)
      -- Re-validated here, so only a canonical lower-case topic of a known family and a plain kind is ever sent.
      where x.t ~ ('^(captain:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
                  || '|seller:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
                  || '|team:[0-9a-f]{32}'
                  || '|(chat|group):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[0-9]{1,18})$')
        and x.k ~ '^[a-z][a-z_]{0,31}$'),
    per_id as (
      select topic, kind, id, max(rev) rev, min(ord) ord from q group by topic, kind, id),
    lanes as (
      select topic, kind, count(id) n, bool_or(id is null) has_lane, max(rev) rev, min(ord) ord
      from per_id group by topic, kind),
    out as (
      select p.topic, p.kind, p.id, p.rev, p.ord
      from per_id p join lanes l on l.topic = p.topic and l.kind = p.kind
      where l.n <= 10 and not l.has_lane
      union all
      select l.topic, l.kind, null::uuid, l.rev, l.ord from lanes l where l.n > 10 or l.has_lane)
    select * from out order by (kind = 'access') desc, ord
  loop
    if r.kind = 'access' then
      if n_access >= 50 then continue; end if;
      n_access := n_access + 1;
    else
      -- 60 in all: 50 access and 20 others would be 70 subtransactions, above the 64-entry cache (R8).
      if n_other >= 20 or n_access + n_other >= 60 then exit; end if;
      n_other := n_other + 1;
    end if;
    -- realtime.send() turns its own failures into a WARNING: a Realtime fault never aborts the business write.
    perform realtime.send(jsonb_build_object('kind', r.kind, 'id', r.id, 'revision', r.rev), 'changed', r.topic, true);
  end loop;
  return null;
end $$;
revoke all on function naturecare_private.live_flush_commit() from public, anon, authenticated;

drop trigger if exists live_flush_commit on naturecare_private.live_flush;
create constraint trigger live_flush_commit after insert on naturecare_private.live_flush
  deferrable initially deferred for each row execute function naturecare_private.live_flush_commit();

-- Team rooms: the real rule comes with the team chat migration (20261220100100), which replaces this body. Until then no
-- team topic is allowed. Never callable by clients; never wrapped with an actor parameter.
create or replace function naturecare_private.team_room_allowed(p_room text) returns boolean
language sql stable security definer set search_path = '' as $$ select false $$;
revoke all on function naturecare_private.team_room_allowed(text) from public, anon, authenticated;

-- The dispatchers. Each reads realtime.topic() itself and parses it before any family helper runs: a malformed,
-- upper-case or unknown topic answers false without an error. 'captain:' is decided by the captain's own policy,
-- 'chat:' by the customer chat (C2) and 'group:' by the team groups (C3), each of which adds its branch here; until then
-- they answer false. Through PostgREST realtime.topic is unset, so both answer false there.
create or replace function public.live_topic_allowed() returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  t text;
begin
  if to_regprocedure('realtime.topic()') is null then return false; end if;
  t := realtime.topic();
  if t is null then return false; end if;
  case split_part(t, ':', 1)
    when 'team' then
      if t !~ '^team:[0-9a-f]{32}$' then return false; end if;
      return coalesce(naturecare_private.team_room_allowed(substr(t, 6)), false);
    when 'seller' then
      if t !~ '^seller:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
      -- Realtime skips the API's subscription and runtime gate, so the rule checks them itself.
      if t is distinct from 'seller:' || naturecare_private.sales_actor()::text then return false; end if;
      return coalesce(public.subscription_is_current() and public.owner_runtime_available(), false);
    else
      return false;
  end case;
end $$;
revoke all on function public.live_topic_allowed() from public, anon;
grant execute on function public.live_topic_allowed() to authenticated;

-- Presence (online and typing) only in team chat. Customer chat and groups use no client Presence at all (review 2, F1);
-- the seller family has none.
create or replace function public.live_presence_allowed() returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  t text;
begin
  if to_regprocedure('realtime.topic()') is null then return false; end if;
  t := realtime.topic();
  if t is null or t !~ '^team:[0-9a-f]{32}$' then return false; end if;
  return coalesce(naturecare_private.team_room_allowed(substr(t, 6)), false);
end $$;
revoke all on function public.live_presence_allowed() from public, anon;
grant execute on function public.live_presence_allowed() to authenticated;

-- The policies, only where realtime.messages exists. The database sender runs as this migration's role, which bypasses
-- row-level security (checked first, as the captain migration does).
do $$
begin
  if to_regclass('realtime.messages') is null or to_regprocedure('realtime.topic()') is null then
    raise notice 'live signal core: realtime.messages absent, policies skipped';
    return;
  end if;
  if not (has_table_privilege(current_user, 'realtime.messages', 'INSERT')
      and exists (select 1 from pg_catalog.pg_roles r where r.rolname = current_user and (r.rolsuper or r.rolbypassrls))) then
    raise exception 'live signal core: % cannot write realtime.messages past row-level security; signals would be lost', current_user;
  end if;
  -- The generic restrictive policies replace the captain's two restrictive ones and keep their guarantees for every family.
  execute 'drop policy if exists captain_live_receive_only_own on realtime.messages';
  execute 'drop policy if exists captain_live_no_client_send on realtime.messages';
  execute 'drop policy if exists live_no_client_broadcast on realtime.messages';
  execute $p$create policy live_no_client_broadcast on realtime.messages as restrictive for insert to anon, authenticated
    with check (realtime.messages.extension <> 'broadcast'
      or not ((select realtime.topic()) ~* '^(captain|seller|team|chat|group):'))$p$;
  execute 'drop policy if exists live_receive_only_allowed on realtime.messages';
  execute $p$create policy live_receive_only_allowed on realtime.messages as restrictive for select to anon, authenticated
    using ((select realtime.topic()) !~* '^(captain|seller|team|chat|group):'
      or (select public.live_topic_allowed())
      or (select realtime.topic()) = 'captain:' || (select public.my_captain_id())::text)$p$;
  execute 'drop policy if exists nc_live_receive on realtime.messages';
  execute $p$create policy nc_live_receive on realtime.messages for select to authenticated
    using (realtime.messages.extension in ('broadcast', 'presence') and (select public.live_topic_allowed()))$p$;
  execute 'drop policy if exists nc_live_presence on realtime.messages';
  execute $p$create policy nc_live_presence on realtime.messages for insert to authenticated
    with check (realtime.messages.extension = 'presence' and (select public.live_presence_allowed()))$p$;
end $$;

commit;
