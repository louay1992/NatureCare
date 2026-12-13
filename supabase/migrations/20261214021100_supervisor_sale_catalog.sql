-- «طلب جديد» of «مشرفة NatureCare»: the catalogue of her own sale. The marketer catalogue (commerce_catalog) needs a
-- membership, so the sale screen of the supervisor app opened with no products, provinces or areas (device run
-- 49058287042). This lists what her quote accepts, by the same rules as quote_order_before_offers for her own sale:
-- active and published products of an active category with a profit cap, at the administration price (no team
-- margin), with her ceiling trunc(price * cap / 100, 2); and the active provinces and areas.
create or replace function public.supervisor_sale_catalog() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.supervisor_sale_team();
begin
  return jsonb_build_object('schema', 1, 'team_id', t.id, 'team', t.name,
    'products', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'category_id', p.category_id,
        'unit', p.sales_unit, 'max_order_qty', p.max_order_qty, 'price', p.price, 'profit_cap', p.marketer_profit_cap,
        'max_profit', trunc(p.price * p.marketer_profit_cap / 100, 2),
        'thumb', (select coalesce(v.thumb_url, v.url) from public.product_media v where v.product_id = p.id
          order by (v.role = 'card') desc, v.position, v.id limit 1)) order by p.name)
      from public.products p join public.product_categories c on c.id = p.category_id and c.active
      where p.active and p.app_published and p.archived_at is null and p.marketer_profit_cap is not null), '[]'::jsonb),
    'provinces', coalesce((select jsonb_agg(p order by p.name) from public.delivery_provinces p where p.active), '[]'::jsonb),
    'areas', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'province_id', a.province_id,
        'delivery_fee', a.delivery_fee) order by a.name)
      from public.delivery_areas a join public.delivery_provinces p on p.id = a.province_id and p.active where a.active), '[]'::jsonb));
end $$;
revoke all on function public.supervisor_sale_catalog() from public, anon;
grant execute on function public.supervisor_sale_catalog() to authenticated;
