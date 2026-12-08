-- The basket gift is for orders without offers (owner, 8 December 2026, replacing «الهدية تلغي غيرها» of 20261208100000):
-- «عروض هدية السلة لا يمكن جمعها مع أي عروض أخرى. هذا يعني أن عندما يكون في السلة عرض بخصم أو عرض 1+1 أو عرض 2+1، لا يمكن
-- إضافة هدية السلة ولا تظهر للمسوق لإضافتها. عرض هدية السلة للطلبات التي بدون عروض»، then «عرض هدية السلة يضاف فقط لسلة
-- منتجات لا تحتوي منتجات بعروض».
--
-- What this does, in every channel (the marketer's order, the administration's orders, the balance purchase and the
-- captain's private sale):
--   1) an order with a product that has a live offer in its channel (a discount, the 24-hour offer, a clearance, 1+1,
--      2+1, a gift product, half price, free delivery), whether or not the offer applies to its line (below its
--      condition or its group, or sold without it: «إزالة العرض»), or with a bundle's whole set, offers no basket gift: its
--      quote sends no gifts, no tier reached or ahead, and names the offers that keep the gift away (basket.blocked);
--   2) a pick on such an order is dropped (basket.dropped) and the order keeps its offers; nothing is cancelled any more;
--   3) an order of products without offers is offered the gifts as before; the basket tiers' own order discount and free
--      delivery are the same family of offer as the gift and keep their rule (a picked gift takes only its own tier).
begin;
set local lock_timeout = '5s';

create function naturecare_private.gift_rule_patch(p_function regprocedure, p_from text, p_to text) returns void
language plpgsql set search_path = '' as $$
declare d text := pg_get_functiondef(p_function);
begin
  if position(p_from in d) = 0 then raise exception 'gift rule: % does not contain the expected text', p_function; end if;
  if position(p_from in substr(d, position(p_from in d) + 1)) > 0 then raise exception 'gift rule: % contains the text twice', p_function; end if;
  execute replace(d, p_from, p_to);
end $$;

-- 1) What keeps the gift away ------------------------------------------------------------------------------------------
-- The offers of an order, each once in the order of its first line: an offer on a line (a bundle's set among them), then
-- every live offer its product has in the channel, applied or not (a discount whatever its quantity, a free-piece offer,
-- half price, free delivery). A free piece and the basket's own lines are not products of the order.
create function naturecare_private.gift_blockers(q jsonb, p_personal boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title) order by x.n, x.k), '[]'::jsonb)
  from (select distinct on (v.o ->> 'id') v.o ->> 'id' id, v.o ->> 'title' title, t.n, v.k
    from jsonb_array_elements(case when jsonb_typeof(q -> 'items') = 'array' then q -> 'items' else '[]'::jsonb end) with ordinality t(e, n)
      cross join lateral (select case when t.e ->> 'product_id' ~* '^[0-9a-f-]{36}$' then (t.e ->> 'product_id')::uuid end pid,
        case when p_personal then 'personal' else 'customer' end ch) p
      cross join lateral (values
        (1, case when jsonb_typeof(t.e -> 'offer') = 'object' and t.e -> 'offer' ->> 'kind' is distinct from 'basket' then t.e -> 'offer' end),
        (2, naturecare_private.offer_for(p.pid, p.ch, 1000000)),
        (3, naturecare_private.free_offer_for(p.pid, p.ch)),
        (4, naturecare_private.multibuy_for(p.pid, p.ch)),
        (5, naturecare_private.delivery_offer_for(p.pid, p.ch))) v(k, o)
    where v.o ->> 'id' is not null and coalesce(t.e -> 'offer' ->> 'role', '') <> 'free'
    order by v.o ->> 'id', t.n, v.k) x
$$;

select naturecare_private.gift_rule_patch('naturecare_private.basket_apply(jsonb,boolean,uuid)'::regprocedure,
$x$declare total numeric;$x$,
$x$declare blocked jsonb; total numeric;$x$);
select naturecare_private.gift_rule_patch('naturecare_private.basket_apply(jsonb,boolean,uuid)'::regprocedure,
$x$  pick := naturecare_private.basket_pick(prog, p_choice);
  prog := prog || jsonb_build_object('chosen', pick -> 'gift_product_id', 'dropped', p_choice is not null and pick is null,
    'cancels', case when pick is null then naturecare_private.offer_cancels(q -> 'items') else '[]'::jsonb end);$x$,
$x$  blocked := naturecare_private.gift_blockers(q, p_personal);
  if jsonb_array_length(blocked) > 0 then
    return q || jsonb_build_object('basket', prog || jsonb_build_object('reached', null, 'next', null, 'gifts', '[]'::jsonb,
      'chosen', null, 'dropped', p_choice is not null, 'blocked', blocked));
  end if;
  pick := naturecare_private.basket_pick(prog, p_choice);
  prog := prog || jsonb_build_object('chosen', pick -> 'gift_product_id', 'dropped', p_choice is not null and pick is null,
    'blocked', '[]'::jsonb);$x$);

-- 2) A pick no longer cancels anything --------------------------------------------------------------------------------
-- The quotes price the items as they are: basket_apply drops a pick on an order with offers.
create or replace function naturecare_private.quote_order_before_officer_fee(p_member uuid, p_province uuid, p_area uuid, p_items jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.quote_order_before_gift_rule(p_member, p_province, p_area, p_items)
$$;
create or replace function naturecare_private.quote_direct_order_before_officer_fee(p_province uuid, p_area uuid, p_items jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.quote_direct_order_before_gift_rule(p_province, p_area, p_items)
$$;
create or replace function naturecare_private.personal_quote_before_officer_fee(p_team uuid, p_area uuid, p_items jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.personal_quote_before_gift_rule(p_team, p_area, p_items)
$$;
drop function naturecare_private.gift_strip(jsonb);
drop function naturecare_private.gift_settle(jsonb, jsonb);
revoke all on function naturecare_private.quote_order_before_officer_fee(uuid, uuid, uuid, jsonb),
  naturecare_private.quote_direct_order_before_officer_fee(uuid, uuid, jsonb),
  naturecare_private.personal_quote_before_officer_fee(uuid, uuid, jsonb),
  naturecare_private.gift_blockers(jsonb, boolean) from public, anon, authenticated;

-- 3) The captain's private sale: every line keeps its offer; a pick on a sale with an offer is dropped -----------------
select naturecare_private.gift_rule_patch('public.captain_sale_submit(uuid,jsonb,text)'::regprocedure,
$x$bd boolean := false;$x$,
$x$bd boolean := false; bb jsonb;$x$);
select naturecare_private.gift_rule_patch('public.captain_sale_submit(uuid,jsonb,text)'::regprocedure,
$x$  ofr := case when bc is null then naturecare_private.offer_for(pr.id) end;
  fre := case when bc is null then naturecare_private.free_offer_for(pr.id) end;$x$,
$x$  ofr := naturecare_private.offer_for(pr.id);
  fre := naturecare_private.free_offer_for(pr.id);$x$);
select naturecare_private.gift_rule_patch('public.captain_sale_submit(uuid,jsonb,text)'::regprocedure,
$x$ select coalesce(sum(p.price*i.qty),0) into bt from public.order_items i join public.products p on p.id=i.product_id where i.order_id=oid;$x$,
$x$ select coalesce(sum(p.price*i.qty),0) into bt from public.order_items i join public.products p on p.id=i.product_id where i.order_id=oid;
 bb := naturecare_private.gift_blockers(jsonb_build_object('items', (select jsonb_agg(jsonb_build_object('product_id', i.product_id, 'offer', i.offer) order by i.id)
   from public.order_items i where i.order_id = oid)), false);
 if bc is not null and jsonb_array_length(bb) > 0 then bd := true; bc := null; end if;$x$);
select naturecare_private.gift_rule_patch('public.captain_sale_submit(uuid,jsonb,text)'::regprocedure,
$x$ if bp is not null then bp := bp || jsonb_build_object('chosen', bg->'gift_product_id', 'dropped', bd or (bc is not null and bg is null),
   'cancels', case when bg is null then naturecare_private.offer_cancels((select jsonb_agg(jsonb_build_object('offer', i.offer) order by i.id)
     from public.order_items i where i.order_id = oid)) else '[]'::jsonb end); end if;$x$,
$x$ if bp is not null then bp := bp || jsonb_build_object('chosen', bg->'gift_product_id', 'dropped', bd or (bc is not null and bg is null), 'blocked', bb)
   || case when jsonb_array_length(bb) > 0 then jsonb_build_object('reached', null, 'next', null, 'gifts', '[]'::jsonb) else '{}'::jsonb end; end if;$x$);

drop function naturecare_private.gift_rule_patch(regprocedure, text, text);
commit;
