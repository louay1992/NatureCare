-- Per-product marketer ceiling, opt-in. The existing per-SKU ceiling stays a hard limit.
-- Each save appends a version. No change to orders, seller balances or captain private sales.
create table naturecare_private.marketer_tier_versions (
  revision bigint primary key check (revision>0),
  enabled boolean not null,
  bands jsonb not null check (jsonb_typeof(bands)='array' and jsonb_array_length(bands) between 1 and 12),
  changed_at timestamptz not null default now(),
  changed_by uuid
);
alter table naturecare_private.marketer_tier_versions enable row level security;
revoke all on naturecare_private.marketer_tier_versions from public, anon, authenticated;
create table naturecare_private.marketer_tier_products (
  revision bigint not null references naturecare_private.marketer_tier_versions(revision),
  product_id uuid not null,
  primary key(revision,product_id)
);
alter table naturecare_private.marketer_tier_products enable row level security;
revoke all on naturecare_private.marketer_tier_products from public,anon,authenticated;
insert into naturecare_private.marketer_tier_versions(revision,enabled,bands) values
 (1,false,'[{"until":500,"rate":50},{"until":1000,"rate":35},{"until":2000,"rate":25},{"until":null,"rate":15}]');

create function naturecare_private.marketer_tier_settings() returns jsonb
language sql stable security definer set search_path = '' as $$
 select jsonb_build_object('revision',revision,'enabled',enabled,'bands',bands,'product_ids',
  coalesce((select jsonb_agg(m.product_id order by m.product_id) from naturecare_private.marketer_tier_products m
    join public.products p on p.id=m.product_id where m.revision=v.revision),'[]'::jsonb))
 from naturecare_private.marketer_tier_versions v order by v.revision desc limit 1
$$;
revoke all on function naturecare_private.marketer_tier_settings() from public,anon,authenticated;

create function naturecare_private.marketer_ceiling(price_in numeric, product_rate numeric, sku uuid) returns numeric
language plpgsql stable strict security definer set search_path = '' as $$
declare
 rule record; band jsonb; edge numeric; prev numeric:=0; amount numeric:=0;
 fixed numeric:=trunc(price_in*product_rate/100,2);
begin
 select revision,enabled,bands into strict rule from naturecare_private.marketer_tier_versions order by revision desc limit 1;
 if not rule.enabled or price_in<=0 or product_rate=0 or not exists(
   select from naturecare_private.marketer_tier_products m where m.revision=rule.revision and m.product_id=sku
 ) then return fixed; end if;
 for band in select value from jsonb_array_elements(rule.bands) loop
   edge:=least(price_in,coalesce((band->>'until')::numeric,price_in));
   amount:=amount+(edge-prev)*(band->>'rate')::numeric;
   if edge>=price_in then return least(fixed,trunc(amount/100,2)); end if;
   prev:=edge;
 end loop;
 raise exception 'شرائح غير مكتملة';
end $$;
revoke all on function naturecare_private.marketer_ceiling(numeric,numeric,uuid) from public,anon,authenticated;

create function public.admin_save_marketer_tiers(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare band jsonb; edge numeric; pct numeric; prev numeric:=0; n integer:=0; rev bigint; cleaned jsonb:='[]'; chosen uuid[];
begin
 if public.console_can_access('catalogue',true) is not true then
   raise exception 'تحتاج إلى صلاحية تعديل الكتالوج';
 end if;
 if jsonb_typeof(p->'enabled') is distinct from 'boolean' or jsonb_typeof(p->'bands') is distinct from 'array'
    or jsonb_typeof(p->'revision') is distinct from 'number' then raise exception 'راجع بيانات الشرائح'; end if;
 if jsonb_typeof(p->'product_ids') is distinct from 'array' then raise exception 'راجع قائمة المنتجات'; end if;
 select array_agg(distinct pr.id) into chosen
 from jsonb_array_elements_text(p->'product_ids') x(id)
 join public.products pr on pr.id=x.id::uuid;
 if coalesce(cardinality(chosen),0)<>jsonb_array_length(p->'product_ids') then
   raise exception 'قائمة المنتجات مكررة أو تغيّر الكتالوج';
 end if;
 if (p->>'enabled')::boolean and chosen is null then raise exception 'اختر منتجاً واحداً على الأقل'; end if;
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
 values(rev+1,(p->>'enabled')::boolean,cleaned,public.current_business_auth_id());
 insert into naturecare_private.marketer_tier_products(revision,product_id)
 select rev+1,x from unnest(chosen) x;
 return naturecare_private.marketer_tier_settings();
end $$;
revoke all on function public.admin_save_marketer_tiers(jsonb) from public,anon,authenticated;
grant execute on function public.admin_save_marketer_tiers(jsonb) to authenticated;
insert into naturecare_private.console_rpc_access(rpc,section,write_required)
 values('admin_save_marketer_tiers','catalogue',true);

-- Preserve the installed definitions, access checks, grants and all non-ceiling calculations.
-- Abort if a later definition changed the code being replaced. The captain catalogue
-- uses this only for the marketer block of an existing order.
do $patch$
declare fn regprocedure; src text; marker text; replacement text; expected integer;
begin
 for fn,marker,replacement,expected in
  select * from (values
   ('public.admin_catalogue()'::regprocedure,
    $old$return doc || jsonb_build_object('products',$old$,
    $new$return doc || jsonb_build_object('marketer_tiers',naturecare_private.marketer_tier_settings(),'products',$new$,1),
   ('public.commerce_catalog_before_club()'::regprocedure,
    'trunc(p.team_price*p.marketer_profit_cap/100,2)','naturecare_private.marketer_ceiling(p.team_price,p.marketer_profit_cap,p.id)',1),
   ('public.commerce_catalog_before_options()'::regprocedure,
    $old$trunc(b * (p ->> 'profit_cap')::numeric / 100, 2)$old$,$new$naturecare_private.marketer_ceiling(b,(p ->> 'profit_cap')::numeric,(p ->> 'id')::uuid)$new$,1),
   ('public.supervisor_sale_catalog()'::regprocedure,
    'trunc(p.price * p.marketer_profit_cap / 100, 2)','naturecare_private.marketer_ceiling(p.price,p.marketer_profit_cap,p.id)',1),
   ('naturecare_private.quote_order_before_offers(uuid,uuid,uuid,jsonb)'::regprocedure,
    'trunc(b*pr.marketer_profit_cap/100,2)','naturecare_private.marketer_ceiling(b,pr.marketer_profit_cap,pr.id)',1),
   ('naturecare_private.quote_order_before_multibuy(uuid,uuid,uuid,jsonb)'::regprocedure,
    $old$trunc(b * (ln ->> 'profit_cap')::numeric / 100, 2)$old$,$new$naturecare_private.marketer_ceiling(b,(ln ->> 'profit_cap')::numeric,(ln ->> 'product_id')::uuid)$new$,1),
   ('naturecare_private.multibuy_lines(jsonb,jsonb,boolean)'::regprocedure,
    $old$trunc(b * (ln ->> 'profit_cap')::numeric / 100, 2)$old$,$new$naturecare_private.marketer_ceiling(b,(ln ->> 'profit_cap')::numeric,(ln ->> 'product_id')::uuid)$new$,1),
   ('naturecare_private.combo_line(jsonb,jsonb,boolean)'::regprocedure,
    $old$trunc(b * (ln ->> 'profit_cap')::numeric / 100, 2)$old$,$new$naturecare_private.marketer_ceiling(b,(ln ->> 'profit_cap')::numeric,(ln ->> 'product_id')::uuid)$new$,1),
   ('naturecare_private.order_product_terms(public.orders,uuid)'::regprocedure,
    $old$trunc((line->>'price')::numeric*(line->>'profit_cap')::numeric/100,2)$old$,$new$naturecare_private.marketer_ceiling((line->>'price')::numeric,(line->>'profit_cap')::numeric,p_product)$new$,1),
   ('public.captain_catalog_before_offers(uuid)'::regprocedure,
    'trunc(naturecare_private.supervisor_unit_price(p.price,coalesce(m.margin,t.default_margin))*p.marketer_profit_cap/100,2)',
    'naturecare_private.marketer_ceiling(naturecare_private.supervisor_unit_price(p.price,coalesce(m.margin,t.default_margin)),p.marketer_profit_cap,p.id)',2),
   ('public.captain_catalog_before_packs(uuid)'::regprocedure,
    $old$trunc(b * (p ->> 'profit_cap')::numeric / 100, 2)$old$,$new$naturecare_private.marketer_ceiling(b,(p ->> 'profit_cap')::numeric,(p ->> 'id')::uuid)$new$,1)
  ) m
 loop
   src:=pg_get_functiondef(fn);
   if length(src)-length(replace(src,marker,''))<>expected*length(marker) then
    raise exception 'Unexpected pricing definition in %',fn;
   end if;
   execute replace(src,marker,replacement);
 end loop;
end $patch$;
notify pgrst,'reload schema';
