-- A sachet on an order line, in the captain app (docs/offers-variants-plan.ar.md, phase 7; docs/packs.ar.md).
--
-- The captain app marks a sachet line «ظرف» with the size of its box, so the captain hands sachets, not boxes. It reads
-- its list from working_orders and an order's details through PostgREST
-- (orders?select=*,order_items(…,products(name,pack_of,pack_size))). The app role may read a product's id, name, active
-- and created_at only (20261124134748); the box link and its size say nothing more than the captain's own stock page
-- already shows. working_orders runs as its caller, so it reads them under the same grant.
begin;
set local lock_timeout = '5s';

grant select (pack_of, pack_size) on public.products to authenticated;

do $patch$
declare d text := pg_get_functiondef('public.working_orders(integer,uuid)'::regprocedure);
  p_from text := $x$'products',jsonb_build_object('name',p.name),$x$;
  p_to text := $x$'products',jsonb_build_object('name',p.name,'pack_of',p.pack_of,'pack_size',p.pack_size),$x$;
begin
  if position(p_from in d) = 0 then raise exception 'order line sachets: working_orders does not contain the expected text'; end if;
  if position(p_from in substr(d, position(p_from in d) + 1)) > 0 then raise exception 'order line sachets: working_orders contains the text twice'; end if;
  execute replace(d, p_from, p_to);
end $patch$;

notify pgrst, 'reload schema';
commit;
