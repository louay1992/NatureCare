-- Captain 3.4 follow-up: the custody ledger and the other captain records never block removing a captain whose
-- orders and payments are already gone, and the ledger can be rebuilt from the business tables (used by the owner's
-- backup restore, which imports orders and payments with triggers off).
begin;

do $$ declare r record; begin
  for r in select c.conrelid::regclass tbl, c.conname from pg_constraint c join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where c.contype = 'f' and c.confrelid = 'public.captains'::regclass and n.nspname = 'naturecare_private'
      and t.relname in ('custody_entries','captain_statements','order_followups','order_decisions','captain_rounds') loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
    execute format('alter table %s add constraint %I foreign key (captain_id) references public.captains(id) on delete cascade', r.tbl, r.conname);
  end loop;
end $$;

-- Rebuilds the ledger from delivered orders and payments, exactly as the 3.4 migration first filled it. The sum per
-- captain then equals captain_balances again; earlier live history is replaced by the restored data's history.
create function naturecare_private.rebuild_custody() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  delete from naturecare_private.custody_entries;
  insert into naturecare_private.custody_entries(captain_id, at, kind, amount, currency, order_id, note, source)
  select o.captain_id, coalesce(o.delivered_at, o.status_at, o.created_at), 'collection',
    naturecare_private.order_custody_value(o.owed_amount, o.items_total), naturecare_private.currency_label(), o.id,
    'تحصيل الطلب #' || o.order_no, 'backfill'
  from public.orders o
  where o.status = 'delivered' and o.captain_id is not null
    and naturecare_private.order_custody_value(o.owed_amount, o.items_total) <> 0;
  insert into naturecare_private.custody_entries(captain_id, at, kind, amount, currency, payment_id, withdrawal_id, note, source)
  select p.captain_id, p.created_at, case when p.kind = 'withdrawal' then 'pickup_payout' else 'admin_payment' end,
    -p.amount, naturecare_private.currency_label(), p.id, p.withdrawal_id, p.note, 'backfill'
  from public.captain_payments p;
  select count(*) into n from naturecare_private.custody_entries;
  return n;
end $$;
revoke all on function naturecare_private.rebuild_custody() from public, anon, authenticated;

commit;
