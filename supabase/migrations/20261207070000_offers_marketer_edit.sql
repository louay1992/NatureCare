-- The offers of phases 5 and 6 in the marketer's own edit, the captain's private sale and the personal balance order.
--
-- marketer_edit_order (20261202040000) is older than the free pieces and the basket gift: it matched the first line of a
-- product (a 1+1 has two: the free one first) and deleted every line the edit did not name (the app names the sold lines
-- only). A 1+1 order could no longer be edited at all, not even its customer, and a product's or a basket's gift left the
-- order silently. Now it follows the captain's edit: the line an edit names is the paid one, a free piece keeps its place
-- while what brought it stays and leaves with it, a 1+1 follows its paid quantity, and an edit never takes an offer below
-- its condition or a basket gift below its threshold.
--
-- captain_catalog and personal_order_context now carry a product's free offer (free_offer), as commerce_catalog does, so
-- the captain's private sale and the personal balance order show it before the sale. Their quotes already apply it.

begin;
set local lock_timeout = '5s';

create function naturecare_private.edit_patch(p_function regprocedure, p_from text, p_to text) returns void
language plpgsql set search_path = '' as $$
declare d text := pg_get_functiondef(p_function);
begin
  if position(p_from in d) = 0 then raise exception 'marketer edit: % does not contain the expected text', p_function; end if;
  if position(p_from in substr(d, position(p_from in d) + 1)) > 0 then raise exception 'marketer edit: % contains the text twice', p_function; end if;
  execute replace(d, p_from, p_to);
end $$;

-- 1) The marketer's edit ------------------------------------------------------------------------------------------------
-- The line an edit names is the product's paid line, never its free piece.
select naturecare_private.edit_patch('public.marketer_edit_order(uuid,uuid,text,jsonb,jsonb)'::regprocedure,
$x$where order_id = p_order and product_id = it.product_id order by id limit 1;$x$,
$x$where order_id = p_order and product_id = it.product_id and coalesce(offer ->> 'role', '') <> 'free' order by id limit 1;$x$);

-- A free piece stays while what brought it stays (its product's paid line, or a line counted toward its basket gift).
select naturecare_private.edit_patch('public.marketer_edit_order(uuid,uuid,text,jsonb,jsonb)'::regprocedure,
$x$where i.order_id = p_order and not (i.id = any(kept)) loop$x$,
$x$where i.order_id = p_order and not (i.id = any(kept)) and not (coalesce(i.offer ->> 'role', '') = 'free' and exists(
      select 1 from public.order_items t where t.order_id = p_order and t.id = any(kept) and case when i.offer ->> 'kind' = 'basket'
        then t.offer ->> 'id' = i.offer ->> 'id' and t.offer ->> 'role' = 'basket'
        else t.product_id = (i.offer ->> 'for_product')::uuid and coalesce(t.offer ->> 'role', '') <> 'free' end)) loop$x$);

-- The free pieces follow the paid quantity, then the order holds its stock again; neither offer goes below its terms.
select naturecare_private.edit_patch('public.marketer_edit_order(uuid,uuid,text,jsonb,jsonb)'::regprocedure,
$x$    perform naturecare_private.sync_order_reservation(p_order);$x$,
$x$    perform naturecare_private.sync_free_lines(p_order);
    perform naturecare_private.basket_check(p_order);
    perform naturecare_private.sync_order_reservation(p_order);$x$);

drop function naturecare_private.edit_patch(regprocedure, text, text);

-- 2) The captain's private sale and the personal balance order ----------------------------------------------------------
-- Each product that brings a free offer carries it (with the price of each paid piece of a bundle), as in commerce_catalog.
create function naturecare_private.with_free_offers(p_doc jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when jsonb_typeof(p_doc -> 'products') is distinct from 'array' then p_doc
    else p_doc || jsonb_build_object('products', coalesce((select jsonb_agg(case when x.f is null then e.p else e.p || jsonb_build_object('free_offer', x.f) end
        order by e.ord)
      from jsonb_array_elements(p_doc -> 'products') with ordinality e(p, ord)
        cross join lateral (select naturecare_private.with_free_offer(e.p) -> 'free_offer' f) x), '[]'::jsonb)) end
$$;

alter function public.captain_catalog(uuid) rename to captain_catalog_before_free_offers;
revoke all on function public.captain_catalog_before_free_offers(uuid) from public, anon, authenticated;
create function public.captain_catalog(p_order uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.with_free_offers(public.captain_catalog_before_free_offers(p_order))
$$;

alter function public.personal_order_context(uuid) rename to personal_order_context_before_free_offers;
revoke all on function public.personal_order_context_before_free_offers(uuid) from public, anon, authenticated;
create function public.personal_order_context(p_team uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.with_free_offers(public.personal_order_context_before_free_offers(p_team))
$$;

revoke all on function naturecare_private.with_free_offers(jsonb) from public, anon, authenticated;
revoke all on function public.captain_catalog(uuid), public.personal_order_context(uuid) from public, anon;
grant execute on function public.captain_catalog(uuid), public.personal_order_context(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
