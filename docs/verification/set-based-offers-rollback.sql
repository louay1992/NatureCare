-- Rollback of 20261219140000_set_based_offers.sql (docs/offer-engine-performance.ar.md).
-- The previous bodies, taken with pg_get_functiondef from the migration chain just before that migration, then a drop
-- of the two functions it added. Run it in one transaction (begin; \i ...; commit;), on preview first, with the same md5
-- guard as a migration. CREATE OR REPLACE keeps every grant; nothing else changes. tests/catalogue-offer-rollback.test.cjs
-- applies it after the migration and checks that every function, grant and catalogue answer is back as it was.

CREATE OR REPLACE FUNCTION public.commerce_catalog_before_options()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare doc jsonb := public.commerce_catalog_before_offers(); team uuid; p jsonb; o jsonb; b numeric; mx numeric; out_items jsonb[] := array[]::jsonb[];
begin
  select team_id into team from public.marketer_memberships where id = naturecare_private.member_id();
  for p in select value from jsonb_array_elements(coalesce(doc -> 'products', '[]'::jsonb)) loop
    o := naturecare_private.offer_for((p ->> 'id')::uuid);
    if o is not null then
      b := case when team is null then (o ->> 'admin_price')::numeric else
        naturecare_private.supervisor_unit_price((o ->> 'admin_price')::numeric,
          naturecare_private.team_margin(team,(p ->> 'id')::uuid)) end;
      if b is null then continue; end if;
      mx := naturecare_private.marketer_ceiling(b,(p ->> 'profit_cap')::numeric,(p ->> 'id')::uuid);
      p := p || jsonb_build_object('price', b, 'regular_price', p -> 'price', 'max_profit', mx, 'marketer_points', 0,
        'point_campaigns', '[]'::jsonb, 'offer', naturecare_private.offer_public(o));
    end if;
    out_items := array_append(out_items,p);
  end loop;
  return doc || jsonb_build_object('products', to_jsonb(out_items));
end $function$

;

CREATE OR REPLACE FUNCTION public.commerce_catalog_before_basket()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare doc jsonb := public.commerce_catalog_before_free_pieces();
begin
  return doc || jsonb_build_object('products', coalesce((select jsonb_agg(
      naturecare_private.with_free_offer(p) || case when jsonb_typeof(p -> 'options') = 'array' then jsonb_build_object('options',
        (select coalesce(jsonb_agg(naturecare_private.with_free_offer(o) order by k), '[]'::jsonb) from jsonb_array_elements(p -> 'options') with ordinality y(o, k)))
      else '{}'::jsonb end order by e.ord)
    from jsonb_array_elements(coalesce(doc -> 'products', '[]'::jsonb)) with ordinality e(p, ord)), '[]'::jsonb));
end $function$

;

CREATE OR REPLACE FUNCTION naturecare_private.with_deal_offers(p_doc jsonb, p_channel text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case when jsonb_typeof(p_doc -> 'products') is distinct from 'array' then p_doc
    else p_doc || jsonb_build_object('products', coalesce((select jsonb_agg(
        naturecare_private.with_deal_offer(e.p, p_channel) || case when jsonb_typeof(e.p -> 'options') = 'array' then jsonb_build_object('options',
          (select coalesce(jsonb_agg(naturecare_private.with_deal_offer(o, p_channel) order by k), '[]'::jsonb)
           from jsonb_array_elements(e.p -> 'options') with ordinality y(o, k)))
        else '{}'::jsonb end order by e.ord)
      from jsonb_array_elements(p_doc -> 'products') with ordinality e(p, ord)), '[]'::jsonb)) end
$function$

;

CREATE OR REPLACE FUNCTION naturecare_private.with_free_offers(p_doc jsonb, p_channel text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case when jsonb_typeof(p_doc -> 'products') is distinct from 'array' then p_doc
    else p_doc || jsonb_build_object('products', coalesce((select jsonb_agg(case when x.f is null then e.p else e.p || jsonb_build_object('free_offer', x.f) end
        order by e.ord)
      from jsonb_array_elements(p_doc -> 'products') with ordinality e(p, ord)
        cross join lateral (select naturecare_private.with_free_offer(e.p, p_channel) -> 'free_offer' f) x), '[]'::jsonb)) end
$function$

;

CREATE OR REPLACE FUNCTION public.commerce_catalog_before_rankings()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare doc jsonb:=public.commerce_catalog_before_club(); member uuid:=naturecare_private.member_id(); team uuid;
begin
  if member is null then
    team:=(naturecare_private.supervisor_sale_team()).id;
  else
    select m.team_id into team from public.marketer_memberships m where m.id=member;
  end if;
  return doc||jsonb_build_object('products',coalesce((select jsonb_agg(p||jsonb_build_object(
    'point_campaigns',naturecare_private.club_campaigns_for_team((p->>'id')::uuid,team)))
    from jsonb_array_elements(doc->'products') p),'[]'));
end $function$

;

CREATE OR REPLACE FUNCTION public.admin_catalogue_before_rankings()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  return jsonb_build_object(
    'products', coalesce((with uses as (
      select url,count(distinct product_id) as n from public.product_media group by url
    ), photos as (
      select m.product_id,jsonb_agg(to_jsonb(m) || jsonb_build_object('shared',coalesce(u.n-1,0))
        order by m.position,m.id) media
      from public.product_media m left join uses u on u.url=m.url group by m.product_id
    ) select jsonb_agg(x order by x->>'name', x->>'id') from (
      select to_jsonb(p) || jsonb_build_object(
        'category', (select name from public.product_categories where id = p.category_id),
        'issues', to_jsonb(naturecare_private.product_issues(p)), 'status', naturecare_private.product_status(p),
        'media', coalesce(v.media,'[]'::jsonb),
        'collections', coalesce((select jsonb_agg(i.collection_id) from public.product_collection_items i where i.product_id = p.id), '[]'::jsonb),
        'complements', coalesce((select jsonb_agg(r.related_id order by r.position) from public.product_relations r where r.product_id = p.id and r.kind = 'complement'), '[]'::jsonb),
        'alternatives', coalesce((select jsonb_agg(r.related_id order by r.position) from public.product_relations r where r.product_id = p.id and r.kind = 'alternative'), '[]'::jsonb),
        'stock', jsonb_build_object('on_hand', (select coalesce(sum(s.qty), 0) from public.stock s where s.product_id = p.id),
          'reserved', (select coalesce(sum(r.qty), 0) from public.stock_reservations r where r.product_id = p.id))) x
      from public.products p left join photos v on v.product_id=p.id offset 0) y), '[]'::jsonb),
    'collections', coalesce((select jsonb_agg(to_jsonb(c) || jsonb_build_object('status', naturecare_private.collection_status(c),
        'product_ids', coalesce((select jsonb_agg(i.product_id order by i.position, i.product_id) from public.product_collection_items i where i.collection_id = c.id), '[]'::jsonb))
      order by c.position, c.name) from public.product_collections c), '[]'::jsonb),
    'tags', coalesce((select jsonb_agg(t order by t) from (select distinct unnest(tags) t from public.products) x), '[]'::jsonb));
end $function$

;

CREATE OR REPLACE FUNCTION public.admin_catalogue()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare doc jsonb := public.admin_catalogue_before_offers();
begin
  return doc || jsonb_build_object('price_guidance',naturecare_private.price_guidance(),'marketer_tiers',naturecare_private.marketer_tier_settings(),'products', coalesce((select jsonb_agg(p || jsonb_build_object('offer', naturecare_private.offer_for((p ->> 'id')::uuid))
    order by e.ord) from jsonb_array_elements(doc -> 'products') with ordinality e(p, ord)), '[]'::jsonb));
end $function$

;

CREATE OR REPLACE FUNCTION public.captain_catalog_before_packs(p_order uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare doc jsonb := public.captain_catalog_before_offers(p_order); team uuid; p jsonb; o jsonb; b numeric; mx numeric; out jsonb := '[]';
begin
  select m.team_id into team from public.orders x join public.marketer_memberships m on m.id = x.membership_id
  where x.id = p_order and x.order_source = 'marketer_app';
  for p in select value from jsonb_array_elements(coalesce(doc -> 'products', '[]'::jsonb)) loop
    o := naturecare_private.offer_for((p ->> 'id')::uuid);
    if o is not null then
      p := p || jsonb_build_object('admin_price', (o ->> 'admin_price')::numeric, 'regular_admin_price', p -> 'admin_price',
        'offer', naturecare_private.offer_public(o));
      if jsonb_typeof(p -> 'marketer') = 'object' and team is not null then
        b := naturecare_private.supervisor_unit_price((o ->> 'admin_price')::numeric,
          naturecare_private.team_margin(team,(p ->> 'id')::uuid));
        if b is null then continue; end if;
        mx := naturecare_private.marketer_ceiling(b,(p ->> 'profit_cap')::numeric,(p ->> 'id')::uuid);
        p := jsonb_set(p, '{marketer}', (p -> 'marketer') || jsonb_build_object('price', b, 'regular_price', p -> 'marketer' -> 'price',
          'max_profit', mx, 'saved_profit', case when (p -> 'marketer' ->> 'saved_profit')::numeric <= mx then p -> 'marketer' -> 'saved_profit' end));
      end if;
    end if;
    out := out || jsonb_build_array(p);
  end loop;
  return doc || jsonb_build_object('products', out);
end $function$

;

CREATE OR REPLACE FUNCTION public.personal_order_context_before_basket(p_team uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare doc jsonb := public.personal_order_context_before_offers(p_team); p jsonb; o jsonb; price numeric; out jsonb := '[]';
begin
  for p in select value from jsonb_array_elements(coalesce(doc -> 'products', '[]'::jsonb)) loop
    o := naturecare_private.offer_for((p ->> 'id')::uuid, 'personal', null);
    if o is not null then
      price := case when doc ->> 'role' = 'marketer'
        then naturecare_private.supervisor_unit_price((o ->> 'admin_price')::numeric,
          naturecare_private.team_margin((doc ->> 'team_id')::uuid,(p ->> 'id')::uuid))
        else (o ->> 'admin_price')::numeric end;
      if price is null then continue; end if;
      p := p || jsonb_build_object('price', price, 'regular_price', p -> 'price', 'offer', naturecare_private.offer_public(o));
    end if;
    out := out || jsonb_build_array(p);
  end loop;
  return doc || jsonb_build_object('products', out);
end $function$

;

drop function naturecare_private.attach_deal_offers(jsonb, jsonb, jsonb, uuid);
drop function naturecare_private.offer_map(text, uuid[], text[]);
