-- The console's operational sections on Realtime: orders, deferred orders, decision requests, captain requests and
-- Express (docs/console-realtime.ar.md). Built on the shared signal core (20261220100000) and the per-family switch
-- (20261220100100). Rollback: docs/verification/console-realtime-rollback.sql.
--
-- 1. One private topic per section, console:<section>, so an account hears only the sections it may read. The rule is the
--    one its RPCs already apply: console_can_access for orders, deferred orders and decisions, captain_requests_access
--    for the declared payments (its own section or finance), and console_full_admin for Express. Nobody broadcasts on a
--    console topic and it has no Presence.
-- 2. Signals, statement-level, through the outbox: {kind, id, revision} only, one kind per section and never a name, a
--    phone or an amount. The console then reads the part it shows through the RPCs it already uses.
-- 3. Bounded per transaction: a section sends at most three ids, then one signal without an id, whatever the size of the
--    transaction. What a transaction already queued is kept in a transaction-local setting, so a loop over thousands of
--    orders adds a small fixed cost to each statement and never grows the outbox.
-- 4. live_flush_commit sends the console last and under its own cap of 15 (five sections, three ids each), so it never
--    takes the place of a captain, seller or team signal. The limit of 60 sends in one transaction stays.
-- 5. The switch live_switches.console: off, nothing is sent and no console topic can be joined. A page opened after that
--    reads every 30 seconds; one that had joined reads every five minutes until its session renews or it is reopened,
--    because Realtime asks for the right to a topic when it is joined and when the token changes. live_families() keeps
--    its four keys: the apps read it and nothing they get changes.

-- Locks. Every order write reads live_switches (seller_rt_orders), so the tables whose writes send a signal are taken
-- first and the switches after them, as a write does. The wait is shorter than deadlock_timeout (1 s): when a sale is in
-- the way it is this migration that gives up with nothing changed, never the sale, and it can simply be run again.
do $$
begin
  set local lock_timeout = '800ms';
  lock table public.orders, public.order_items, public.price_requests, naturecare_private.order_followups,
    naturecare_private.order_decisions, naturecare_private.captain_payment_requests, naturecare_private.express_contract,
    naturecare_private.express_events in share row exclusive mode;
end $$;

alter table naturecare_private.live_switches add column console boolean not null default true;

create or replace function naturecare_private.live_on(p_family text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select case p_family when 'team' then s.team when 'chat' then s.chat when 'group' then s.groups
    when 'seller' then s.seller when 'console' then s.console end from naturecare_private.live_switches s), true)
$$;

-- 20261220100000's body with the console family: its topics are known, sent after every other signal, and capped apart.
create or replace function naturecare_private.live_flush_commit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  box jsonb := nullif(current_setting('naturecare.live_outbox', true), '')::jsonb;
  r record;
  n_access integer := 0;
  n_other integer := 0;
  n_console integer := 0;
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
                  || '|(chat|group):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[0-9]{1,18}'
                  || '|console:(orders|followups|decisions|captain-requests|express))$')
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
    select *, topic like 'console:%' as console from out order by (topic like 'console:%'), (kind = 'access') desc, ord
  loop
    -- 60 in all: every send is one subtransaction, and the cache holds 64 (R8).
    if n_access + n_other + n_console >= 60 then exit; end if;
    if r.console then
      if n_console >= 15 then exit; end if;
      n_console := n_console + 1;
    elsif r.kind = 'access' then
      if n_access >= 50 then continue; end if;
      n_access := n_access + 1;
    else
      -- The rest of the others is dropped; the console's own come after them.
      if n_other >= 20 then continue; end if;
      n_other := n_other + 1;
    end if;
    -- realtime.send() turns its own failures into a WARNING: a Realtime fault never aborts the business write.
    perform realtime.send(jsonb_build_object('kind', r.kind, 'id', r.id, 'revision', r.rev), 'changed', r.topic, true);
  end loop;
  return null;
end $$;

-- Whether the console hears this transaction. The body is parsed here (begin atomic), so the database records that the
-- console depends on the signal core: docs/verification/team-chat-realtime-rollback.sql, which removes the core, stops
-- with nothing changed until the console's own rollback has run, and an order write never meets a missing function.
create function naturecare_private.console_rt_on() returns boolean
language sql stable security definer set search_path = ''
begin atomic
  select not naturecare_private.live_signals_off() and naturecare_private.live_on('console');
end;
revoke all on function naturecare_private.console_rt_on() from public, anon, authenticated;

-- Queues the changed ids of one section: three in a transaction, then the whole section once (id null). A null among the
-- ids means a change that belongs to no record. The setting holds what this transaction queued: '' nothing, '*' the
-- section, otherwise its ids, 37 characters each. A rolled-back savepoint takes it back with its signals.
create function naturecare_private.console_rt_signal(p_section text, p_kind text, p_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  mark constant text := 'naturecare.live_console_' || pg_catalog.replace(p_section, '-', '_');
  queued text := coalesce(current_setting(mark, true), '');
  fresh uuid[];
  whole boolean;
  rev bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
begin
  if p_ids is null or cardinality(p_ids) = 0 or queued = '*' then return; end if;
  whole := array_position(p_ids, null) is not null;
  if not whole then
    select array_agg(distinct x.id) into fresh from unnest(p_ids) x(id) where strpos(queued, x.id::text) = 0;
    if fresh is null then return; end if;
    whole := length(queued) / 37 + cardinality(fresh) > 3;
  end if;
  if whole then
    perform naturecare_private.live_enqueue('console:' || p_section, p_kind, null, rev);
    perform set_config(mark, '*', true);
    return;
  end if;
  perform naturecare_private.live_enqueue('console:' || p_section, p_kind, x.id, rev) from unnest(fresh) x(id);
  perform set_config(mark, queued || array_to_string(fresh, ',') || ',', true);
end $$;
revoke all on function naturecare_private.console_rt_signal(text, text, uuid[]) from public, anon, authenticated;

-- Orders. Four ids are enough to know that a statement changed more than three. An Express order whose status, amounts or
-- captain changed is shown in the Express queue too; an ordinary order costs that check one index probe, and only the
-- Express orders of a statement are compared with their old rows, which have no index.
create function naturecare_private.console_rt_orders() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not naturecare_private.console_rt_on() then return null; end if;
  if tg_op = 'INSERT' then
    perform naturecare_private.console_rt_signal('orders', 'order',
      array(select n.id from rt_new n limit 4));
  elsif tg_op = 'UPDATE' then
    perform naturecare_private.console_rt_signal('orders', 'order',
      array(select n.id from rt_new n limit 4));
    perform naturecare_private.console_rt_signal('express', 'express',
      array(with e as materialized (select n.id, n.status, n.total, n.delivery_fee, n.captain_id
          from rt_new n join naturecare_private.express_contract x on x.id = n.id)
        select e.id from e join rt_old o on o.id = e.id
        where (e.status, e.total, e.delivery_fee, e.captain_id) is distinct from (o.status, o.total, o.delivery_fee, o.captain_id)
        limit 4));
  else
    perform naturecare_private.console_rt_signal('orders', 'order',
      array(select o.id from rt_old o limit 4));
  end if;
  return null;
end $$;
revoke all on function naturecare_private.console_rt_orders() from public, anon, authenticated;
create trigger console_rt_orders_ins after insert on public.orders referencing new table as rt_new
  for each statement execute function naturecare_private.console_rt_orders();
create trigger console_rt_orders_upd after update on public.orders referencing old table as rt_old new table as rt_new
  for each statement execute function naturecare_private.console_rt_orders();
create trigger console_rt_orders_del after delete on public.orders referencing old table as rt_old
  for each statement execute function naturecare_private.console_rt_orders();

-- Rows of an order that can change without its own row: its lines and its price requests. Signalled as the order.
create function naturecare_private.console_rt_order_rows() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not naturecare_private.console_rt_on() then return null; end if;
  -- Each transition table exists only for the operations that have it.
  if tg_op = 'DELETE' then
    perform naturecare_private.console_rt_signal('orders', 'order', array(select distinct o.order_id from rt_old o limit 4));
  else
    perform naturecare_private.console_rt_signal('orders', 'order', array(select distinct n.order_id from rt_new n limit 4));
  end if;
  return null;
end $$;
revoke all on function naturecare_private.console_rt_order_rows() from public, anon, authenticated;
create trigger console_rt_order_items_ins after insert on public.order_items referencing new table as rt_new
  for each statement execute function naturecare_private.console_rt_order_rows();
create trigger console_rt_order_items_upd after update on public.order_items referencing new table as rt_new
  for each statement execute function naturecare_private.console_rt_order_rows();
create trigger console_rt_order_items_del after delete on public.order_items referencing old table as rt_old
  for each statement execute function naturecare_private.console_rt_order_rows();
create trigger console_rt_price_requests_ins after insert on public.price_requests referencing new table as rt_new
  for each statement execute function naturecare_private.console_rt_order_rows();
create trigger console_rt_price_requests_upd after update on public.price_requests referencing new table as rt_new
  for each statement execute function naturecare_private.console_rt_order_rows();

-- The sections whose record is the changed row itself. tg_argv: section, kind.
create function naturecare_private.console_rt_rows() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not naturecare_private.console_rt_on() then return null; end if;
  perform naturecare_private.console_rt_signal(tg_argv[0], tg_argv[1], array(select n.id from rt_new n limit 4));
  return null;
end $$;
revoke all on function naturecare_private.console_rt_rows() from public, anon, authenticated;
create trigger console_rt_followups_ins after insert on naturecare_private.order_followups referencing new table as rt_new
  for each statement execute function naturecare_private.console_rt_rows('followups', 'followup');
create trigger console_rt_followups_upd after update on naturecare_private.order_followups referencing new table as rt_new
  for each statement execute function naturecare_private.console_rt_rows('followups', 'followup');
create trigger console_rt_decisions_ins after insert on naturecare_private.order_decisions referencing new table as rt_new
  for each statement execute function naturecare_private.console_rt_rows('decisions', 'decision');
create trigger console_rt_decisions_upd after update on naturecare_private.order_decisions referencing new table as rt_new
  for each statement execute function naturecare_private.console_rt_rows('decisions', 'decision');
create trigger console_rt_requests_ins after insert on naturecare_private.captain_payment_requests referencing new table as rt_new
  for each statement execute function naturecare_private.console_rt_rows('captain-requests', 'request');
create trigger console_rt_requests_upd after update on naturecare_private.captain_payment_requests referencing new table as rt_new
  for each statement execute function naturecare_private.console_rt_rows('captain-requests', 'request');
create trigger console_rt_express_contract_ins after insert on naturecare_private.express_contract referencing new table as rt_new
  for each statement execute function naturecare_private.console_rt_rows('express', 'express');
create trigger console_rt_express_contract_upd after update on naturecare_private.express_contract referencing new table as rt_new
  for each statement execute function naturecare_private.console_rt_rows('express', 'express');

-- An Express event names its order; the settings, a pause and a resume name none (the whole section).
create function naturecare_private.console_rt_express_events() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not naturecare_private.console_rt_on() then return null; end if;
  perform naturecare_private.console_rt_signal('express', 'express', array(select distinct n.sale from rt_new n limit 4));
  return null;
end $$;
revoke all on function naturecare_private.console_rt_express_events() from public, anon, authenticated;
create trigger console_rt_express_events_ins after insert on naturecare_private.express_events referencing new table as rt_new
  for each statement execute function naturecare_private.console_rt_express_events();

-- Who may join a section's topic: the rule its RPCs apply. Read by public.live_topic_allowed() only. Section staff get
-- their right from public.is_admin() by the name of the RPC they call, which a Realtime join has not, so the section is
-- asked for directly; console_can_access checks the subscription and the owner runtime too.
create function naturecare_private.console_topic_allowed(p_section text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if not naturecare_private.live_on('console') then return false; end if;
  return coalesce(case p_section
    when 'orders' then public.console_can_access('orders', false)
    when 'followups' then public.console_can_access('followups', false)
    when 'decisions' then public.console_can_access('decisions', false)
    when 'captain-requests' then naturecare_private.captain_requests_access(false)
    when 'express' then naturecare_private.console_full_admin()
    else false end, false);
end $$;
revoke all on function naturecare_private.console_topic_allowed(text) from public, anon, authenticated;

-- 20261220100000's dispatcher with the console family. Grants are kept by create or replace.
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
    when 'console' then
      return naturecare_private.console_topic_allowed(substr(t, 9));
    else
      return false;
  end case;
end $$;

-- The two generic restrictive policies cover the new family: no client broadcast on it, and no receive unless the
-- dispatcher allows the topic. nc_live_receive and nc_live_presence stay as they are.
do $$
begin
  if to_regclass('realtime.messages') is null or to_regprocedure('realtime.topic()') is null then
    raise notice 'console live signals: realtime.messages absent, policies skipped';
    return;
  end if;
  execute 'drop policy if exists live_no_client_broadcast on realtime.messages';
  execute $p$create policy live_no_client_broadcast on realtime.messages as restrictive for insert to anon, authenticated
    with check (realtime.messages.extension <> 'broadcast'
      or not ((select realtime.topic()) ~* '^(captain|seller|team|chat|group|console):'))$p$;
  execute 'drop policy if exists live_receive_only_allowed on realtime.messages';
  execute $p$create policy live_receive_only_allowed on realtime.messages as restrictive for select to anon, authenticated
    using ((select realtime.topic()) !~* '^(captain|seller|team|chat|group|console):'
      or (select public.live_topic_allowed())
      or (select realtime.topic()) = 'captain:' || (select public.my_captain_id())::text)$p$;
end $$;
