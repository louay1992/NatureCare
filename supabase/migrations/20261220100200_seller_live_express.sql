-- The seller's Express receipt on Realtime (PR C1; spec C1.3 with both review resolutions). Built on the shared signal
-- core (20261220100000). Rollback: docs/verification/team-chat-realtime-rollback.sql.
--
-- 1. Topic seller:<auth user id>, decided by public.live_topic_allowed() (the signal core): only the signed-in seller
--    herself (current_business_auth_id, and sales_actor so no administration, captain or owner account), with a current
--    subscription and the owner runtime available. Nobody broadcasts on it and it has no Presence.
-- 2. Signals, statement-level, through the outbox, signal-only {kind:'express', id:<order id>, revision}:
--    any update of express_contract (accept, offer, depart and complete do not bump its revision), any insert into
--    express_events, and an orders update that changes status, total or delivery_fee of an order that has a contract.
--    revision is the commit-time clock in milliseconds, so it only grows for one order. Silent when signals are off or
--    the seller family is switched off (live_switches.seller).
-- 3. express_my_order gains next_change_at (the earliest future instant among offered_until, start_by, due, expires,
--    the cool-down end and the risk boundary, so a risk or can_share flip that no write announces is still read on
--    time), safety_s (the captain's period while the order is offered, accepted or moving, clamp(floor((W-20 s)/2),
--    10 s, 20 s) with W the seconds to the phase deadline; else 900) and live (the per-family switch). With Realtime down
--    the app reads at least every safety_s, so the seller sees an offer and its answer inside the acceptance window
--    (owner decision 12). Everything it returned before is unchanged.
begin;

-- One enqueue per order and seller per statement; the outbox keeps the highest revision per order.
create function naturecare_private.seller_rt_express_contract() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if naturecare_private.live_signals_off() or not naturecare_private.live_on('seller') then return null; end if;
  perform naturecare_private.live_enqueue('seller:' || s.seller::text, 'express', s.id,
      (extract(epoch from clock_timestamp()) * 1000)::bigint)
    from (select distinct n.seller, n.id from rt_new n) s;
  return null;
end $$;
revoke all on function naturecare_private.seller_rt_express_contract() from public, anon, authenticated;
create trigger seller_rt_express_contract_upd after update on naturecare_private.express_contract
  referencing new table as rt_new for each statement execute function naturecare_private.seller_rt_express_contract();

-- Events without an order (settings, pause, resume) signal nobody.
create function naturecare_private.seller_rt_express_events() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if naturecare_private.live_signals_off() or not naturecare_private.live_on('seller') then return null; end if;
  perform naturecare_private.live_enqueue('seller:' || x.seller::text, 'express', x.id,
      (extract(epoch from clock_timestamp()) * 1000)::bigint)
    from (select distinct n.sale from rt_new n where n.sale is not null) e
    join naturecare_private.express_contract x on x.id = e.sale;
  return null;
end $$;
revoke all on function naturecare_private.seller_rt_express_events() from public, anon, authenticated;
create trigger seller_rt_express_events_ins after insert on naturecare_private.express_events
  referencing new table as rt_new for each statement execute function naturecare_private.seller_rt_express_events();

-- Every orders update passes here (a trigger with transition tables cannot name columns): the old and new rows are
-- joined by key, then to express_contract by its primary key only, so an ordinary order costs one index probe.
create function naturecare_private.seller_rt_orders() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if naturecare_private.live_signals_off() or not naturecare_private.live_on('seller') then return null; end if;
  perform naturecare_private.live_enqueue('seller:' || x.seller::text, 'express', x.id,
      (extract(epoch from clock_timestamp()) * 1000)::bigint)
    from rt_new n join rt_old o on o.id = n.id
    join naturecare_private.express_contract x on x.id = n.id
    where (n.status, n.total, n.delivery_fee) is distinct from (o.status, o.total, o.delivery_fee);
  return null;
end $$;
revoke all on function naturecare_private.seller_rt_orders() from public, anon, authenticated;
create trigger seller_rt_orders_upd after update on public.orders
  referencing old table as rt_old new table as rt_new for each statement execute function naturecare_private.seller_rt_orders();

-- Same signature, grants and fields as 20261216190000_express_delivery.sql, plus next_change_at, safety_s and live.
create or replace function public.express_my_order(p_order uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',o.id,'number',o.order_no,'response',naturecare_private.express_reply(x,o.status::text),'total',o.total,'fee',o.delivery_fee,'phase',x.phase,'due',x.due,'approval',x.approval,'dispute',x.dispute,'payer',x.payer,'extra',x.extra,'applied',x.applied,
    'cover',x.cover,'can_cover',o.payment_method='cash' and x.cover=0 and o.reward_voucher is null and x.departed is null
      and o.status in ('new','assigned') and x.phase in ('regular','offered','accepted') and x.approval='dispute' and jsonb_array_length(x.dispute->'issues')=0,
    'profit',case when x.phase in ('completed','returned') then
      (select coalesce(sum(e.amount),0) from naturecare_private.ledger_entries e where e.order_id=x.id and e.user_id=x.seller
       and e.role in ('marketer','supervisor_sale') and e.kind in ('order_profit','order_return'))
      else (select coalesce(sum(amount),0) from naturecare_private.order_share_participants(o.id) where user_id=x.seller and role in ('marketer','supervisor_sale')) end,
    'next_change_at',(select min(b) from unnest(array[x.offered_until,x.start_by,x.due,x.expires,
        x.contacted+make_interval(mins=>(x.policy->>'cooldown')::int),
        case when x.phase in ('offered','accepted','moving') then
          (case x.phase when 'offered' then x.offered_until when 'accepted' then x.start_by else x.due end)
          - make_interval(mins=>(x.policy->>'alert_minutes')::int) end]) b where b>now()),
    'safety_s',case when x.phase in ('offered','accepted','moving') then greatest(10,least(20,floor((extract(epoch from
        (case x.phase when 'offered' then x.offered_until when 'accepted' then x.start_by else x.due end)-now())-20)/2)))::int
      else 900 end,
    'live',naturecare_private.live_families())
 from naturecare_private.express_contract x join public.orders o on o.id=x.id
 where x.id=p_order and x.seller=public.current_business_auth_id()
$$;

commit;
