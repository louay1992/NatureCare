-- A postponed order shows its new appointment in the console: «مؤجل إلى الغد، من 2 إلى 5».
--
-- Why: the postponement lives in naturecare_private.order_followups (the open row of kind «postpone»), and only the
-- deferred section read it. The order's list, its full page and its export said nothing: the order kept the status it
-- had, so the staff answering a customer opened a second section to find the day and the hours.
--
-- What:
-- 1. naturecare_private.order_row, the row that admin_order_directory, admin_order_details and admin_order_export share,
--    gains one field and keeps every other: postponed, null when the order is not postponed, otherwise
--    {id, deliver_from, deliver_to, remind_at, confirmed, reason, outcome, postpone_count, version}. The captain's
--    internal note stays in the deferred section. One index probe a row (order_followups_open).
-- 2. The orders section of the console hears a postponement that changed, with the order's id, as it hears its lines and
--    its price requests (20261224040000). A reminder sent to the captain changes nothing the order shows and is not sent.
--
-- The phones of the captain and the marketer are on the order already (captain_phone, marketer_phone): nothing to add.
--
-- To go back: run order_row again as 20261224023000 leaves it (the body below without its postponed line), and
--   drop trigger console_rt_followup_orders_ins on naturecare_private.order_followups;
--   drop trigger console_rt_followup_orders_upd on naturecare_private.order_followups;
--   drop function naturecare_private.console_rt_followup_orders();
-- No data is written, so nothing is lost either way.

-- When a captain's write is in the way it is this migration that gives up with nothing changed, never the write.
do $$
begin
  set local lock_timeout = '800ms';
  lock table naturecare_private.order_followups in share row exclusive mode;
end $$;

create or replace function naturecare_private.order_row(o public.orders) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin return (
  select naturecare_private.order_row_before_channel(o) || jsonb_build_object(
    'entry_channel', o.entry_channel,
    'postponed', (select jsonb_build_object('id', f.id, 'deliver_from', f.deliver_from, 'deliver_to', f.deliver_to,
        'remind_at', f.due_at, 'confirmed', f.confirmed, 'reason', f.reason, 'outcome', f.outcome,
        'postpone_count', f.postpone_count, 'version', f.version)
      from naturecare_private.order_followups f where f.order_id = o.id and f.kind = 'postpone' and f.status = 'open'),
    'customer_account', (select jsonb_build_object('id', a.id, 'name', a.name, 'phone', a.phone)
      from public.customer_accounts a where a.id = o.customer_account_id))
); end $$;
revoke all on function naturecare_private.order_row(public.orders) from public, anon, authenticated;

-- What a person or a rule changes in a follow-up raises its version; a reminder sent does not.
create function naturecare_private.console_rt_followup_orders() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not naturecare_private.console_rt_on() then return null; end if;
  -- Each transition table exists only for the operations that have it.
  if tg_op = 'INSERT' then
    perform naturecare_private.console_rt_signal('orders', 'order',
      array(select distinct n.order_id from rt_new n where n.kind = 'postpone' limit 4));
  else
    perform naturecare_private.console_rt_signal('orders', 'order',
      array(select distinct n.order_id from rt_new n join rt_old o on o.id = n.id
        where n.kind = 'postpone' and n.version is distinct from o.version limit 4));
  end if;
  return null;
end $$;
revoke all on function naturecare_private.console_rt_followup_orders() from public, anon, authenticated;
create trigger console_rt_followup_orders_ins after insert on naturecare_private.order_followups
  referencing new table as rt_new for each statement execute function naturecare_private.console_rt_followup_orders();
create trigger console_rt_followup_orders_upd after update on naturecare_private.order_followups
  referencing old table as rt_old new table as rt_new for each statement execute function naturecare_private.console_rt_followup_orders();

notify pgrst, 'reload schema';
