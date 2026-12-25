-- Rollback of 20261225220000_console_live_stock.sql (docs/console-realtime.ar.md). Run only on the owner's decision,
-- through the normal md5-guarded path; tested on PGlite by tests/chat/live-console-stock-rollback.test.cjs.
--
-- After it the invoices, transfers, stock and home topics send nothing and cannot be joined: a page opened from then on
-- reads those screens every 30 seconds (the home every minute), and one that had joined reads every five minutes until
-- its session renews or it is reopened. The first part (orders, deferred orders, decisions, captain requests, Express)
-- and the other families go on exactly as they were. The same for the whole console, without a rollback:
--   update naturecare_private.live_switches set console = false where id;
-- It must run before docs/verification/console-realtime-rollback.sql, which drops functions these triggers call; that
-- script fails with nothing changed until this one has run.
begin;

-- The tables in the order the migration takes them, with fifteen waits that are together shorter than deadlock_timeout:
-- when a sale is in the way this script gives up with nothing changed, never the sale, and can simply be run again.
set local lock_timeout = '60ms';
lock table naturecare_private.supervisor_applications, naturecare_private.team_requests,
  naturecare_private.supervisor_escalations, naturecare_private.captain_rounds, naturecare_private.withdrawals,
  naturecare_private.order_edit_requests, naturecare_private.peer_transfers, naturecare_private.inventory_invoices,
  public.availability_inquiries, public.marketer_memberships, public.supply_requests, public.stock_transfers,
  public.stock_reservations, public.stock, public.order_stock_holds in access exclusive mode;

drop trigger if exists console_rt_invoices_ins on naturecare_private.inventory_invoices;
drop trigger if exists console_rt_invoices_upd on naturecare_private.inventory_invoices;
drop trigger if exists console_rt_transfers_ins on public.stock_transfers;
drop trigger if exists console_rt_transfers_upd on public.stock_transfers;
drop trigger if exists console_rt_stock_ins on public.stock;
drop trigger if exists console_rt_stock_upd on public.stock;
drop trigger if exists console_rt_stock_del on public.stock;
drop trigger if exists console_rt_reservations_ins on public.stock_reservations;
drop trigger if exists console_rt_reservations_upd on public.stock_reservations;
drop trigger if exists console_rt_reservations_del on public.stock_reservations;
drop trigger if exists console_rt_supply_ins on public.supply_requests;
drop trigger if exists console_rt_supply_upd on public.supply_requests;
drop trigger if exists console_rt_holds_ins on public.order_stock_holds;
drop trigger if exists console_rt_holds_upd on public.order_stock_holds;
drop trigger if exists console_rt_peer on naturecare_private.peer_transfers;
drop trigger if exists console_rt_rounds on naturecare_private.captain_rounds;
drop trigger if exists console_rt_inquiries on public.availability_inquiries;
drop trigger if exists console_rt_withdrawals on naturecare_private.withdrawals;
drop trigger if exists console_rt_memberships on public.marketer_memberships;
drop trigger if exists console_rt_applications on naturecare_private.supervisor_applications;
drop trigger if exists console_rt_team_requests on naturecare_private.team_requests;
drop trigger if exists console_rt_escalations on naturecare_private.supervisor_escalations;
drop trigger if exists console_rt_order_edits_ins on naturecare_private.order_edit_requests;
drop trigger if exists console_rt_order_edits_upd on naturecare_private.order_edit_requests;

drop function if exists naturecare_private.console_rt_stock();
drop function if exists naturecare_private.console_rt_any();
drop function if exists naturecare_private.console_rt_home();

-- 20261224040000's own texts, verbatim; grants are kept by create or replace.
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

create or replace function naturecare_private.console_rt_signal(p_section text, p_kind text, p_ids uuid[]) returns void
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
    else false end, false);
end $$;

-- The migration ledger: the version leaves it in the same transaction, so the migration can be applied again later.
do $$
begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    delete from supabase_migrations.schema_migrations where version = '20261225220000';
  end if;
end $$;

commit;
