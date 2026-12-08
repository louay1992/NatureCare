-- The basket gift never combines with another offer (owner, 8 December 2026: «عرض الهدية المجانية لفاتورة بقيمة محددة لا
-- يدمج مع اي عرض لا قديم موجود ولا من هذه العروض ايضا وتوضيح ذلك بالنظام»; asked how, the owner chose «الهدية تلغي
-- غيرها»). This replaces the rule of 20261207060000 that kept the other offers and left their lines out of the threshold.
--
-- What this does:
--   1) before she picks a gift, the threshold counts every line at its regular price (the console price in customer
--      orders, her regular purchase price in the balance purchase), since picking the gift sells every line at that price,
--      and the quote names the offers the gift would cancel (basket.cancels);
--   2) once she picks a gift that the order reaches, every other offer leaves the order in every channel: no discount, no
--      free pieces, no other order discount or free delivery; every line sells at its regular price and counts;
--   3) a pick the order no longer reaches is dropped (basket.dropped) and the order keeps its offers.
begin;
set local lock_timeout = '5s';

create function naturecare_private.gift_patch(p_function regprocedure, p_from text, p_to text) returns void
language plpgsql set search_path = '' as $$
declare d text := pg_get_functiondef(p_function);
begin
  if position(p_from in d) = 0 then raise exception 'gift rule: % does not contain the expected text', p_function; end if;
  if position(p_from in substr(d, position(p_from in d) + 1)) > 0 then raise exception 'gift rule: % contains the text twice', p_function; end if;
  execute replace(d, p_from, p_to);
end $$;

-- 1) What the gift would cancel, and the threshold before a pick -------------------------------------------------------
-- The offers on the lines of a quote (or of an order), each once, in the order of their first line; the basket tier is not
-- one of them.
create function naturecare_private.offer_cancels(p_items jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title) order by x.n), '[]'::jsonb)
  from (select distinct on (e -> 'offer' ->> 'id') e -> 'offer' ->> 'id' id, e -> 'offer' ->> 'title' title, n
    from jsonb_array_elements(case when jsonb_typeof(p_items) = 'array' then p_items else '[]'::jsonb end) with ordinality t(e, n)
    where jsonb_typeof(e -> 'offer') = 'object' and e -> 'offer' ->> 'id' is not null and e -> 'offer' ->> 'kind' is distinct from 'basket'
    order by e -> 'offer' ->> 'id', n) x
$$;

select naturecare_private.gift_patch('naturecare_private.basket_apply(jsonb,boolean,uuid)'::regprocedure,
$x$  prog := prog || jsonb_build_object('chosen', pick -> 'gift_product_id', 'dropped', p_choice is not null and pick is null);$x$,
$x$  prog := prog || jsonb_build_object('chosen', pick -> 'gift_product_id', 'dropped', p_choice is not null and pick is null,
    'cancels', case when pick is null then naturecare_private.offer_cancels(q -> 'items') else '[]'::jsonb end);$x$);

-- Before a pick every line counts at its regular price; the free pieces of another offer never count.
select naturecare_private.gift_patch('naturecare_private.basket_apply(jsonb,boolean,uuid)'::regprocedure,
$x$    select coalesce(sum((e ->> 'unit_price')::numeric * (e ->> 'qty')::numeric), 0) into total
    from jsonb_array_elements(q -> 'items') e where jsonb_typeof(e -> 'offer') is distinct from 'object';$x$,
$x$    select coalesce(sum(coalesce((e -> 'offer' ->> 'regular_unit_price')::numeric, (e ->> 'unit_price')::numeric) * (e ->> 'qty')::numeric), 0) into total
    from jsonb_array_elements(q -> 'items') e where e -> 'offer' ->> 'role' is distinct from 'free';$x$);
select naturecare_private.gift_patch('naturecare_private.basket_apply(jsonb,boolean,uuid)'::regprocedure,
$x$    from jsonb_array_elements(q -> 'items') e join public.products p on p.id = (e ->> 'product_id')::uuid
    where jsonb_typeof(e -> 'offer') is distinct from 'object';$x$,
$x$    from jsonb_array_elements(q -> 'items') e join public.products p on p.id = (e ->> 'product_id')::uuid
    where e -> 'offer' ->> 'role' is distinct from 'free';$x$);

-- 2) A pick cancels every other offer ---------------------------------------------------------------------------------
-- The items of a quote with every product line out of its offers, as the «إزالة العرض» button sends them.
create function naturecare_private.gift_strip(p_items jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_items) = 'array' then coalesce((select jsonb_agg(case when jsonb_typeof(e) = 'object'
      and (e -> 'basket_gift') is null then e || '{"offer":false}'::jsonb else e end order by n)
    from jsonb_array_elements(p_items) with ordinality x(e, n)), '[]'::jsonb) else p_items end
$$;

-- A quote with a pick is priced without any other offer; if the order does not reach the gift picked, it is priced as
-- it was, with its offers, and says the pick was dropped.
create function naturecare_private.gift_settle(p_with jsonb, p_without jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select case when p_with -> 'basket' ->> 'chosen' is not null then p_with
    when jsonb_typeof(p_without -> 'basket') = 'object' then jsonb_set(p_without, '{basket,dropped}', 'true'::jsonb)
    else p_without end
$$;

alter function naturecare_private.quote_order_before_officer_fee(uuid, uuid, uuid, jsonb) rename to quote_order_before_gift_rule;
create function naturecare_private.quote_order_before_officer_fee(p_member uuid, p_province uuid, p_area uuid, p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if naturecare_private.basket_choice(p_items) is null then
    return naturecare_private.quote_order_before_gift_rule(p_member, p_province, p_area, p_items);
  end if;
  return naturecare_private.gift_settle(
    naturecare_private.quote_order_before_gift_rule(p_member, p_province, p_area, naturecare_private.gift_strip(p_items)),
    naturecare_private.quote_order_before_gift_rule(p_member, p_province, p_area, naturecare_private.basket_strip(p_items)));
end $$;

alter function naturecare_private.quote_direct_order_before_officer_fee(uuid, uuid, jsonb) rename to quote_direct_order_before_gift_rule;
create function naturecare_private.quote_direct_order_before_officer_fee(p_province uuid, p_area uuid, p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if naturecare_private.basket_choice(p_items) is null then
    return naturecare_private.quote_direct_order_before_gift_rule(p_province, p_area, p_items);
  end if;
  return naturecare_private.gift_settle(
    naturecare_private.quote_direct_order_before_gift_rule(p_province, p_area, naturecare_private.gift_strip(p_items)),
    naturecare_private.quote_direct_order_before_gift_rule(p_province, p_area, naturecare_private.basket_strip(p_items)));
end $$;

alter function naturecare_private.personal_quote_before_officer_fee(uuid, uuid, jsonb) rename to personal_quote_before_gift_rule;
create function naturecare_private.personal_quote_before_officer_fee(p_team uuid, p_area uuid, p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if naturecare_private.basket_choice(p_items) is null then
    return naturecare_private.personal_quote_before_gift_rule(p_team, p_area, p_items);
  end if;
  return naturecare_private.gift_settle(
    naturecare_private.personal_quote_before_gift_rule(p_team, p_area, naturecare_private.gift_strip(p_items)),
    naturecare_private.personal_quote_before_gift_rule(p_team, p_area, naturecare_private.basket_strip(p_items)));
end $$;
revoke all on function naturecare_private.quote_order_before_officer_fee(uuid, uuid, uuid, jsonb),
  naturecare_private.quote_direct_order_before_officer_fee(uuid, uuid, jsonb),
  naturecare_private.personal_quote_before_officer_fee(uuid, uuid, jsonb),
  naturecare_private.gift_strip(jsonb), naturecare_private.gift_settle(jsonb, jsonb), naturecare_private.offer_cancels(jsonb) from public, anon, authenticated;

-- The captain's private sale: a pick the sale reaches at regular prices takes every line out of its offers.
select naturecare_private.gift_patch('public.captain_sale_submit(uuid,jsonb,text)'::regprocedure,
$x$ fp public.products; bp jsonb; bt numeric; bc uuid; bg jsonb;$x$,
$x$ fp public.products; bp jsonb; bt numeric; bc uuid; bg jsonb; bd boolean := false;$x$);
select naturecare_private.gift_patch('public.captain_sale_submit(uuid,jsonb,text)'::regprocedure,
$x$ perform public.lock_stock(array[cap.warehouse_id],array(select (value->>'product_id')::uuid from jsonb_array_elements(p_items)));$x$,
$x$ if bc is not null and naturecare_private.basket_pick(naturecare_private.basket_progress((select coalesce(sum(p.price*(e->>'qty')::numeric),0)
   from jsonb_array_elements(p_items) e join public.products p on p.id=(e->>'product_id')::uuid)), bc) is null then bd := true; bc := null; end if;
 perform public.lock_stock(array[cap.warehouse_id],array(select (value->>'product_id')::uuid from jsonb_array_elements(p_items)));$x$);
select naturecare_private.gift_patch('public.captain_sale_submit(uuid,jsonb,text)'::regprocedure,
$x$  ofr := naturecare_private.offer_for(pr.id);
  fre := naturecare_private.free_offer_for(pr.id);$x$,
$x$  ofr := case when bc is null then naturecare_private.offer_for(pr.id) end;
  fre := case when bc is null then naturecare_private.free_offer_for(pr.id) end;$x$);
select naturecare_private.gift_patch('public.captain_sale_submit(uuid,jsonb,text)'::regprocedure,
$x$ select coalesce(sum(p.price*i.qty),0) into bt from public.order_items i join public.products p on p.id=i.product_id where i.order_id=oid and i.offer is null;$x$,
$x$ select coalesce(sum(p.price*i.qty),0) into bt from public.order_items i join public.products p on p.id=i.product_id where i.order_id=oid;$x$);
select naturecare_private.gift_patch('public.captain_sale_submit(uuid,jsonb,text)'::regprocedure,
$x$ if bp is not null then bp := bp || jsonb_build_object('chosen', bg->'gift_product_id', 'dropped', bc is not null and bg is null); end if;$x$,
$x$ if bp is not null then bp := bp || jsonb_build_object('chosen', bg->'gift_product_id', 'dropped', bd or (bc is not null and bg is null),
   'cancels', case when bg is null then naturecare_private.offer_cancels((select jsonb_agg(jsonb_build_object('offer', i.offer) order by i.id)
     from public.order_items i where i.order_id = oid)) else '[]'::jsonb end); end if;$x$);

drop function naturecare_private.gift_patch(regprocedure, text, text);
commit;
