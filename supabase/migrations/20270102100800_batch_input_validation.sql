-- Prefetch only valid keys, then keep the original ordered validation and
-- casts. A malformed later row must never mask the first business error.
-- No price, sale, prize or offer is written here. Existing ACLs are retained.
begin;
set local lock_timeout = '5s';

create or replace function naturecare_private.showcase_hidden_offers(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare out jsonb := '[]'; v jsonb; hidden_flags jsonb;
begin
  if p is null or p = 'null'::jsonb then return out; end if;
  if pg_catalog.jsonb_typeof(p) <> 'array' or pg_catalog.jsonb_array_length(p) > 100 then
    raise exception 'عروض NatureCare المخفية: صيغة غير صحيحة';
  end if;
  if jsonb_array_length(p)=0 then return out; end if;
  select coalesce(jsonb_object_agg(o.id,o.everywhere),'{}'::jsonb) into hidden_flags
  from public.product_offers o where o.id in (
    select case when pg_input_is_valid(x #>> '{}','uuid') then (x #>> '{}')::uuid end
    from jsonb_array_elements(p) x
  );
  for v in select value from pg_catalog.jsonb_array_elements(p) loop
    if pg_catalog.jsonb_typeof(v) <> 'string' or v #>> '{}' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'عروض NatureCare المخفية: صيغة غير صحيحة';
    end if;
    if not (hidden_flags ? (v #>> '{}')) then raise exception 'عرض NatureCare غير موجود'; end if;
    if not (hidden_flags ->> (v #>> '{}'))::boolean and not out @> pg_catalog.jsonb_build_array(v) then out := out || pg_catalog.jsonb_build_array(v); end if;
  end loop;
  return out;
end $$;

create or replace function naturecare_private.combo_parts_parse(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare k jsonb; out jsonb := '[]'; pid uuid; q numeric; eligible jsonb; seen uuid[] := '{}';
begin
  if jsonb_typeof(p) is distinct from 'array' then raise exception 'الباقة من منتجين على الأقل: أضف منتجاتها وكمياتها'; end if;
  select coalesce(jsonb_object_agg(g.id,true),'{}'::jsonb) into eligible
  from public.products g where g.active and g.archived_at is null and g.id in (
    select case when pg_input_is_valid(x->>'product_id','uuid') then (x->>'product_id')::uuid end
    from jsonb_array_elements(p) x
  );
  for k in select value from jsonb_array_elements(p) loop
    begin
      pid := (k ->> 'product_id')::uuid; q := coalesce(nullif(k ->> 'qty', '')::numeric, 1);
    exception when others then raise exception 'قيمة غير صالحة في العرض';
    end;
    if pid is null or not (eligible ? pid::text) then
      raise exception 'اختر منتجات الباقة من المنتجات المتاحة';
    end if;
    if q <> trunc(q) or q not between 1 and 100 then raise exception 'كمية كل منتج في الباقة من 1 إلى 100'; end if;
    if pid = any(seen) then raise exception 'كل منتج يرد في الباقة مرة واحدة: اجمع كميته'; end if;
    seen := array_append(seen,pid);
    out := out || jsonb_build_array(jsonb_build_object('product_id', pid, 'qty', q::int));
  end loop;
  if jsonb_array_length(out) < 2 then raise exception 'الباقة من منتجين على الأقل: أضف منتجاً آخر'; end if;
  if jsonb_array_length(out) > 12 then raise exception 'الباقة 12 منتجاً على الأكثر'; end if;
  return out;
end $$;

create or replace function naturecare_private.personal_offer_normalize(p jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare e jsonb; res jsonb:='[]'; m numeric; k text; v numeric; f boolean; lab text; sc text; pid uuid; mq numeric; price numeric;
 seen text[]:='{}'; key text; product_prices jsonb;
begin
 if p is null then return null; end if;
 if jsonb_typeof(p)<>'array' or jsonb_array_length(p)>24 then raise exception 'عروض الشراء من الرصيد: حتى 24 عرضاً'; end if;
 if p @> '[{"scope":"product"}]'::jsonb then
   select coalesce(jsonb_object_agg(p2.id,p2.price),'{}'::jsonb) into product_prices
   from public.products p2 where p2.id in (
     select case when pg_input_is_valid(x->>'product_id','uuid') then (x->>'product_id')::uuid end
     from jsonb_array_elements(p) x where x->>'scope'='product'
   );
 end if;
 for e in select value from jsonb_array_elements(p) loop
  sc:=coalesce(nullif(e->>'scope',''),'order');
  if sc not in ('order','product') then raise exception 'نطاق العرض غير صالح'; end if;
  begin
   v:=coalesce(nullif(e->>'value','')::numeric,0);
   if sc='order' then m:=(e->>'min')::numeric; else mq:=(e->>'min_qty')::numeric; pid:=(e->>'product_id')::uuid; end if;
  exception when others then raise exception 'قيم العرض غير صالحة';
  end;
  k:=e->>'kind'; f:=coalesce((e->>'free_delivery')::boolean,false); lab:=left(btrim(coalesce(e->>'label','')),60);
  if k is null or k not in ('amount','percent','none') then raise exception 'نوع العرض غير صالح'; end if;
  if sc='order' then
   if m is null or m<=0 or m>1000000000 or round(m,2)<>m then raise exception 'حد الشراء يجب أن يكون مبلغاً موجباً'; end if;
   if k='amount' and (v<=0 or v>=m or round(v,2)<>v) then raise exception 'الخصم الثابت يجب أن يكون أكبر من صفر وأقل من حد الشراء'; end if;
   key:='o:'||m;
  else
   price:=(product_prices->>pid::text)::numeric;
   if price is null then raise exception 'منتج العرض غير موجود'; end if;
   if mq is null or mq<1 or mq>10000 or mq<>trunc(mq) then raise exception 'الكمية المطلوبة للعرض عدد صحيح من 1 إلى 10000'; end if;
   if k='amount' and (v<=0 or v>=price or round(v,2)<>v) then raise exception 'خصم القطعة يجب أن يكون أكبر من صفر وأقل من سعر المنتج'; end if;
   key:='p:'||pid||':'||mq;
  end if;
  if k='percent' and (v<=0 or v>90 or round(v,2)<>v) then raise exception 'نسبة الخصم من 0.01 إلى 90'; end if;
  if k='none' then v:=0; if not f then raise exception 'اختاري خصماً أو توصيلاً مجانياً للعرض'; end if; end if;
  if key=any(seen) then raise exception 'لا تكرري الحد نفسه في عرضين'; end if;
  seen:=seen||key;
  res:=res||jsonb_build_array(case when sc='order'
   then jsonb_build_object('label',lab,'scope','order','min',m,'kind',k,'value',v,'free_delivery',f)
   else jsonb_build_object('label',lab,'scope','product','product_id',pid,'min_qty',mq,'kind',k,'value',v,'free_delivery',f) end);
 end loop;
 return coalesce((select jsonb_agg(x order by x->>'scope' desc,coalesce((x->>'min')::numeric,0),x->>'product_id',coalesce((x->>'min_qty')::numeric,0)) from jsonb_array_elements(res) x),'[]'::jsonb);
end $$;

create or replace function naturecare_private.plus_validate_draw(cfg jsonb) returns void
language plpgsql stable set search_path = '' as $$
declare pr jsonb; slots integer:=0; row_count integer:=0; amt numeric; units integer; cost numeric; eligible jsonb;
begin
  if jsonb_typeof(cfg) is distinct from 'object' or length(cfg::text)>150000
     or coalesce(length(btrim(cfg->>'name')),0) not between 1 and 120
     or coalesce(cfg->>'rule','') not in ('order','sum')
     or coalesce(cfg->>'repeat','none') not in ('none','weekly','monthly')
     or coalesce((cfg->>'min')::numeric,0) not between 1 and 9999999999.99
     or round((cfg->>'min')::numeric,2)<>(cfg->>'min')::numeric
     or jsonb_typeof(cfg->'prizes') is distinct from 'array'
     or jsonb_array_length(cfg->'prizes') not between 1 and 50
     or not coalesce((cfg->>'start')::timestamptz<(cfg->>'end')::timestamptz
       and (cfg->>'end')::timestamptz<=(cfg->>'close')::timestamptz
       and (cfg->>'close')::timestamptz<=(cfg->>'draw')::timestamptz
       and (cfg->>'draw')::timestamptz<=(cfg->>'show')::timestamptz,false)
  then raise exception 'راجعي اسم القرعة ومواعيدها وشرط تأهّل المبيعات والجوائز'; end if;
  if coalesce((cfg->>'double')::boolean,false) and (not exists(select from public.products
      where id=(cfg->>'doubleProduct')::uuid and active and archived_at is null)
      or not coalesce((cfg->>'doubleStart')::timestamptz >= (cfg->>'start')::timestamptz
        and (cfg->>'doubleStart')::timestamptz < (cfg->>'doubleEnd')::timestamptz
        and (cfg->>'doubleEnd')::timestamptz <= (cfg->>'end')::timestamptz,false))
    then raise exception 'راجعي المنتج وفترة مضاعفة الفرص'; end if;
  perform (cfg->>'reminder')::boolean;
  if (cfg->'prizes') @> '[{"type":"product"}]'::jsonb then
    select coalesce(jsonb_object_agg(g.id,true),'{}'::jsonb) into eligible
    from public.products g where g.active and g.archived_at is null and g.id in (
      select case when pg_input_is_valid(x->>'productId','uuid') then (x->>'productId')::uuid end
      from jsonb_array_elements(cfg->'prizes') x where x->>'type'='product'
    );
  end if;
  for pr in select value from jsonb_array_elements(cfg->'prizes') loop
    row_count:=row_count+1;
    units:=(pr->>'count')::integer;
    amt:=coalesce(nullif(pr->>'amount','')::numeric,0);
    cost:=coalesce(nullif(pr->>'cost','')::numeric,0);
    if coalesce(length(btrim(pr->>'name')),0) not between 1 and 120
       or coalesce(pr->>'type','') not in ('cash','points','gift','voucher','product')
       or units is null or units not between 1 and 500
       or (coalesce((pr->>'grand')::boolean,false) and (units<>1 or row_count<>1))
       or (coalesce(pr->>'image','')<>'' and (length(pr->>'image')>2048 or pr->>'image' !~ '^https://[^[:space:]<>"]+$'))
       or cost not between 0 and 9999999999.99 or round(cost,2)<>cost
       or (pr->>'type' in ('cash','voucher','points') and (amt not between 0.01 and 9999999999.99 or round(amt,2)<>amt))
       or (pr->>'type'='points' and (amt<>trunc(amt) or amt>1000000))
       or (pr->>'type'='product' and not coalesce(eligible ? ((pr->>'productId')::uuid)::text,false))
    then raise exception 'راجعي نوع الجائزة واسمها وقيمتها والعدد'; end if;
    slots:=slots+units;
  end loop;
  if slots>500 then raise exception 'الحد الأقصى 500 جائزة في الدورة'; end if;
end $$;

commit;
