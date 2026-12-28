-- One band on the whole customer-sale unit, at the actual price after team pricing.
-- Keep the previous signatures for installed clients, quotes and edits. The legacy
-- column remains for old data and wire compatibility only.
create function naturecare_private.customer_band_rate(price_in numeric) returns numeric
language plpgsql stable strict security definer set search_path = '' as $$
declare rate_pct numeric;
begin
 select (b.item->>'rate')::numeric into strict rate_pct
 from (select bands from naturecare_private.marketer_tier_versions order by revision desc limit 1) v
 cross join lateral jsonb_array_elements(v.bands) with ordinality b(item,pos)
 where b.item->>'until' is null or price_in <= (b.item->>'until')::numeric
 order by b.pos limit 1;
 if rate_pct is null or rate_pct not between 0 and 1000 then raise exception 'نسبة شريحة غير صالحة'; end if;
 return rate_pct;
end $$;
revoke all on function naturecare_private.customer_band_rate(numeric) from public,anon,authenticated;

create or replace function naturecare_private.marketer_limited_ceiling(price_in numeric, product_rate numeric, sku uuid)
returns numeric language plpgsql stable security definer set search_path = '' as $$
declare rate_pct numeric;
begin
 if price_in is null then return null; end if;
 if price_in <= 0 then return 0; end if;
 rate_pct:=naturecare_private.customer_band_rate(price_in);
 -- A zero rate removes the percentage limit in this band only. Respect numeric(12,2).
 return least(greatest(0,9999999999.99-price_in),case when rate_pct>0 then trunc(price_in*rate_pct/100,2) end);
end $$;

create or replace function naturecare_private.marketer_ceiling(price_in numeric, product_rate numeric, sku uuid)
returns numeric language sql stable security definer set search_path = '' as $$
 select naturecare_private.marketer_limited_ceiling(price_in,product_rate,sku)
$$;

-- Tier membership lists are historical. Every revision can change all cards,
-- including products created after this save, and all team prices.
create or replace function naturecare_private.catalogue_log_tier_products(p_revisions bigint[])
returns void language plpgsql security definer set search_path = '' as $$
begin
 insert into naturecare_private.catalogue_changes(kind,patch) values ('g',true);
end $$;

create or replace function naturecare_private.marketer_tier_settings() returns jsonb
language sql stable security definer set search_path = '' as $$
 select jsonb_build_object('revision',revision,'enabled',true,'scope','all','bands',bands,
   'product_ids',coalesce((select jsonb_agg(p.id order by p.id) from public.products p),'[]'::jsonb))
 from naturecare_private.marketer_tier_versions order by revision desc limit 1
$$;

CREATE OR REPLACE FUNCTION public.admin_save_marketer_tiers(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare band jsonb; edge numeric; pct numeric; prev numeric:=0; n integer:=0; rev bigint; cleaned jsonb:='[]';
begin
 if public.console_can_access('catalogue',true) is not true then
   raise exception 'تحتاج إلى صلاحية تعديل الكتالوج';
 end if;
 if p->>'scope' is distinct from 'all' or p->'enabled' is distinct from 'true'::jsonb
    or p ? 'product_ids' then raise exception 'حدّث لوحة التحكم لحفظ شرائح جميع المنتجات'; end if;
 if jsonb_typeof(p->'bands') is distinct from 'array' or jsonb_typeof(p->'revision') is distinct from 'number'
   then raise exception 'راجع بيانات الشرائح'; end if;
 if jsonb_array_length(p->'bands') not between 1 and 12 then raise exception 'عدد الشرائح من 1 إلى 12'; end if;
 for band in select value from jsonb_array_elements(p->'bands') loop
   n:=n+1;
   if jsonb_typeof(band->'rate') is distinct from 'number' then raise exception 'أدخل نسبة الشريحة %',n; end if;
   pct:=(band->>'rate')::numeric;
   if pct not between 0 and 1000 or pct<>trunc(pct,2) then raise exception 'نسبة غير صالحة في الشريحة %',n; end if;
   if n=jsonb_array_length(p->'bands') then
     if jsonb_typeof(band->'until') is distinct from 'null' then raise exception 'آخر شريحة مفتوحة'; end if;
     edge:=null;
   else
     if jsonb_typeof(band->'until') is distinct from 'number' then raise exception 'أدخل نهاية الشريحة %',n; end if;
     edge:=(band->>'until')::numeric;
     if edge<=prev or edge>9999999999.99 or edge<>trunc(edge,2) then raise exception 'راجع حدود الشرائح تصاعدياً عند الشريحة %',n; end if;
     prev:=edge;
   end if;
   cleaned:=cleaned||jsonb_build_array(jsonb_build_object('until',edge,'rate',pct));
 end loop;
 perform pg_catalog.pg_advisory_xact_lock(61473,2001);
 select revision into strict rev from naturecare_private.marketer_tier_versions order by revision desc limit 1;
 if (p->>'revision')::numeric is distinct from rev then
  raise exception 'عُدّل الإعداد في جلسة أخرى. حدّث الكتالوج قبل إعادة الحفظ';
 end if;
 insert into naturecare_private.marketer_tier_versions(revision,enabled,bands,changed_by)
 values(rev+1,true,cleaned,public.current_business_auth_id());
 return naturecare_private.marketer_tier_settings();
end $function$;

CREATE OR REPLACE FUNCTION naturecare_private.price_guidance()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select settings || jsonb_build_object('revision',revision,'open','[]'::jsonb)
 from naturecare_private.seller_guidance order by revision desc limit 1
$function$;

CREATE OR REPLACE FUNCTION public.admin_save_price_guidance(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare rev bigint; band jsonb; lo numeric; hi numeric; edge numeric; prev numeric:=0; i int:=0;
  key_name text; n integer; ids jsonb; cleaned jsonb;
begin
  if public.console_can_access('catalogue',true) is not true then raise exception 'تحتاج إلى صلاحية تعديل الكتالوج'; end if;
  if jsonb_typeof(p->'enabled') is distinct from 'boolean' or jsonb_typeof(p->'bands') is distinct from 'array'
     or jsonb_array_length(p->'bands') not between 1 and 12 then raise exception 'راجع شرائح التنبيه'; end if;
  for band in select value from jsonb_array_elements(p->'bands') loop
    i:=i+1;
    if jsonb_typeof(band)<>'array' or jsonb_array_length(band)<>3 or jsonb_typeof(band->1)<>'number'
       or jsonb_typeof(band->2)<>'number' then raise exception 'راجع الشريحة %',i; end if;
    lo:=(band->>1)::numeric; hi:=(band->>2)::numeric;
    if lo<0 or hi<=lo or hi>1000 or lo<>round(lo,2) or hi<>round(hi,2) then
      raise exception 'يجب أن تزيد نسبة التحذير على التنبيه في الشريحة %',i; end if;
    if i=jsonb_array_length(p->'bands') then
      if band->0 <> 'null'::jsonb then raise exception 'آخر شريحة مفتوحة'; end if;
    else
      edge:=(band->>0)::numeric;
      if jsonb_typeof(band->0)<>'number' or edge<=prev or edge>9999999999.99 or edge<>round(edge,2)
        then raise exception 'رتّب حدود الأسعار تصاعدياً'; end if;
      prev:=edge;
    end if;
  end loop;
  cleaned:=jsonb_build_object('enabled',p->'enabled','bands',p->'bands');
  foreach key_name in array array['open','skip','categories'] loop
    ids:=p->key_name;
    if jsonb_typeof(ids) is distinct from 'array' then raise exception 'راجع قائمة المنتجات والتصنيفات'; end if;
    if key_name='categories' then
      select count(distinct c.id) into n from public.product_categories c join jsonb_array_elements_text(ids) x on c.id::text=x.value;
    else
      select count(distinct pr.id) into n from public.products pr join jsonb_array_elements_text(ids) x on pr.id::text=x.value;
    end if;
    if n<>jsonb_array_length(ids) then raise exception 'تغيّر الكتالوج أو تكررت المنتجات، حدّث الصفحة'; end if;
    cleaned:=cleaned||jsonb_build_object(key_name,ids);
  end loop;
  perform pg_catalog.pg_advisory_xact_lock(61473,2002);
  select max(revision) into rev from naturecare_private.seller_guidance;
  if (p->>'revision')::numeric is distinct from rev then raise exception 'تغيّرت قواعد التسعير، حدّث الكتالوج'; end if;
  if cleaned->'open' <> '[]'::jsonb then raise exception 'فتح الربح متاح بنسبة صفر للشريحة فقط'; end if;
  insert into naturecare_private.seller_guidance(revision,settings,changed_by) values(rev+1,cleaned,public.current_business_auth_id());
  return cleaned||jsonb_build_object('revision',rev+1);
end $function$;

-- Keep signatures, grants, stock, quantity limits, offer logic and historical rows intact.
-- Refuse to patch a changed definition. Installed captain builds hide the input on null
-- or zero. Express the storage range as a percentage for those readers only; the server
-- never enforces a percentage on a private sale. A free piece still earns nothing.
do $patch$
declare fn regprocedure; src text; r record;
begin
 for r in select * from (values
  ('public.captain_catalog_before_offers', $old$ and p.marketer_profit_cap is not null$old$, $new$$new$, 1),
  ('naturecare_private.catalogue_base_fams', $old$ and p.marketer_profit_cap is not null$old$, $new$$new$, 1),
  ('naturecare_private.catalogue_card_order', $old$ and p.marketer_profit_cap is not null$old$, $new$$new$, 1),
  ('naturecare_private.catalogue_card_order_keys', $old$ and p.marketer_profit_cap is not null$old$, $new$$new$, 1),
  ('naturecare_private.catalogue_fam_keys', $old$ and p.marketer_profit_cap is not null$old$, $new$$new$, 1),
  ('naturecare_private.catalogue_fresh_since_night', $old$ and p.marketer_profit_cap is not null$old$, $new$$new$, 1),
  ('naturecare_private.check_product_shown', $old$ and p.marketer_profit_cap is not null$old$, $new$$new$, 1),
  ('public.commerce_catalog_before_club', $old$ and p.marketer_profit_cap is not null$old$, $new$$new$, 2),
  ('public.marketer_product_alternatives', $old$ and p.marketer_profit_cap is not null$old$, $new$$new$, 1),
  ('naturecare_private.monthly_activity_rescue', $old$ and p.marketer_profit_cap is not null$old$, $new$$new$, 1),
  ('naturecare_private.quote_order_before_offers', $old$ and p.marketer_profit_cap is not null$old$, $new$$new$, 1),
  ('naturecare_private.refresh_catalogue_ranks', $old$ and p.marketer_profit_cap is not null$old$, $new$$new$, 1),
  ('naturecare_private.seller_auto_note_available', $old$ and p.marketer_profit_cap is not null$old$, $new$$new$, 1),
  ('naturecare_private.supervisor_pin_product_changed', $old$ and new.marketer_profit_cap is not null$old$, $new$$new$, 1),
  ('naturecare_private.supervisor_pricing_meta', $old$ and p.marketer_profit_cap is not null$old$, $new$$new$, 1),
  ('public.supervisor_sale_catalog', $old$ and p.marketer_profit_cap is not null$old$, $new$$new$, 1),
  ('public.supervisor_team_pricing', $old$ and p.marketer_profit_cap is not null$old$, $new$$new$, 1),
  ('naturecare_private.check_product_shown', $old$وسقف ربح وحدود$old$, $new$وحدود$new$, 1),
  ('naturecare_private.product_issues', $old$case when p.marketer_profit_cap is null then 'profit_cap' end,$old$, $new$$new$, 1),
  ('public.commerce_catalog_before_club', $old$'profit_cap',p.marketer_profit_cap,$old$, $new$'profit_cap',naturecare_private.customer_band_rate(p.team_price),$new$, 2),
  ('public.supervisor_sale_catalog', $old$'profit_cap', p.marketer_profit_cap,$old$, $new$'profit_cap', naturecare_private.customer_band_rate(p.price),$new$, 1),
  ('naturecare_private.quote_order_before_offers', $old$'profit_cap',pr.marketer_profit_cap,$old$, $new$'profit_cap',naturecare_private.customer_band_rate(b),$new$, 1),
  ('naturecare_private.fix_line', $old$(it->>'profit_cap')::numeric$old$, $new$case when (it->>'price')::numeric > 0 then naturecare_private.customer_band_rate((it->>'price')::numeric) else 0 end$new$, 1),
  ('naturecare_private.captain_sale_submit_before_availability', $old$maximum := case when pr.marketer_profit_cap is null then 0 else trunc(pr.price*pr.marketer_profit_cap/100,2) end;$old$, $new$$new$, 1),
  ('naturecare_private.captain_sale_submit_before_availability', $old$if it.profit>maximum then raise exception 'ربحك يتجاوز السقف المسموح للمنتج % (%)',pr.name,maximum; end if;$old$, $new$if it.profit > 9999999999.99 - pr.price or sub+(pr.price+it.profit)*it.qty > 9999999999.99 then raise exception 'راجع إجمالي مبلغ البيع'; end if;$new$, 1),
  ('naturecare_private.captain_sale_submit_before_availability', $old$values(line,pr.price,it.profit,pr.marketer_profit_cap)$old$, $new$values(line,pr.price,it.profit,null)$new$, 1),
  ('naturecare_private.captain_sale_submit_before_availability', $old$ maximum numeric;$old$, $new$$new$, 1),
  ('naturecare_private.captain_sale_cards', $old$'profit_cap', p.marketer_profit_cap$old$, $new$'profit_cap', ceil(999999999999 / greatest(0.01,coalesce((o.discount ->> 'admin_price')::numeric,p.price)))$new$, 1),
  ('public.captain_catalog_before_offers', $old$'profit_cap',p.marketer_profit_cap$old$, $new$'profit_cap',ceil(999999999999/greatest(0.01,p.price))$new$, 1),
  ('public.captain_catalog_before_packs', $old$else p || jsonb_build_object('admin_price', (o ->> 'admin_price')::numeric,$old$, $new$else p || jsonb_build_object('profit_cap',ceil(999999999999/greatest(0.01,(o->>'admin_price')::numeric)),'admin_price', (o ->> 'admin_price')::numeric,$new$, 1)
 ) as edits(target,marker,replacement,expected) loop
  select p.oid::regprocedure into strict fn from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname||'.'||p.proname=r.target and p.prokind='f';
  src:=pg_get_functiondef(fn);
  if length(src)-length(replace(src,r.marker,''))<>r.expected*length(r.marker) then
   raise exception 'Unexpected price definition in %',fn;
  end if;
  execute replace(src,r.marker,r.replacement);
 end loop;
end $patch$;

-- Force one full replacement, including clients with old per-product overrides.
insert into naturecare_private.catalogue_changes(kind) values ('g');
