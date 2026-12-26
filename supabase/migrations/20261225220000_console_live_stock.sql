-- The second part of the console on Realtime: captain invoices, transfers, stock and the home page's counters, in place of
-- the console's 15-second timers (docs/console-realtime.ar.md). It builds on 20261224040000 and changes nothing that the
-- apps read. Rollback: docs/verification/console-stock-rollback.sql, which runs before console-realtime-rollback.sql.
--
-- 1. Four topics join the console family: console:invoices, console:transfers and console:stock, each for the accounts
--    that may read that section, and console:home for the full administration alone.
-- 2. The signals stay {kind, id, revision}: an invoice, a transfer, a warehouse (never a product, a quantity or an order),
--    or no id at all for the supply panel and the home's counters. The page reads the part it shows by its own RPCs.
-- 3. Bounded per transaction as before: three ids for each kind of a section, then one signal without an id. The console
--    is still sent last, now under a cap of 30 (eight sections of three ids, and six counters), inside the 60 of one
--    transaction, so it never takes the place of a captain, seller or team signal.
-- 4. The switch is the same: live_switches.console. Off, nothing is sent and none of these topics can be joined.

-- Locks. The tables whose writes will send a signal, the rare ones first and the busy ones in the order a sale takes them.
-- The fifteen waits together are shorter than deadlock_timeout (1 s): when a sale is in the way it is this migration that
-- gives up with nothing changed, never the sale, and it can simply be run again.
do $$
begin
  set local lock_timeout = '60ms';
  lock table naturecare_private.supervisor_applications, naturecare_private.team_requests,
    naturecare_private.supervisor_escalations, naturecare_private.captain_rounds, naturecare_private.withdrawals,
    naturecare_private.order_edit_requests, naturecare_private.peer_transfers, naturecare_private.inventory_invoices,
    public.availability_inquiries, public.marketer_memberships, public.supply_requests, public.stock_transfers,
    public.stock_reservations, public.stock, public.order_stock_holds in share row exclusive mode;
end $$;

-- 20261224040000's body with the new sections among the known topics and the console's cap raised from 15 to 30.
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
                  || '|console:(orders|followups|decisions|captain-requests|express|invoices|transfers|stock|home))$')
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
      if n_console >= 30 then exit; end if;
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

-- 20261224040000's body with one mark for each kind of a section instead of one for the section: a section may now have
-- two kinds (stock and supply), and the whole of one must not silence the other. Grants are kept by create or replace.
create or replace function naturecare_private.console_rt_signal(p_section text, p_kind text, p_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  mark constant text := 'naturecare.live_console_' || pg_catalog.replace(p_section, '-', '_') || '_' || p_kind;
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

-- Who may join a section's topic: 20261224040000's rule with the new sections. Invoices, transfers and stock follow the
-- rule of their RPCs; the home counts the whole company, so it is the full administration's alone. Grants are kept by
-- create or replace.
create or replace function naturecare_private.console_topic_allowed(p_section text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if not naturecare_private.live_on('console') then return false; end if;
  return coalesce(case p_section
    when 'orders' then public.console_can_access('orders', false)
    when 'followups' then public.console_can_access('followups', false)
    when 'decisions' then public.console_can_access('decisions', false)
    when 'captain-requests' then naturecare_private.captain_requests_access(false)
    when 'express' then naturecare_private.console_full_admin()
    when 'invoices' then public.console_can_access('invoices', false)
    when 'transfers' then public.console_can_access('transfers', false)
    when 'stock' then public.console_can_access('stock', false)
    when 'home' then naturecare_private.console_full_admin()
    else false end, false);
end $$;

-- Invoices: the record is the changed row (20261224040000's console_rt_rows; tg_argv: section, kind).
create trigger console_rt_invoices_ins after insert on naturecare_private.inventory_invoices referencing new table as rt_new
  for each statement execute function naturecare_private.console_rt_rows('invoices', 'invoice');
create trigger console_rt_invoices_upd after update on naturecare_private.inventory_invoices referencing new table as rt_new
  for each statement execute function naturecare_private.console_rt_rows('invoices', 'invoice');

-- Transfers: every action ends with a write of the transfer's own row (status, revision, updated_at).
create trigger console_rt_transfers_ins after insert on public.stock_transfers referencing new table as rt_new
  for each statement execute function naturecare_private.console_rt_rows('transfers', 'transfer');
create trigger console_rt_transfers_upd after update on public.stock_transfers referencing new table as rt_new
  for each statement execute function naturecare_private.console_rt_rows('transfers', 'transfer');

-- Stock: the record is the warehouse, never the product or its quantity. A quantity is a row of public.stock; what is
-- held for an order, a transfer, a peer transfer, a reward or an exchange is a row of public.stock_reservations.
create function naturecare_private.console_rt_stock() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_warehouses uuid[];
begin
  -- Each transition table exists only for the operations that have it.
  if tg_op = 'INSERT' then
    v_warehouses := array(select distinct n.warehouse_id from rt_new n limit 4);
  elsif tg_op = 'UPDATE' then
    v_warehouses := array(select n.warehouse_id from rt_new n union select o.warehouse_id from rt_old o limit 4);
  else
    v_warehouses := array(select distinct o.warehouse_id from rt_old o limit 4);
  end if;
  -- An upsert fires for the insert and for the update, and one of the two has no row: it asks nothing more.
  if v_warehouses = '{}' or not naturecare_private.console_rt_on() then return null; end if;
  perform naturecare_private.console_rt_signal('stock', 'stock', v_warehouses);
  return null;
end $$;
revoke all on function naturecare_private.console_rt_stock() from public, anon, authenticated;
create trigger console_rt_stock_ins after insert on public.stock referencing new table as rt_new
  for each statement execute function naturecare_private.console_rt_stock();
create trigger console_rt_stock_upd after update on public.stock referencing old table as rt_old new table as rt_new
  for each statement execute function naturecare_private.console_rt_stock();
create trigger console_rt_stock_del after delete on public.stock referencing old table as rt_old
  for each statement execute function naturecare_private.console_rt_stock();
create trigger console_rt_reservations_ins after insert on public.stock_reservations referencing new table as rt_new
  for each statement execute function naturecare_private.console_rt_stock();
create trigger console_rt_reservations_upd after update on public.stock_reservations referencing old table as rt_old new table as rt_new
  for each statement execute function naturecare_private.console_rt_stock();
create trigger console_rt_reservations_del after delete on public.stock_reservations referencing old table as rt_old
  for each statement execute function naturecare_private.console_rt_stock();

-- What is read whole has a signal without an id, and a statement that touched no row sends nothing. tg_argv: section,
-- kind. First the supply panel (admin_stock_attention): the captains' supply requests and the orders that wait for stock.
-- Every stock movement looks at the holds and most change none.
create function naturecare_private.console_rt_any() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists(select from rt_new) or not naturecare_private.console_rt_on() then return null; end if;
  perform naturecare_private.console_rt_signal(tg_argv[0], tg_argv[1], array[null::uuid]);
  return null;
end $$;
revoke all on function naturecare_private.console_rt_any() from public, anon, authenticated;
create trigger console_rt_supply_ins after insert on public.supply_requests referencing new table as rt_new
  for each statement execute function naturecare_private.console_rt_any('stock', 'supply');
create trigger console_rt_supply_upd after update on public.supply_requests referencing new table as rt_new
  for each statement execute function naturecare_private.console_rt_any('stock', 'supply');
create trigger console_rt_holds_ins after insert on public.order_stock_holds referencing new table as rt_new
  for each statement execute function naturecare_private.console_rt_any('stock', 'supply');
create trigger console_rt_holds_upd after update on public.order_stock_holds referencing new table as rt_new
  for each statement execute function naturecare_private.console_rt_any('stock', 'supply');

-- The home page's counters that no section carries. They change rarely and each is read whole, so one signal without an
-- id is enough; the columns named are the ones that are counted, so no other write of these tables does anything here.
-- tg_argv: the kinds.
create function naturecare_private.console_rt_home() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not naturecare_private.console_rt_on() then return null; end if;
  for i in 0..tg_nargs - 1 loop
    perform naturecare_private.console_rt_signal('home', tg_argv[i], array[null::uuid]);
  end loop;
  return null;
end $$;
revoke all on function naturecare_private.console_rt_home() from public, anon, authenticated;
create trigger console_rt_peer after insert or update of status on naturecare_private.peer_transfers
  for each statement execute function naturecare_private.console_rt_home('peer');
create trigger console_rt_rounds after insert or update of status on naturecare_private.captain_rounds
  for each statement execute function naturecare_private.console_rt_home('rounds');
create trigger console_rt_inquiries after insert or update of status on public.availability_inquiries
  for each statement execute function naturecare_private.console_rt_home('inquiries');
create trigger console_rt_withdrawals after insert or update of status, amount on naturecare_private.withdrawals
  for each statement execute function naturecare_private.console_rt_home('attention');
-- A member who waits needs attention, and an approved one counts for a complete team among the leadership's numbers.
create trigger console_rt_memberships after insert or update of status on public.marketer_memberships
  for each statement execute function naturecare_private.console_rt_home('attention', 'leadership');
create trigger console_rt_applications after insert or update of status on naturecare_private.supervisor_applications
  for each statement execute function naturecare_private.console_rt_home('leadership');
create trigger console_rt_team_requests after insert or update of status on naturecare_private.team_requests
  for each statement execute function naturecare_private.console_rt_home('leadership');
create trigger console_rt_escalations after insert or update of closed_at on naturecare_private.supervisor_escalations
  for each statement execute function naturecare_private.console_rt_home('leadership');
-- Every cancelled or edited order closes its waiting additions and most have none, so these are looked at first.
create trigger console_rt_order_edits_ins after insert on naturecare_private.order_edit_requests referencing new table as rt_new
  for each statement execute function naturecare_private.console_rt_any('home', 'attention');
create trigger console_rt_order_edits_upd after update on naturecare_private.order_edit_requests referencing new table as rt_new
  for each statement execute function naturecare_private.console_rt_any('home', 'attention');
