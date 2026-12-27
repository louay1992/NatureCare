-- Rollback of 20261224040000_console_live_signals.sql (docs/console-realtime.ar.md). Run only on the owner's decision,
-- through the normal md5-guarded path; tested on PGlite by tests/chat/live-console-rollback.test.cjs.
--
-- After it nothing is sent and no console topic can be joined: a page opened from then on reads every 30 seconds, and one
-- that had joined reads every five minutes until its session renews or it is reopened. The other families (captain,
-- seller, team) are exactly as they were. The same, without a rollback, by switching the family off:
--   update naturecare_private.live_switches set console = false where id;
-- It must run before docs/verification/team-chat-realtime-rollback.sql, which removes the signal core these triggers use;
-- that script fails with nothing changed while naturecare_private.console_rt_on() still depends on the core.
begin;

-- The tables first and the switches after them, as an order write takes them, with a wait shorter than deadlock_timeout:
-- when a sale is in the way this script gives up with nothing changed, never the sale, and can simply be run again.
set local lock_timeout = '800ms';
lock table public.orders, public.order_items, public.price_requests, naturecare_private.order_followups,
  naturecare_private.order_decisions, naturecare_private.captain_payment_requests, naturecare_private.express_contract,
  naturecare_private.express_events in access exclusive mode;

drop trigger if exists console_rt_orders_ins on public.orders;
drop trigger if exists console_rt_orders_upd on public.orders;
drop trigger if exists console_rt_orders_del on public.orders;
drop trigger if exists console_rt_order_items_ins on public.order_items;
drop trigger if exists console_rt_order_items_upd on public.order_items;
drop trigger if exists console_rt_order_items_del on public.order_items;
drop trigger if exists console_rt_price_requests_ins on public.price_requests;
drop trigger if exists console_rt_price_requests_upd on public.price_requests;
drop trigger if exists console_rt_followups_ins on naturecare_private.order_followups;
drop trigger if exists console_rt_followups_upd on naturecare_private.order_followups;
-- 20261230031000: the order's appointment, heard by the orders section.
drop trigger if exists console_rt_followup_orders_ins on naturecare_private.order_followups;
drop trigger if exists console_rt_followup_orders_upd on naturecare_private.order_followups;
drop trigger if exists console_rt_decisions_ins on naturecare_private.order_decisions;
drop trigger if exists console_rt_decisions_upd on naturecare_private.order_decisions;
drop trigger if exists console_rt_requests_ins on naturecare_private.captain_payment_requests;
drop trigger if exists console_rt_requests_upd on naturecare_private.captain_payment_requests;
drop trigger if exists console_rt_express_contract_ins on naturecare_private.express_contract;
drop trigger if exists console_rt_express_contract_upd on naturecare_private.express_contract;
drop trigger if exists console_rt_express_events_ins on naturecare_private.express_events;

drop function if exists naturecare_private.console_rt_signal(text, text, uuid[]);
drop function if exists naturecare_private.console_rt_orders();
drop function if exists naturecare_private.console_rt_order_rows();
drop function if exists naturecare_private.console_rt_followup_orders();
drop function if exists naturecare_private.console_rt_rows();
drop function if exists naturecare_private.console_rt_express_events();
drop function if exists naturecare_private.console_rt_on();

-- The signal core's own texts (20261220100000 and 20261220100100), verbatim; grants are kept by create or replace.
create or replace function naturecare_private.live_on(p_family text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select case p_family when 'team' then s.team when 'chat' then s.chat when 'group' then s.groups
    when 'seller' then s.seller end from naturecare_private.live_switches s), true)
$$;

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
drop function if exists naturecare_private.console_topic_allowed(text);
alter table naturecare_private.live_switches drop column if exists console;

do $$
begin
  if to_regclass('realtime.messages') is null or to_regprocedure('realtime.topic()') is null then return; end if;
  execute 'drop policy if exists live_no_client_broadcast on realtime.messages';
  execute $p$create policy live_no_client_broadcast on realtime.messages as restrictive for insert to anon, authenticated
    with check (realtime.messages.extension <> 'broadcast'
      or not ((select realtime.topic()) ~* '^(captain|seller|team|chat|group):'))$p$;
  execute 'drop policy if exists live_receive_only_allowed on realtime.messages';
  execute $p$create policy live_receive_only_allowed on realtime.messages as restrictive for select to anon, authenticated
    using ((select realtime.topic()) !~* '^(captain|seller|team|chat|group):'
      or (select public.live_topic_allowed())
      or (select realtime.topic()) = 'captain:' || (select public.my_captain_id())::text)$p$;
end $$;

-- The migration ledger: the version leaves it in the same transaction, so the migration can be applied again later.
do $$
begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    delete from supabase_migrations.schema_migrations where version = '20261224040000';
  end if;
end $$;

commit;
