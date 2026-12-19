-- Rollback of 20261219180000_captain_realtime_channels.sql (docs/captain-realtime-performance.ar.md).
-- Run only on the owner's decision, through the normal md5-guarded path; tested on PGlite by
-- tests/captain-realtime-rollback.test.cjs.
--
-- After it, new captain apps find no captain_live_digest (PGRST202), switch to their "legacy" state and work exactly as
-- before: the public postgres_changes channel and the 20 s full refresh. Old installed apps never used any of this.
-- Nothing in the supabase_realtime publication is touched (the migration added nothing to it).
begin;

drop trigger if exists captain_rt_orders_ins on public.orders;
drop trigger if exists captain_rt_orders_upd on public.orders;
drop trigger if exists captain_rt_orders_del on public.orders;
drop trigger if exists captain_rt_order_items_ins on public.order_items;
drop trigger if exists captain_rt_order_items_upd on public.order_items;
drop trigger if exists captain_rt_order_items_del on public.order_items;
drop trigger if exists captain_rt_payments_ins on public.captain_payments;
drop trigger if exists captain_rt_payments_upd on public.captain_payments;
drop trigger if exists captain_rt_payments_del on public.captain_payments;
drop trigger if exists captain_rt_prices_ins on public.price_requests;
drop trigger if exists captain_rt_prices_upd on public.price_requests;
drop trigger if exists captain_rt_notices_ins on public.notifications;
drop trigger if exists captain_rt_stock_ins on public.stock;
drop trigger if exists captain_rt_stock_upd on public.stock;
drop trigger if exists captain_rt_stock_del on public.stock;
drop trigger if exists captain_rt_express_ins on naturecare_private.express_contract;
drop trigger if exists captain_rt_express_upd on naturecare_private.express_contract;
drop trigger if exists captain_rt_access_upd on public.captains;

drop function if exists naturecare_private.captain_rt_orders();
drop function if exists naturecare_private.captain_rt_order_items();
drop function if exists naturecare_private.captain_rt_rows();
drop function if exists naturecare_private.captain_rt_notices();
drop function if exists naturecare_private.captain_rt_stock();
drop function if exists naturecare_private.captain_rt_express();
drop function if exists naturecare_private.captain_rt_access();
drop function if exists naturecare_private.captain_signal_batch(jsonb);
drop function if exists naturecare_private.captain_signal(uuid, text, uuid, bigint);
drop function if exists naturecare_private.captain_signals_off();
drop function if exists naturecare_private.captain_signals_can_send();

do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists captain_live_receive on realtime.messages';
    execute 'drop policy if exists captain_live_receive_only_own on realtime.messages';
    execute 'drop policy if exists captain_live_no_client_send on realtime.messages';
  end if;
end $$;

drop function if exists public.captain_live_digest();
drop function if exists public.captain_orders_since(timestamptz, integer);
drop index if exists public.orders_captain_tracking;

notify pgrst, 'reload schema';
commit;
