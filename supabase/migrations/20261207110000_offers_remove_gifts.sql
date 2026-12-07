-- Removing the free pieces of an order (owner, 7 December 2026; docs/offers-free-pieces.ar.md and docs/offers-basket.ar.md).
--
-- The owner's decisions:
--  * the captain's «إزالة الهدية» removes every free piece of the order in one edit: the basket gift, the product that
--    comes free with another, and the free piece of a 1+1 or 2+1 offer;
--  * the paid lines stay at their price (the paid pieces of a bundle at the console price, without margin or shares),
--    and the free pieces' stock comes back;
--  * the administration may remove a gift alone when it edits the order;
--  * the lines counted toward a basket gift keep their points and goals (unchanged: offer_counts() counts them).
--
-- What brought a removed gift (the paid line of a bundle, the product that brings a gift, the lines counted toward a
-- basket threshold) keeps its terms and is marked "gift_removed": the integrity check no longer asks for its free line,
-- and the offers report leaves it out, since the order no longer used the offer.
begin;
set local lock_timeout = '5s';

create function naturecare_private.gifts_patch(p_function regprocedure, p_from text, p_to text) returns void
language plpgsql set search_path = '' as $$
declare d text := pg_get_functiondef(p_function);
begin
  if position(p_from in d) = 0 then raise exception 'remove gifts: % does not contain the expected text', p_function; end if;
  if position(p_from in substr(d, position(p_from in d) + 1)) > 0 then raise exception 'remove gifts: % contains the text twice', p_function; end if;
  execute replace(d, p_from, p_to);
end $$;

-- 1) The shared step -------------------------------------------------------------------------------------------------
-- The named free lines leave; the lines that brought them stay as they are, marked. Returns «name ×qty» per line.
create function naturecare_private.drop_free_lines(p_order uuid, p_lines uuid[]) returns text[]
language plpgsql security definer set search_path = '' as $$
declare f record; gone text[] := '{}';
begin
  for f in select i.id, i.qty, i.wallet_returned_qty, i.offer, p.name from public.order_items i join public.products p on p.id = i.product_id
    where i.order_id = p_order and i.id = any(coalesce(p_lines, '{}')) and i.offer ->> 'role' = 'free' order by p.name, i.qty desc, i.id loop
    if f.wallet_returned_qty > 0 then
      raise exception 'أُرجعت قطع من هدية العرض «%»، فلا تُزال بعد المرتجع', f.offer ->> 'title';
    end if;
    delete from public.order_items where id = f.id;
    update public.order_items t set offer = t.offer || '{"gift_removed": true}'::jsonb
      where t.order_id = p_order and t.offer ->> 'id' = f.offer ->> 'id' and coalesce(t.offer ->> 'role', '') <> 'free'
        and (f.offer ->> 'kind' = 'basket' or t.product_id = (f.offer ->> 'for_product')::uuid);
    gone := gone || (f.name || ' ×' || f.qty);
  end loop;
  return gone;
end $$;
revoke all on function naturecare_private.drop_free_lines(uuid, uuid[]) from public, anon, authenticated, service_role;

-- A bundle's paid line whose free piece was removed on purpose stands alone.
select naturecare_private.gifts_patch('naturecare_private.offer_lines_whole()'::regprocedure,
$x$p.offer ->> 'role' = 'paid' and p.qty > p.wallet_returned_qty$x$,
$x$p.offer ->> 'role' = 'paid' and p.offer ->> 'gift_removed' is null and p.qty > p.wallet_returned_qty$x$);

-- 2) The captain -----------------------------------------------------------------------------------------------------
-- captain_edit_order takes p_drop_gifts: the free pieces leave first, then the edit of the paid lines runs as before (so
-- the counted lines of a removed basket gift may drop below its threshold in the same edit). Older apps call it with
-- three arguments and keep working.
alter function public.captain_edit_order(uuid, jsonb, text) rename to captain_edit_order_before_gifts;
alter function public.captain_edit_order_before_gifts(uuid, jsonb, text) set schema naturecare_private;
revoke all on function naturecare_private.captain_edit_order_before_gifts(uuid, jsonb, text) from public, anon, authenticated, service_role;

create function public.captain_edit_order(p_order uuid, p_items jsonb, p_note text default null, p_drop_gifts boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); o public.orders; gone text[] := '{}'; r jsonb; captain text;
  n text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if coalesce(p_drop_gifts, false) then
    if me is null then raise exception 'غير مسموح'; end if;
    select * into o from public.orders where id = p_order for update;
    if o.id is null or o.captain_id is distinct from me then raise exception 'الطلب ليس معك'; end if;
    if o.status not in ('assigned', 'in_delivery', 'no_answer', 'closed', 'other') or o.order_source not in ('operations', 'marketer_app') then
      raise exception 'لا يمكن تعديل منتجات هذا الطلب في حالته الحالية';
    end if;
    if o.fulfillment = 'shipping' and o.stock_out then raise exception 'لا يمكن تعديل البنود بعد خروج الشحنة من المستودع'; end if;
    if length(coalesce(n, '')) > 500 then raise exception 'الملاحظة أطول من 500 حرف'; end if;
    perform pg_advisory_xact_lock(61371, 1); perform pg_advisory_xact_lock(61372, 1);
    gone := naturecare_private.drop_free_lines(p_order,
      array(select i.id from public.order_items i where i.order_id = p_order and i.offer ->> 'role' = 'free'));
    if cardinality(gone) = 0 then raise exception 'لا توجد في الطلب قطع مجانية لإزالتها'; end if;
  end if;
  r := naturecare_private.captain_edit_order_before_gifts(p_order, p_items, p_note);
  if cardinality(gone) > 0 then
    select name into captain from public.captains where id = me;
    insert into public.order_events(order_id, status, note) values(p_order, o.status,
      'أزال الكابتن ' || captain || ' القطع المجانية: ' || array_to_string(gone, '، ') || coalesce(' — ' || n, ''));
    if o.order_source = 'marketer_app' and not coalesce((r ->> 'changed')::boolean, false) and jsonb_typeof(r -> 'request') is distinct from 'string' then
      perform naturecare_private.push_marketer_order(p_order, 'أزال الكابتن هدايا الطلب');
    end if;
    r := r || jsonb_build_object('changed', true, 'gifts_removed', to_jsonb(gone));
  end if;
  return r;
end $$;
revoke all on function public.captain_edit_order(uuid, jsonb, text, boolean) from public, anon;
grant execute on function public.captain_edit_order(uuid, jsonb, text, boolean) to authenticated;

-- 3) The administration's edit -----------------------------------------------------------------------------------------
-- A free line named by its item_id stays (and follows the paid quantity); a free line left out leaves alone, and what
-- brought it is marked. A paid product is matched to its paid line, never to its free one, so a 1+1 line and its free
-- piece may both be listed.
select naturecare_private.gifts_patch('public.edit_order(uuid,jsonb,jsonb)'::regprocedure,
$x$or (select count(distinct value->>'product_id') from jsonb_array_elements(p_items))<>jsonb_array_length(p_items) then$x$,
$x$or (select count(distinct x.value->>'product_id') filter (where f.id is null)+count(f.id) from jsonb_array_elements(p_items) x
  left join public.order_items f on f.order_id=p_order and f.id::text=x.value->>'item_id' and f.offer->>'role'='free')<>jsonb_array_length(p_items) then$x$);
select naturecare_private.gifts_patch('public.edit_order(uuid,jsonb,jsonb)'::regprocedure,
$x$  select * into previous from public.order_items where order_id=p_order and product_id=(it->>'product_id')::uuid;$x$,
$x$  select * into previous from public.order_items where order_id=p_order and product_id=(it->>'product_id')::uuid
   and case when exists(select 1 from public.order_items f where f.order_id=p_order and f.id::text=it->>'item_id' and f.offer->>'role'='free')
    then id::text=it->>'item_id' else coalesce(offer->>'role','')<>'free' end order by id limit 1;$x$);
select naturecare_private.gifts_patch('naturecare_private.edit_order(uuid,jsonb,jsonb)'::regprocedure,
$x$order by (unit_price is not distinct from it.unit_price) desc, id limit 1;$x$,
$x$order by (coalesce(offer->>'role','')='free'), (unit_price is not distinct from it.unit_price) desc, id limit 1;$x$);
select naturecare_private.gifts_patch('naturecare_private.edit_order(uuid,jsonb,jsonb)'::regprocedure,
$x$  delete from order_items where order_id=p_order and not (id=any(kept));$x$,
$x$  perform naturecare_private.drop_free_lines(p_order,
    array(select i.id from order_items i where i.order_id=p_order and not (i.id=any(kept)) and i.offer->>'role'='free'));
  delete from order_items where order_id=p_order and not (id=any(kept));
  perform naturecare_private.sync_free_lines(p_order);$x$);

-- 4) The offers report counts the orders that used an offer: a line whose gift was removed did not.
select naturecare_private.gifts_patch('public.admin_offer_report(jsonb)'::regprocedure,
$x$where i.offer ? 'id' and i.qty > i.wallet_returned_qty$x$,
$x$where i.offer ? 'id' and i.offer ->> 'gift_removed' is null and i.qty > i.wallet_returned_qty$x$);

drop function naturecare_private.gifts_patch(regprocedure, text, text);

notify pgrst, 'reload schema';
commit;
