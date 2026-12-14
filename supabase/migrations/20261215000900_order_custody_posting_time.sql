CREATE OR REPLACE FUNCTION naturecare_private.trg_custody_order()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  old_c uuid; new_c uuid; old_v numeric := 0; new_v numeric := 0; cur text := naturecare_private.currency_label();
  ref text := '#' || new.order_no;
begin
  if tg_op = 'UPDATE' and old.status = 'delivered' then
    old_c := old.captain_id; old_v := naturecare_private.order_custody_value(old.owed_amount, old.items_total);
  end if;
  if new.status = 'delivered' then
    new_c := new.captain_id; new_v := naturecare_private.order_custody_value(new.owed_amount, new.items_total);
  end if;
  if old_c is not distinct from new_c and old_v = new_v then return null; end if;
  -- A payout serializes on the captain row FOR UPDATE. Take the same key-share
  -- lock required by the entry FK *before* assigning a timestamp or sequence.
  -- Concurrent collections stay compatible. Reassignments lock in stable order.
  perform 1 from public.captains where id in (old_c, new_c) order by id for key share;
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
  return null;
end $function$;
