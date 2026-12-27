-- Storefront studio. Keep a single revision, lock and publish boundary with the existing showcase.
-- Never persist a signed URL, a price, or arbitrary client data in a layout.
create function naturecare_private.studio_clean(layout jsonb, catalog jsonb, owner_id uuid, prior jsonb)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  sections jsonb := '[]'; cats jsonb := '[]'; ads jsonb := '[]'; hidden jsonb := '[]';
  ids text[]; categories text[]; keys text[] := '{}'; seen text[] := '{}';
  v jsonb; k text; name text; style text; dest text; kind text; item jsonb; pic text;
  starts text; ends text; x int; y int; allowed uuid[]; old jsonb; selection jsonb;
begin
  if jsonb_typeof(layout) is distinct from 'object' or octet_length(layout::text)>131072
    or jsonb_typeof(layout->'sections') is distinct from 'array' or jsonb_array_length(layout->'sections')>32
    or jsonb_typeof(layout->'cats') is distinct from 'array'
    or jsonb_typeof(layout->'ads') is distinct from 'array' or jsonb_array_length(layout->'ads')>12
    or jsonb_typeof(layout->'hidden') is distinct from 'array' or jsonb_array_length(layout->'hidden')>11
    then raise exception 'تحقّقي من أقسام المتجر وعدد الإعلانات'; end if;
  select coalesce(array_agg(p->>'id'),'{}') into ids from jsonb_array_elements(catalog->'products') p;
  select coalesce(array_agg(c->>'id'),'{}') into categories from jsonb_array_elements(catalog->'categories') c;
  allowed := ids::uuid[];
  for v in select value from jsonb_array_elements(layout->'sections') loop
    k := v->>'id'; name := btrim(v->>'title'); style := v->>'style';
    if coalesce(k,'') !~ '^[a-z0-9-]{1,40}$' or k=any(keys) or coalesce(length(name),0) not between 1 and 32
      or coalesce(style,'') not in ('tiles','round','grid','rail','banner','group')
      then raise exception 'تحقّقي من اسم القسم ونوعه'; end if;
    keys := array_append(keys,k);
    item := jsonb_build_object('id',k,'title',name,'style',style,'hide',v->'hide' is not distinct from 'true'::jsonb);
    if k not in ('cats','ads','offers','collections','routines','picks','fresh','popular','discovery','pins','recent') then
      select a into old from jsonb_array_elements(prior->'sections') a where a->>'id'=k;
      item := item || '{"custom":true}'::jsonb;
      if nullif(v->>'category','') is not null then
        if not (v->>'category'=any(categories)) and old->>'category' is distinct from v->>'category' then raise exception 'التصنيف غير متاح'; end if;
        item := item || jsonb_build_object('category',v->>'category');
      else
        selection := naturecare_private.showcase_ids(v->'products',allowed || array(select jsonb_array_elements_text(old->'products')::uuid),30,'منتجات القسم');
        if jsonb_array_length(selection)=0 then raise exception 'اختاري منتجات القسم'; end if;
        item := item || jsonb_build_object('products',selection);
      end if;
    end if;
    sections := sections || jsonb_build_array(item);
  end loop;
  if not (keys @> array['ads','cats','offers','collections','routines','picks','fresh']) then raise exception 'أقسام المتجر غير مكتملة'; end if;
  for v in select value from jsonb_array_elements(layout->'cats') loop
    k := v->>'id'; name := btrim(v->>'title');
    if k is null or k=any(seen) or coalesce(length(name),0) not between 1 and 100 then raise exception 'تحقّقي من اسم التصنيف وترتيبه'; end if;
    if not (k=any(categories)) then continue; end if;
    seen := array_append(seen,k);
    cats := cats || jsonb_build_array(jsonb_build_object('id',k,'title',name,'hide',v->'hide' is not distinct from 'true'::jsonb));
  end loop;
  seen := '{}';
  for v in select value from jsonb_array_elements(layout->'ads') loop
    k := v->>'id'; name := btrim(v->>'title'); kind := v->>'type'; dest := v->>'dest';
    pic := v->>'image'; starts := nullif(v->>'start',''); ends := nullif(v->>'end','');
    x := coalesce((v->>'x')::int,50); y := coalesce((v->>'y')::int,50);
    if coalesce(k,'') !~ '^[a-z0-9-]{1,40}$' or k=any(seen) or coalesce(length(name),0) not between 1 and 27
      or length(v->>'brand')>32 or length(v->>'button')>32 or x not between 0 and 100 or y not between 0 and 100
      or coalesce(pic,'') not in ('oil','centella','upload') then raise exception 'تحقّقي من صورة الإعلان ونصّه'; end if;
    seen := array_append(seen,k);
    if (starts is not null and (starts !~ '^\d{4}-\d\d-\d\dT\d\d:\d\d$' or starts::timestamp is null))
      or (ends is not null and (ends !~ '^\d{4}-\d\d-\d\dT\d\d:\d\d$' or ends::timestamp is null))
      or starts>=ends then raise exception 'تحقّقي من توقيت الإعلان'; end if;
    select a into old from jsonb_array_elements(prior->'ads') a where a->>'id'=k;
    if not coalesce(case kind when 'product' then dest=any(ids) when 'category' then dest=any(categories)
        when 'set' then dest=any(keys) and dest not in ('ads','cats') else false end,false)
      and (old is null or old->>'dest' is distinct from dest or old->>'type' is distinct from kind)
      then raise exception 'وجهة الإعلان غير متاحة'; end if;
    item := jsonb_build_object('id',k,'title',name,'brand',coalesce(v->>'brand',''),'button',coalesce(v->>'button',''),
      'type',kind,'dest',dest,'image',pic,'x',x,'y',y,'start',coalesce(starts,''),'end',coalesce(ends,''),
      'plain',v->'plain' is not distinct from 'true'::jsonb,'hide',v->'hide' is not distinct from 'true'::jsonb);
    if pic='upload' then
      pic := naturecare_private.showcase_photo(v->'path',owner_id,'cover','الإعلان');
      if pic is null then raise exception 'ارفعي صورة الإعلان'; end if;
      item := item || jsonb_build_object('path',pic);
    end if;
    ads := ads || jsonb_build_array(item);
  end loop;
  for v in select value from jsonb_array_elements(layout->'hidden') loop
    if jsonb_typeof(v)<>'string' or v #>> '{}' !~ '^(collections|routines):[a-z0-9-]{1,40}$' then raise exception 'عنصر غير صحيح'; end if;
    hidden := hidden || jsonb_build_array(v);
  end loop;
  return jsonb_build_object('sections',sections,'cats',cats,'ads',ads,'hidden',hidden);
end $$;
revoke all on function naturecare_private.studio_clean(jsonb,jsonb,uuid,jsonb) from public, anon, authenticated;

-- Previous clients omit studio. Retain the last version when they edit the name or prices.
create or replace function public.showcase_save(p_draft jsonb, p_revision integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.seller_stores := naturecare_private.showcase_store(naturecare_private.showcase_seller());
  sc public.seller_showcases; catalog jsonb; layout jsonb;
begin
  select * into strict sc from public.seller_showcases where store_id = s.id for update;
  if p_revision is distinct from sc.draft_revision then
    raise exception 'تغيّر المعرض من جهاز آخر؛ حدّثي الصفحة وأعيدي المحاولة';
  end if;
  catalog := naturecare_private.storefront_catalog();
  layout := sc.draft->'studio';
  if p_draft ? 'studio' then
    layout := naturecare_private.studio_clean(p_draft->'studio', catalog, s.seller_auth_id, layout);
  end if;
  catalog := catalog || pg_catalog.jsonb_build_object('products', coalesce(catalog -> 'products', '[]') || coalesce((
    select pg_catalog.jsonb_agg(distinct pg_catalog.jsonb_build_object('id', k.id)) from (
      select v #>> '{}' as id from pg_catalog.jsonb_path_query(sc.draft, '$.picks[*]') v
      union all select v #>> '{}' from pg_catalog.jsonb_path_query(sc.draft, '$.hidden[*]') v
      union all select v #>> '{}' from pg_catalog.jsonb_path_query(sc.draft, '$.pins[*].id') v
      union all select v #>> '{}' from pg_catalog.jsonb_path_query(sc.draft, '$.collections[*].product_ids[*]') v
      union all select v #>> '{}' from pg_catalog.jsonb_path_query(sc.draft, '$.routines[*].steps[*].product_id') v
      union all select v #>> '{}' from pg_catalog.jsonb_path_query(sc.draft, '$.offers[*].product_id') v
      union all select v #>> '{}' from pg_catalog.jsonb_path_query(sc.draft, '$.offers[*].gift_product_id') v) k
    where not exists (select 1 from pg_catalog.jsonb_array_elements(catalog -> 'products') e where e ->> 'id' = k.id)), '[]'));
  update public.seller_showcases set draft = naturecare_private.showcase_clean(p_draft, catalog, s.seller_auth_id)
      || case when layout is null then '{}'::jsonb else jsonb_build_object('studio',layout) end,
    draft_revision = draft_revision + 1, updated_at = now() where store_id = s.id;
  return naturecare_private.showcase_state(s.id);
end $$;

-- Filter public layout against the same snapshot used for prices, cards and options.
create or replace function public.customer_store(p_code text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r jsonb := naturecare_private.customer_store_before_threshold(p_code); layout jsonb;
  ids text[]; available text[]; cats text[]; blocks jsonb; banners jsonb; kind text; stamp text;
begin
  if r ->> 'status' is distinct from 'open' then return r; end if;
  r := r || jsonb_build_object('thresholds',naturecare_private.customer_thresholds_live());
  select sc.published->'studio' into layout from public.seller_stores s join public.seller_showcases sc on sc.store_id=s.id
    where s.code=p_code and s.published_revision=(r#>>'{store,revision}')::integer;
  if layout is null then return r; end if;
  foreach kind in array array['collections','routines'] loop
    r := jsonb_set(r,array[kind],coalesce((select jsonb_agg(v order by n) from jsonb_array_elements(r->kind) with ordinality t(v,n)
      where not ((layout->'hidden') ? (kind||':'||(v->>'id')))),'[]'));
  end loop;
  select array_agg(v->>'id'), array_agg(v->>'id') filter(where v->>'available'='true')
    into ids,available from jsonb_array_elements(r->'products') v;
  select array_agg(v->>'id') into cats from jsonb_array_elements(r->'categories') v;
  select coalesce(jsonb_agg(case when v ? 'products' then
    jsonb_set(v,'{products}',coalesce((select jsonb_agg(id order by i) from jsonb_array_elements_text(v->'products') with ordinality a(id,i)
      where id=any(ids)),'[]')) else v end order by n),'[]') into blocks
    from jsonb_array_elements(layout->'sections') with ordinality t(v,n)
    where v->>'category' is null or v->>'category'=any(cats);
  stamp := to_char(statement_timestamp() at time zone 'Asia/Damascus','YYYY-MM-DD"T"HH24:MI');
  select coalesce(jsonb_agg(v order by n),'[]') into banners from jsonb_array_elements(layout->'ads') with ordinality t(v,n)
    where v->>'hide'='false' and v->>'start'<=stamp and (v->>'end'='' or v->>'end'>stamp)
      and case v->>'type' when 'product' then v->>'dest'=any(available)
        when 'category' then exists(select 1 from jsonb_array_elements(r->'products') p where p->>'category_id'=v->>'dest' and p->>'available'='true')
        else exists(select 1 from jsonb_array_elements(blocks) b where b->>'id'=v->>'dest' and b->>'hide'='false') end;
  return r || jsonb_build_object('studio',jsonb_build_object('sections',blocks,'ads',banners,'cats',
    coalesce((select jsonb_agg(v order by n) from jsonb_array_elements(layout->'cats') with ordinality t(v,n) where v->>'id'=any(cats)),'[]')));
end $$;

create or replace function public.store_photo_visible(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.seller_stores s join public.seller_showcases sc on sc.store_id=s.id
    where s.status='active' and s.published_revision>0 and s.seller_auth_id::text=split_part(p_name,'/',1)
      and (p_name in (s.photo_path,s.cover_path) or (
        sc.published->'studio'->'sections' @> '[{"id":"ads","hide":false}]'::jsonb and
        exists (select 1 from jsonb_array_elements(sc.published->'studio'->'ads') a
          where a->>'path'=p_name and a->>'hide'='false'
            and a->>'start'<=to_char(statement_timestamp() at time zone 'Asia/Damascus','YYYY-MM-DD"T"HH24:MI')
            and (a->>'end'='' or a->>'end'>to_char(statement_timestamp() at time zone 'Asia/Damascus','YYYY-MM-DD"T"HH24:MI')))))
      and naturecare_private.store_seller(s.seller_auth_id) is not null)
$$;
