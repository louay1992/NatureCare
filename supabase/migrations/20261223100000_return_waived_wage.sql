-- The captain's wage on a full return of an order whose delivery he did not collect (owner's decisions, 23 December 2026).
--
-- The company bears the waived delivery and the captain's wage stays the whole delivery fee (20261207150000, rules 6
-- and 7): at delivery he owes the products less the discount and the waived part. When such an order comes back whole,
-- the customer gets back every piece, the captain hands back what he owed for them, and the company owes him the waived
-- part of his wage. Until now his custody for the order went back to 0 (trg_custody_order only valued delivered orders),
-- so he lost it. Both return paths had the gap: the receipts (order_return_submit, which already set owed_amount to
-- -delivery_discount) and the console's older return_order (which leaves owed_amount as it was).
--
-- What this does:
--   1) naturecare_private.order_return_wage(order): the part of the delivery the captain did not collect
--      (delivery_discount), which the company owes him on a returned order; 0 for every other order. The owner decided
--      on 23 December 2026 that the company bears all of it on a full return: what an offer waived, what a reward voucher
--      waived, and the express extra a seller pays from her profit (express_contract payer 'profit'; her net from the
--      order is already 0 then, her profit, the extra taken from it, being reversed whole). Only a captain's delivery
--      (not a shipping company's) and not a purchase from the seller's balance.
--   2) trg_custody_order posts it once, when the order goes from delivered to returned: the usual reversal of what he
--      owed, then one 'collection_adjust' of minus the waived part with its own note. A later update of a returned order
--      posts nothing, and a unique index refuses a second one. The entry stays with the captain who delivered.
--   3) The readers that do not read the ledger agree with it: the captain_balances view (its balance counts the waived
--      part owed to him), the custody audit's expected side, and rebuild_custody (a restore keeps the entry).
--   4) What the wage is read from stays as it was posted (zzz_return_wage_frozen): a returned order that owes its
--      captain the wage keeps its captain and its waived delivery, so the ledger and the readers never part.
--   admin_order_reconciliation needs no change: the entry is a collection_adjust on the order, so the captain owes
--   -delivery_discount and the order reads balanced because the money is right.
-- Unchanged: an ordinary delivery, a shipping order, a partial return (it already keeps the wage), the shares, the
-- points and the customer's refund. No existing row is changed or backfilled.
--
-- To undo: drop the trigger zzz_return_wage_frozen and its function, drop the index custody_return_wage_once, restore
-- trg_custody_order from 20261215000900, the captain_balances
-- view without `- public.captain_return_wages(id)`, custody_audit_snapshot and rebuild_custody without the returned
-- union, then drop public.captain_return_wages(uuid) and naturecare_private.order_return_wage(public.orders). Entries
-- already posted would then disagree with the readers: before dropping the readers' part, post for each entry whose
-- note starts «أجر التوصيل المتنازل عنه» one collection_adjust of the opposite amount (with a note saying it reverses it),
-- or keep the readers' part. No begin/commit: the chain test (catalogue-sync-compat) runs every
-- migration after 20261222100000 in one transaction, and the apply wraps each in one.

-- 1) The waived part owed to the captain ----------------------------------------------------------------------------
create function naturecare_private.order_return_wage(o public.orders) returns numeric
language sql stable security definer set search_path = '' as $$
  select case when o.status = 'returned' and o.captain_id is not null and o.delivered_at is not null
      and o.fulfillment_type is distinct from 'shipping' and o.order_source is distinct from 'personal_wallet'
      and coalesce(o.delivery_discount, 0) > 0
    then coalesce(o.delivery_discount, 0)
    else 0 end
$$;
revoke all on function naturecare_private.order_return_wage(public.orders) from public, anon, authenticated;

-- No order returned before this migration may carry a waived delivery: the readers below compute it from the orders,
-- while the ledger only gets it from now on, so such an order would read a difference in the audit and the balance.
-- There were none on 23 December 2026 at 09:33 UTC on the preview or production. If one appears before the migration is
-- applied, stop here and let the owner decide a correcting entry; nothing is backfilled silently.
do $check$
begin
  if exists (select 1 from public.orders o where o.status = 'returned' and naturecare_private.order_return_wage(o) > 0) then
    raise exception 'Returned orders already carry a waived delivery; the owner decides a correcting entry before this migration';
  end if;
end $check$;

-- What the wage is read from stays as it was posted. The readers below recompute it from the order, while the ledger
-- posted it once to the captain who delivered: moving a returned order that owes its captain the wage to another
-- captain, dropping its captain, or changing its waived delivery (or what makes it count) would part them. Coming back
-- whole with another captain in the same update would post it to one captain and read it on another.
create function naturecare_private.trg_return_wage_frozen() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if naturecare_private.order_return_wage(old) > 0
    and row(new.status, new.captain_id, new.delivery_discount, new.fulfillment_type, new.order_source, new.delivered_at)
      is distinct from row(old.status, old.captain_id, old.delivery_discount, old.fulfillment_type, old.order_source, old.delivered_at) then
    raise exception 'أجر التوصيل المتنازل عنه لهذا الطلب المُرجَع سُجّل لكابتنه؛ لا يتغيّر كابتن الطلب ولا توصيله بعد الإرجاع';
  end if;
  if old.status = 'delivered' and new.status = 'returned' and new.captain_id is distinct from old.captain_id
    and naturecare_private.order_return_wage(new) > 0 then
    raise exception 'أجر التوصيل المتنازل عنه يُسجَّل للكابتن الذي سلّم الطلب؛ أرجِع الطلب دون تغيير كابتنه';
  end if;
  return new;
end $$;
revoke all on function naturecare_private.trg_return_wage_frozen() from public, anon, authenticated;
-- Named to run after every other BEFORE trigger on orders (they run in name order), so it sees the row as it is written.
create trigger zzz_return_wage_frozen before update on public.orders
  for each row when (old.status in ('delivered', 'returned')) execute function naturecare_private.trg_return_wage_frozen();

-- 2) Posted once, when the order comes back ------------------------------------------------------------------------
create unique index custody_return_wage_once on naturecare_private.custody_entries(order_id)
  where kind = 'collection_adjust' and note like 'أجر التوصيل المتنازل عنه%';

create or replace function naturecare_private.trg_custody_order()
 returns trigger language plpgsql security definer set search_path to '' as $function$
declare
  old_c uuid; new_c uuid; old_v numeric := 0; new_v numeric := 0; cur text := naturecare_private.currency_label();
  ref text := '#' || new.order_no; wage numeric := 0;
begin
  -- A returned order never moves again: what was posted when it came back stays (and stays with its captain).
  if tg_op = 'UPDATE' and old.status = 'returned' and new.status = 'returned' then return null; end if;
  if tg_op = 'UPDATE' and old.status = 'delivered' and new.status = 'returned' then
    wage := naturecare_private.order_return_wage(new);
  end if;
  if tg_op = 'UPDATE' and old.status = 'delivered' then
    old_c := old.captain_id; old_v := naturecare_private.order_custody_value(old.owed_amount, old.items_total);
  end if;
  if new.status = 'delivered' then
    new_c := new.captain_id; new_v := naturecare_private.order_custody_value(new.owed_amount, new.items_total);
  end if;
  if old_c is not distinct from new_c and old_v = new_v and wage = 0 then return null; end if;
  -- A payout serializes on the captain row FOR UPDATE. Take the same key-share
  -- lock required by the entry FK *before* assigning a timestamp or sequence.
  -- Concurrent collections stay compatible. Reassignments lock in stable order.
  perform 1 from public.captains where id in (old_c, new_c, case when wage > 0 then old.captain_id end) order by id for key share;
  if old_c is not null and old_c is distinct from new_c then
    if old_v <> 0 then
      insert into naturecare_private.custody_entries(captain_id, at, kind, amount, currency, order_id, note)
      values (old_c, clock_timestamp(), 'collection_reversal', -old_v, cur, new.id,
        case when new.status = 'returned' then 'إرجاع الطلب ' when new.status = 'cancelled' then 'إلغاء الطلب '
          else 'عكس تحصيل الطلب ' end || ref);
    end if;
    old_c := null; old_v := 0;
  end if;
  if new_c is not null and new_v - old_v <> 0 then
    insert into naturecare_private.custody_entries(captain_id, at, kind, amount, currency, order_id, note)
    values (new_c, clock_timestamp(), case when old_c is null then 'collection' else 'collection_adjust' end,
      new_v - old_v, cur, new.id, case when old_c is null then 'تحصيل الطلب ' else 'تصحيح تحصيل الطلب ' end || ref);
  end if;
  -- The waived part of his wage, which the company owes him: his custody for the order ends below 0 by it.
  if wage > 0 then
    insert into naturecare_private.custody_entries(captain_id, at, kind, amount, currency, order_id, note)
    values (old.captain_id, clock_timestamp(), 'collection_adjust', -wage, cur, new.id,
      'أجر التوصيل المتنازل عنه للطلب ' || ref || ' بعد إرجاعه كاملاً: تدين به الشركة للكابتن');
  end if;
  return null;
end $function$;

-- 3) The readers that do not read the ledger ----------------------------------------------------------------------
-- What the company owes the captain for the waived wage of his returned orders (as the ledger posts it).
create function public.captain_return_wages(p_captain uuid) returns numeric
language sql stable security definer set search_path = '' as $$
 select case when public.is_admin() or public.my_captain_id() = p_captain or current_setting('role', true) = 'service_role'
   or (session_user in ('postgres', 'supabase_admin') and current_setting('role', true) = 'none') then
   (select coalesce(sum(naturecare_private.order_return_wage(o)), 0) from public.orders o
      where o.captain_id = p_captain and o.status = 'returned') else 0 end
$$;
revoke all on function public.captain_return_wages(uuid) from public, anon;
grant execute on function public.captain_return_wages(uuid) to authenticated, service_role;

create function naturecare_private.rw_patch(fn regprocedure, needle text, replacement text) returns void
language plpgsql set search_path = '' as $$
declare src text := pg_get_functiondef(fn);
begin
 if strpos(src, needle) = 0 then raise exception 'Missing return wage anchor %: %', fn, needle; end if;
 execute replace(src, needle, replacement);
end $$;

do $patch$
declare src text := pg_get_viewdef('public.captain_balances'::regclass, true);
begin
 if strpos(src, ' AS balance') = 0 then raise exception 'Missing captain balance'; end if;
 execute 'create or replace view public.captain_balances with (security_invoker=true) as '||
   replace(src, ' AS balance', ' - public.captain_return_wages(id) AS balance');
 perform naturecare_private.rw_patch('naturecare_private.custody_audit_snapshot()'::regprocedure, $$),
expected as materialized($$, $$ union all
 select o.captain_id,'order',o.id::text,s.currency,-naturecare_private.order_return_wage(o),
  jsonb_build_object('order_no',o.order_no,'status',o.status,'scope',o.fulfillment_type)
 from public.orders o cross join settings s where o.status='returned' and naturecare_private.order_return_wage(o)>0
),
expected as materialized($$);
 perform naturecare_private.rw_patch('naturecare_private.rebuild_custody()'::regprocedure,
  'return (select count(*)::integer from naturecare_private.custody_entries);',
  $$insert into naturecare_private.custody_entries(captain_id,at,kind,amount,currency,order_id,note,source)
    select o.captain_id,o.status_at,'collection_adjust',-naturecare_private.order_return_wage(o),naturecare_private.currency_label(),o.id,
     'أجر التوصيل المتنازل عنه للطلب #'||o.order_no||' بعد إرجاعه كاملاً: تدين به الشركة للكابتن','backfill'
    from public.orders o where o.status='returned' and naturecare_private.order_return_wage(o)>0;
    return (select count(*)::integer from naturecare_private.custody_entries);$$);
end $patch$;

drop function naturecare_private.rw_patch(regprocedure, text, text);
