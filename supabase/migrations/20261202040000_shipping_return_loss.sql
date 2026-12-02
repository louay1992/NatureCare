-- Shipping orders, part 3: a return loss that falls on the captain is charged to his custody automatically.
-- The charge follows the order: recording the loss adds it to his balance (custody ledger and captain_balances), a restored
-- order (which clears the loss) reverses it. Losses that fall on the company post nothing.
begin;

alter table naturecare_private.custody_entries drop constraint custody_entries_kind_check;
alter table naturecare_private.custody_entries add constraint custody_entries_kind_check check (kind = any (array[
  'collection','collection_reversal','collection_adjust','admin_payment','pickup_payout','payment_reversal','wallet_delivery_fee',
  'peer_in','peer_out','peer_reverse_in','peer_reverse_out','return_loss']));

do $$
declare d text; n text; v text;
begin
  d := pg_get_functiondef('naturecare_private.custody_title(text)'::regprocedure);
  n := replace(d, 'else p_kind end', 'when ''return_loss'' then ''خسارة مرتجع شحن'' else p_kind end');
  if n = d then raise exception 'custody_title shape changed'; end if;
  execute n;

  d := pg_get_functiondef('naturecare_private.rebuild_custody()'::regprocedure);
  n := replace(d, 'select count(*) into n from naturecare_private.custody_entries;',
    'insert into naturecare_private.custody_entries(captain_id, at, kind, amount, currency, order_id, note, source)
  select o.captain_id, coalesce(o.status_at, o.created_at), ''return_loss'', o.return_loss_amount, naturecare_private.currency_label(), o.id,
    ''خسارة مرتجع الطلب #'' || o.order_no, ''backfill''
  from public.orders o where o.return_loss_bearer = ''captain'' and coalesce(o.return_loss_amount, 0) > 0 and o.captain_id is not null;
  select count(*) into n from naturecare_private.custody_entries;');
  if n = d then raise exception 'rebuild_custody shape changed'; end if;
  execute n;

  v := pg_get_viewdef('public.captain_balances'::regclass, true);
  n := replace(v, 'captain_peer_cash_net(id) AS balance',
    'captain_peer_cash_net(id) + COALESCE(( SELECT sum(o.return_loss_amount) FROM orders o WHERE o.captain_id = c.id AND o.return_loss_bearer = ''captain''::text), 0::numeric) AS balance');
  if n = v then raise exception 'captain_balances shape changed'; end if;
  execute 'create or replace view public.captain_balances with (security_invoker = true) as ' || n;

  d := pg_get_functiondef('public.admin_shipping_overview()'::regprocedure);
  n := replace(d, 'and o.return_loss_settled_at is null', '');
  if n = d then raise exception 'admin_shipping_overview shape changed'; end if;
  execute n;
end $$;

create function naturecare_private.trg_return_loss() returns trigger
language plpgsql security definer set search_path = '' as $$
declare posted numeric; want numeric; delta numeric;
begin
  if new.captain_id is null then return null; end if;
  select coalesce(sum(amount), 0) into posted from naturecare_private.custody_entries where order_id = new.id and kind = 'return_loss';
  want := case when new.return_loss_bearer = 'captain' then coalesce(new.return_loss_amount, 0) else 0 end;
  delta := want - posted;
  if delta <> 0 then
    insert into naturecare_private.custody_entries(captain_id, at, kind, amount, currency, order_id, note)
    values (new.captain_id, clock_timestamp(), 'return_loss', delta, naturecare_private.currency_label(), new.id,
      case when delta > 0 then 'خسارة مرتجع الطلب #' else 'عكس خسارة مرتجع الطلب #' end || new.order_no);
  end if;
  return null;
end $$;
revoke all on function naturecare_private.trg_return_loss() from public, anon, authenticated;
create trigger nc_return_loss after update of return_loss_bearer, return_loss_amount on public.orders
  for each row when (new.fulfillment_type = 'shipping') execute function naturecare_private.trg_return_loss();

drop function public.admin_settle_return_losses(uuid[]);
alter table public.orders drop column return_loss_settled_at;

notify pgrst, 'reload schema';
commit;
