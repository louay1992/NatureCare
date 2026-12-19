-- Captain private Realtime channels (owner decision 12, 2026-12-19; docs/captain-realtime-performance.ar.md).
--
-- The database tells a captain's open app "something of yours changed" with a content-free Broadcast signal on the
-- private topic captain:<captains.id>, sent by realtime.send() inside the writing transaction (a rolled-back write
-- sends nothing). Payload: exactly {kind, id, revision}; never names, phones, prices or amounts. The app then reads only
-- the affected row through the existing protected reads (row-level security unchanged).
--
-- Nothing is added to or removed from the supabase_realtime publication (production: no tables). Old installed apps
-- keep their postgres_changes channels and 20 s poll and lose nothing.
--
-- Explicit guards, so the chain builds both on Supabase and on the PGlite fixture without a realtime schema:
--   * naturecare_private.captain_signals_off(): no realtime.send() → every trigger returns at once;
--   * set local naturecare.realtime = 'off' silences one transaction (bulk jobs, backfills, restores, test seeding);
--   * the realtime.messages policies are created only where that table exists.
-- Rollback: docs/verification/captain-realtime-rollback.sql.
begin;

create function naturecare_private.captain_signals_off() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(current_setting('naturecare.realtime', true), '') = 'off'
      or to_regprocedure('realtime.send(jsonb,text,text,boolean)') is null
$$;
revoke all on function naturecare_private.captain_signals_off() from public, anon, authenticated;

-- One sender. realtime.send() turns its own failures into a WARNING, so a Realtime fault never aborts a business write.
create function naturecare_private.captain_signal(p_captain uuid, p_kind text, p_id uuid, p_revision bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_captain is null or naturecare_private.captain_signals_off() then return; end if;
  perform realtime.send(jsonb_build_object('kind', p_kind, 'id', p_id, 'revision', p_revision),
    'changed', 'captain:' || p_captain::text, true);
end $$;
revoke all on function naturecare_private.captain_signal(uuid, text, uuid, bigint) from public, anon, authenticated;

-- Bounded fan-out for one statement: up to 10 signals per captain and kind; above that one lane signal (id null) that
-- asks the app for a delta read of that lane instead of one read per row.
create function naturecare_private.captain_signal_batch(p_rows jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if p_rows is null or jsonb_array_length(p_rows) = 0 or naturecare_private.captain_signals_off() then return; end if;
  for r in
    select x.cap, x.kind, count(*) n, (array_agg(x.id order by x.id))[1:10] ids, (array_agg(x.rev order by x.id))[1:10] revs
    from (select distinct * from jsonb_to_recordset(p_rows) as y(cap uuid, kind text, id uuid, rev bigint)) x
    where x.cap is not null group by x.cap, x.kind
  loop
    if r.n > 10 then perform naturecare_private.captain_signal(r.cap, r.kind, null, null);
    else
      for i in 1 .. r.n loop perform naturecare_private.captain_signal(r.cap, r.kind, r.ids[i], r.revs[i]); end loop;
    end if;
  end loop;
end $$;
revoke all on function naturecare_private.captain_signal_batch(jsonb) from public, anon, authenticated;

-- Orders: every write moves tracking_revision (nc_tracking_revision), so every update is a change the captain can see.
-- A reassigned order also tells the old captain, whose targeted read then finds it gone.
create function naturecare_private.captain_rt_orders() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if naturecare_private.captain_signals_off() then return null; end if;
  if tg_op = 'INSERT' then
    perform naturecare_private.captain_signal_batch((select jsonb_agg(jsonb_build_object('cap', n.captain_id, 'kind', 'order',
      'id', n.id, 'rev', n.tracking_revision)) from rt_new n where n.captain_id is not null));
  elsif tg_op = 'UPDATE' then
    perform naturecare_private.captain_signal_batch((select jsonb_agg(jsonb_build_object('cap', c.cap, 'kind', 'order',
      'id', c.id, 'rev', c.rev)) from (
        select n.captain_id cap, n.id, n.tracking_revision rev from rt_new n where n.captain_id is not null
        union
        select o.captain_id, o.id, n.tracking_revision from rt_old o join rt_new n on n.id = o.id
        where o.captain_id is not null and o.captain_id is distinct from n.captain_id) c));
  else
    perform naturecare_private.captain_signal_batch((select jsonb_agg(jsonb_build_object('cap', o.captain_id, 'kind', 'order',
      'id', o.id, 'rev', null)) from rt_old o where o.captain_id is not null));
  end if;
  return null;
end $$;
revoke all on function naturecare_private.captain_rt_orders() from public, anon, authenticated;
create trigger captain_rt_orders_ins after insert on public.orders referencing new table as rt_new
  for each statement execute function naturecare_private.captain_rt_orders();
create trigger captain_rt_orders_upd after update on public.orders referencing old table as rt_old new table as rt_new
  for each statement execute function naturecare_private.captain_rt_orders();
create trigger captain_rt_orders_del after delete on public.orders referencing old table as rt_old
  for each statement execute function naturecare_private.captain_rt_orders();

-- Rows that carry (id, captain_id): payments and price requests. tg_argv[0] is the signal kind.
create function naturecare_private.captain_rt_rows() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if naturecare_private.captain_signals_off() then return null; end if;
  if tg_op = 'INSERT' then
    perform naturecare_private.captain_signal_batch((select jsonb_agg(jsonb_build_object('cap', n.captain_id, 'kind', tg_argv[0],
      'id', n.id, 'rev', null)) from rt_new n where n.captain_id is not null));
  elsif tg_op = 'UPDATE' then
    perform naturecare_private.captain_signal_batch((select jsonb_agg(jsonb_build_object('cap', c.cap, 'kind', tg_argv[0],
      'id', c.id, 'rev', null)) from (select n.captain_id cap, n.id from rt_new n union select o.captain_id, o.id from rt_old o) c
      where c.cap is not null));
  else
    perform naturecare_private.captain_signal_batch((select jsonb_agg(jsonb_build_object('cap', o.captain_id, 'kind', tg_argv[0],
      'id', o.id, 'rev', null)) from rt_old o where o.captain_id is not null));
  end if;
  return null;
end $$;
revoke all on function naturecare_private.captain_rt_rows() from public, anon, authenticated;
create trigger captain_rt_payments_ins after insert on public.captain_payments referencing new table as rt_new
  for each statement execute function naturecare_private.captain_rt_rows('payment');
create trigger captain_rt_payments_upd after update on public.captain_payments referencing old table as rt_old new table as rt_new
  for each statement execute function naturecare_private.captain_rt_rows('payment');
create trigger captain_rt_payments_del after delete on public.captain_payments referencing old table as rt_old
  for each statement execute function naturecare_private.captain_rt_rows('payment');
create trigger captain_rt_prices_ins after insert on public.price_requests referencing new table as rt_new
  for each statement execute function naturecare_private.captain_rt_rows('price');
create trigger captain_rt_prices_upd after update on public.price_requests referencing old table as rt_old new table as rt_new
  for each statement execute function naturecare_private.captain_rt_rows('price');

-- Every captain notice, whether written by public.notify() or inserted directly (peer transfers, stock handoffs and
-- invoices, exchanges).
create function naturecare_private.captain_rt_notices() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if naturecare_private.captain_signals_off() then return null; end if;
  perform naturecare_private.captain_signal_batch((select jsonb_agg(jsonb_build_object('cap', n.captain_id, 'kind', 'notice',
    'id', n.id, 'rev', null)) from rt_new n where n.audience = 'captain' and n.captain_id is not null));
  return null;
end $$;
revoke all on function naturecare_private.captain_rt_notices() from public, anon, authenticated;
create trigger captain_rt_notices_ins after insert on public.notifications referencing new table as rt_new
  for each statement execute function naturecare_private.captain_rt_notices();

-- Stock of a captain's own warehouse (id = product). A main warehouse has no captain and produces nothing.
create function naturecare_private.captain_rt_stock() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if naturecare_private.captain_signals_off() then return null; end if;
  if tg_op = 'INSERT' then
    perform naturecare_private.captain_signal_batch((select jsonb_agg(jsonb_build_object('cap', c.id, 'kind', 'stock',
      'id', s.product_id, 'rev', null)) from rt_new s join public.captains c on c.warehouse_id = s.warehouse_id and c.active));
  elsif tg_op = 'UPDATE' then
    perform naturecare_private.captain_signal_batch((select jsonb_agg(jsonb_build_object('cap', c.id, 'kind', 'stock',
      'id', s.product_id, 'rev', null)) from (select warehouse_id, product_id from rt_new union select warehouse_id, product_id from rt_old) s
      join public.captains c on c.warehouse_id = s.warehouse_id and c.active));
  else
    perform naturecare_private.captain_signal_batch((select jsonb_agg(jsonb_build_object('cap', c.id, 'kind', 'stock',
      'id', s.product_id, 'rev', null)) from rt_old s join public.captains c on c.warehouse_id = s.warehouse_id and c.active));
  end if;
  return null;
end $$;
revoke all on function naturecare_private.captain_rt_stock() from public, anon, authenticated;
create trigger captain_rt_stock_ins after insert on public.stock referencing new table as rt_new
  for each statement execute function naturecare_private.captain_rt_stock();
create trigger captain_rt_stock_upd after update on public.stock referencing old table as rt_old new table as rt_new
  for each statement execute function naturecare_private.captain_rt_stock();
create trigger captain_rt_stock_del after delete on public.stock referencing old table as rt_old
  for each statement execute function naturecare_private.captain_rt_stock();

-- Express contracts (offer, accept, customer reply and approval, review, late): id = order, revision = contract revision.
create function naturecare_private.captain_rt_express() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if naturecare_private.captain_signals_off() then return null; end if;
  perform naturecare_private.captain_signal_batch((select jsonb_agg(jsonb_build_object('cap', o.captain_id, 'kind', 'express',
    'id', x.id, 'rev', x.revision)) from rt_new x join public.orders o on o.id = x.id where o.captain_id is not null));
  return null;
end $$;
revoke all on function naturecare_private.captain_rt_express() from public, anon, authenticated;
create trigger captain_rt_express_ins after insert on naturecare_private.express_contract referencing new table as rt_new
  for each statement execute function naturecare_private.captain_rt_express();
create trigger captain_rt_express_upd after update on naturecare_private.express_contract referencing new table as rt_new
  for each statement execute function naturecare_private.captain_rt_express();

-- The account behind a captain changed (stopped, moved to another login or warehouse): the app re-checks its access.
create function naturecare_private.captain_rt_access() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if naturecare_private.captain_signals_off() then return null; end if;
  perform naturecare_private.captain_signal_batch((select jsonb_agg(jsonb_build_object('cap', n.id, 'kind', 'access',
    'id', n.id, 'rev', null)) from rt_new n join rt_old o on o.id = n.id
    where o.active is distinct from n.active or o.auth_user_id is distinct from n.auth_user_id
       or o.warehouse_id is distinct from n.warehouse_id));
  return null;
end $$;
revoke all on function naturecare_private.captain_rt_access() from public, anon, authenticated;
create trigger captain_rt_access_upd after update on public.captains referencing old table as rt_old new table as rt_new
  for each statement execute function naturecare_private.captain_rt_access();

-- Receive-only access: a signed-in captain may join only captain:<his own active captain id>. public.my_captain_id() is
-- null for an inactive captain, a stopped subscription or an unavailable owner runtime. Every other topic stays denied
-- (no other permissive policy exists on realtime.messages), and clients may never send on a captain topic, even if a
-- permissive insert policy is added later for chat. The database sender is the table owner's role and is unaffected.
do $$
begin
  if to_regclass('realtime.messages') is null or to_regprocedure('realtime.topic()') is null then
    raise notice 'captain realtime: realtime.messages absent, policies skipped';
    return;
  end if;
  execute 'drop policy if exists captain_live_receive on realtime.messages';
  execute $p$create policy captain_live_receive on realtime.messages for select to authenticated
    using (realtime.messages.extension = 'broadcast'
      and (select realtime.topic()) = 'captain:' || (select public.my_captain_id())::text)$p$;
  execute 'drop policy if exists captain_live_no_client_send on realtime.messages';
  execute $p$create policy captain_live_no_client_send on realtime.messages as restrictive for insert to anon, authenticated
    with check ((select realtime.topic()) not like 'captain:%')$p$;
end $$;

-- Catch-up reads (server additions; old apps never call them).
create index if not exists orders_captain_tracking on public.orders (captain_id, tracking_updated_at desc);

-- A ~300-byte fingerprint of every lane the captain apps show. The app compares it with the last one it applied and
-- reads only the lanes that differ. express.reply_s is the shortest acceptance window of the areas of his Express
-- shift: the app derives its fallback period from it so an offer reaches him within the window even without Realtime.
create function public.captain_live_digest() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); wh uuid; shift naturecare_private.express_shift;
begin
  -- Anyone but an active captain learns nothing, not even the server time (tests/customer-foundation.test.cjs).
  if me is null then return jsonb_build_object('allowed', false); end if;
  select c.warehouse_id into wh from public.captains c where c.id = me;
  select * into shift from naturecare_private.express_shift s where s.captain = me and s.until_at > clock_timestamp();
  return jsonb_build_object('v', 1, 'allowed', true, 'at', clock_timestamp(),
    'orders', (select jsonb_build_object('open', count(*) filter (where o.status not in ('delivered', 'returned', 'cancelled')),
        'rev', coalesce(sum(o.tracking_revision) filter (where o.status not in ('delivered', 'returned', 'cancelled')), 0),
        'last', max(o.tracking_updated_at))
      from public.orders o where o.captain_id = me),
    'payments', (select jsonb_build_object('n', count(*), 'last', max(p.created_at))
      from public.captain_payments p where p.captain_id = me),
    'prices', (select jsonb_build_object('n', count(*), 'last', max(greatest(r.created_at, r.decided_at)))
      from public.price_requests r where r.captain_id = me),
    'notices', (select jsonb_build_object('n', count(*), 'last', max(n.created_at))
      from public.notifications n where n.audience = 'captain' and n.captain_id = me),
    'stock', (select jsonb_build_object('n', count(*), 'h', left(md5(coalesce(string_agg(s.product_id::text || ':' || s.qty,
        ',' order by s.product_id), '')), 12)) from public.stock s where wh is not null and s.warehouse_id = wh),
    'express', (select jsonb_build_object('shift_until', shift.until_at,
        'reply_s', (select min(p.reply) * 60 from naturecare_private.express_policy p
          where p.enabled and shift.areas is not null and p.area = any(shift.areas)),
        'jobs', count(x.id), 'rev', coalesce(sum(x.revision), 0), 'offered_until', max(x.offered_until),
        'h', left(md5(coalesce(string_agg(x.id::text || x.phase || x.revision || coalesce(x.approval, '') || coalesce(x.readiness, '')
          || coalesce(x.eta::text, '') || coalesce(x.at_door::text, '') || coalesce(x.last_opened::text, '')
          || coalesce(x.decision_at::text, ''), ',' order by x.id), '')), 12))
      from public.orders o join naturecare_private.express_contract x on x.id = o.id
      where o.captain_id = me and o.status not in ('delivered', 'returned', 'cancelled')));
end $$;
revoke all on function public.captain_live_digest() from public, anon;
grant execute on function public.captain_live_digest() to authenticated;

-- His orders written after p_since (ids and revisions only, oldest first), plus every open order with its revision, so
-- the app reads by id only what it lacks and drops an open order that left him. Row-level security applies (invoker).
create function public.captain_orders_since(p_since timestamptz, p_limit integer default 100) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with me as (select public.my_captain_id() id),
  lim as (select greatest(1, least(coalesce(p_limit, 100), 500)) n),
  changed as (
    select o.id, o.tracking_revision rev, o.tracking_updated_at at from public.orders o, me
    where o.captain_id = me.id and o.tracking_updated_at > coalesce(p_since, '-infinity'::timestamptz)
    order by o.tracking_updated_at, o.id limit (select n + 1 from lim))
  -- Anyone but an active captain gets the empty answer, without the server time.
  select case when (select id from me) is null then jsonb_build_object('rows', '[]'::jsonb, 'more', false, 'open', '[]'::jsonb)
  else jsonb_build_object('v', 1, 'at', clock_timestamp(),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'revision', c.rev, 'at', c.at) order by c.at, c.id)
      from (select * from changed order by at, id limit (select n from lim)) c), '[]'::jsonb),
    'more', (select count(*) from changed) > (select n from lim),
    'open', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'revision', o.tracking_revision) order by o.id)
      from public.orders o, me where o.captain_id = me.id and o.status not in ('delivered', 'returned', 'cancelled')), '[]'::jsonb)) end
$$;
revoke all on function public.captain_orders_since(timestamptz, integer) from public, anon;
grant execute on function public.captain_orders_since(timestamptz, integer) to authenticated;

notify pgrst, 'reload schema';
commit;
