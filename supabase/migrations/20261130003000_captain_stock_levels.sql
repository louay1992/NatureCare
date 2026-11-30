begin;
-- Captain 3.2.0 stock levels (design reference v1.7, section 6): on hand, reserved for orders in delivery, and
-- available for sale, with the product image, for the captain's own warehouse only. Read-only; the captain cannot
-- read stock_reservations directly. Apps that do not call it keep the plain stock read.
create function public.captain_stock() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare me uuid := public.my_captain_id(); wh uuid;
begin
 if me is null then raise exception 'غير مسموح'; end if;
 select warehouse_id into wh from public.captains where id=me;
 if wh is null then return jsonb_build_object('schema',1,'rows','[]'::jsonb); end if;
 return jsonb_build_object('schema',1,'rows',coalesce((select jsonb_agg(x order by x->>'name') from (
  select jsonb_build_object('product_id',s.product_id,'name',p.name,'on_hand',s.qty,
   'reserved',coalesce((select sum(r.qty) from public.stock_reservations r where r.warehouse_id=wh and r.product_id=s.product_id),0),
   'image',coalesce((select coalesce(v.thumb_url,v.url) from public.product_media v where v.product_id=p.id and v.kind='image'
     order by (v.role='card') desc,v.position,v.id limit 1),c.image_url)) x
  from public.stock s join public.products p on p.id=s.product_id left join public.product_categories c on c.id=p.category_id
  where s.warehouse_id=wh) v),'[]'::jsonb));
end $$;
revoke all on function public.captain_stock() from public, anon;
grant execute on function public.captain_stock() to authenticated;
commit;
