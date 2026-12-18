-- Customer mark-up guidance. No margin is opened by migration. The existing
-- per-product / progressive ceiling remains authoritative unless explicitly opted out.
create table naturecare_private.seller_guidance (
  revision bigint primary key, settings jsonb not null,
  changed_by uuid, changed_at timestamptz not null default now()
);
alter table naturecare_private.seller_guidance enable row level security;
revoke all on naturecare_private.seller_guidance from public,anon,authenticated;
insert into naturecare_private.seller_guidance(revision,settings) values (1,
  '{"enabled":true,"bands":[[500,50,100],[1000,35,60],[2000,25,45],[3000,20,35],[5000,15,25],[10000,12,20],[null,10,15]],"open":[],"skip":[],"categories":[]}');
create table naturecare_private.open_seller_margins (
  product_id uuid primary key references public.products(id) on delete cascade
);
alter table naturecare_private.open_seller_margins enable row level security;
revoke all on naturecare_private.open_seller_margins from public,anon,authenticated;

create function naturecare_private.price_guidance() returns jsonb
language sql stable security definer set search_path='' as $$
 select settings || jsonb_build_object('revision',revision)
 from naturecare_private.seller_guidance order by revision desc limit 1
$$;
revoke all on function naturecare_private.price_guidance() from public,anon,authenticated;

create function public.admin_save_price_guidance(p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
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
  if exists(select from jsonb_array_elements_text(cleaned->'open') x where not exists(
    select from naturecare_private.open_seller_margins m where m.product_id=x.value::uuid))
    and (p->'confirm_open') is distinct from 'true'::jsonb then raise exception 'أكّد فتح الربح للمنتجات المحدّدة'; end if;
  insert into naturecare_private.seller_guidance(revision,settings,changed_by) values(rev+1,cleaned,public.current_business_auth_id());
  delete from naturecare_private.open_seller_margins m where not ((cleaned->'open') ? m.product_id::text);
  insert into naturecare_private.open_seller_margins select value::uuid from jsonb_array_elements_text(cleaned->'open') on conflict do nothing;
  return cleaned||jsonb_build_object('revision',rev+1);
end $$;
revoke all on function public.admin_save_price_guidance(jsonb) from public,anon,authenticated;
grant execute on function public.admin_save_price_guidance(jsonb) to authenticated;
insert into naturecare_private.console_rpc_access(rpc,section,write_required) values('admin_save_price_guidance','catalogue',true);

-- Keep the numeric contract of quotes, options and snapshots. Open products
-- have only the remaining capacity of order_items.unit_price numeric(12,2).
-- The explicit opt-in is independent of the stored percentage (including 0).
alter function naturecare_private.marketer_ceiling(numeric,numeric,uuid) rename to marketer_limited_ceiling;
create function naturecare_private.marketer_ceiling(price_in numeric, product_rate numeric, sku uuid) returns numeric
language sql stable strict security definer set search_path='' as $$
 select case when price_in>0 and exists(select from naturecare_private.open_seller_margins where product_id=sku)
    then greatest(0,9999999999.99-price_in)
    else naturecare_private.marketer_limited_ceiling(price_in,product_rate,sku) end
$$;
revoke all on function naturecare_private.marketer_ceiling(numeric,numeric,uuid) from public,anon,authenticated;

-- Append a single rules document, never an order history or one lookup per tile.
do $patch$
declare fn regprocedure; src text; marker text; replacement text;
begin
 for fn,marker,replacement in select * from (values
  ('public.admin_catalogue()'::regprocedure,
    $old$'marketer_tiers',naturecare_private.marketer_tier_settings()$old$,
    $new$'price_guidance',naturecare_private.price_guidance(),'marketer_tiers',naturecare_private.marketer_tier_settings()$new$),
  ('public.commerce_catalog()'::regprocedure,'return naturecare_private.seller_catalog()',
    $new$return naturecare_private.seller_catalog() || jsonb_build_object('price_guidance',naturecare_private.price_guidance())$new$),
  ('public.supervisor_storefront_catalog()'::regprocedure,'return naturecare_private.seller_catalog()',
    $new$return naturecare_private.seller_catalog() || jsonb_build_object('price_guidance',naturecare_private.price_guidance())$new$)
 ) a loop
  src:=pg_get_functiondef(fn);
  if length(src)-length(replace(src,marker,''))<>length(marker) then raise exception 'Unexpected catalogue definition %',fn; end if;
  execute replace(src,marker,replacement);
 end loop;
end $patch$;

-- Remember the actual base observed at save time, never guess it for old rows.
alter table naturecare_private.marketer_saved_profits add column saved_base numeric(12,2);
alter table naturecare_private.supervisor_saved_profits add column saved_base numeric(12,2);
create or replace function public.marketer_save_profit(p_product uuid, p_amount numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); me uuid; ceiling numeric; base numeric;
begin
  if member is null then
    me := naturecare_private.supervisor_storefront_user();
    if me is null then raise exception 'يتطلب عضوية نشطة'; end if;
  end if;
  if p_amount is null then
    if me is not null then
      delete from naturecare_private.supervisor_saved_profits where user_id = me and product_id = p_product;
    else
      delete from naturecare_private.marketer_saved_profits where membership_id = member and product_id = p_product;
    end if;
    return;
  end if;
  select (sku ->> 'max_profit')::numeric, (sku ->> 'price')::numeric into ceiling, base
  from jsonb_array_elements(naturecare_private.seller_catalog() -> 'products') card
  cross join lateral jsonb_array_elements(coalesce(card -> 'options', jsonb_build_array(card))) sku
  where sku ->> 'id' = p_product::text;
  if ceiling is null or p_amount::text in ('NaN','Infinity','-Infinity') or p_amount < 0
    or round(p_amount,2) <> p_amount or p_amount > ceiling then
    raise exception 'راجعي سقف ربح المنتج في الكتالوج';
  end if;
  if me is not null then
    insert into naturecare_private.supervisor_saved_profits(user_id, product_id, amount, saved_base)
    values (me, p_product, p_amount, base)
    on conflict (user_id, product_id) do update set amount = excluded.amount, saved_base = excluded.saved_base;
  else
    insert into naturecare_private.marketer_saved_profits(membership_id, product_id, amount, saved_base)
    values (member, p_product, p_amount, base)
    on conflict (membership_id, product_id) do update set amount = excluded.amount, saved_base = excluded.saved_base;
  end if;
end $$;

-- One read of the seller's current catalogue, then compare-and-set the personal
-- preferences. Never accept a team, membership or user identifier from the UI.
create or replace function public.marketer_save_profits_bulk(p_rows jsonb, p_replace boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  member uuid := naturecare_private.member_id();
  me uuid;
  total integer;
  changed integer;
  added integer;
begin
  if member is null then
    me := naturecare_private.supervisor_storefront_user();
    if me is null then raise exception 'يتطلب عضوية نشطة'; end if;
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'راجعي قائمة الأرباح'; end if;
  total := jsonb_array_length(p_rows);
  if total not between 1 and 2000 or
     (select count(distinct id) from jsonb_to_recordset(p_rows) as r(id uuid)) <> total then
    raise exception 'راجعي عدد المنتجات أو تكرارها';
  end if;
  if (with catalogue as materialized (
      select (sku->>'id')::uuid as id, (sku->>'price')::numeric as price, (sku->>'max_profit')::numeric as cap
      from jsonb_array_elements(naturecare_private.seller_catalog()->'products') card
      cross join lateral jsonb_array_elements(coalesce(card->'options', jsonb_build_array(card))) sku
      where nullif(sku->'offer','null'::jsonb) is null and nullif(card->'offer','null'::jsonb) is null
        and coalesce(sku->>'available','true') not in ('false','0')
    )
    select count(*) from jsonb_to_recordset(p_rows) as r(id uuid, price numeric, cap numeric, amount numeric, previous numeric)
    join catalogue c on c.id=r.id and c.price=r.price and c.cap=r.cap
    where c.price > 0 and r.amount between 0 and c.cap and round(r.amount,2)=r.amount
      and r.amount::text not in ('NaN','Infinity','-Infinity')
      and (r.previous is null or p_replace is true)
  ) <> total then
    raise exception 'راجعي الأسعار وسقوف الربح وحماية المحفوظ ثم أعيدي المعاينة';
  end if;

  -- An existing preference must still have the reviewed amount (including zero).
  -- Inserts never overwrite a concurrent single-product save. Any mismatch rolls
  -- back the entire selection, including updates already matched.
  if me is not null then
    update naturecare_private.supervisor_saved_profits s set amount=r.amount, saved_base=r.price
    from jsonb_to_recordset(p_rows) r(id uuid, amount numeric, previous numeric, price numeric)
    where s.user_id=me and s.product_id=r.id and s.amount=r.previous and p_replace is true;
    get diagnostics changed = row_count;
    insert into naturecare_private.supervisor_saved_profits(user_id,product_id,amount,saved_base)
    select me,id,amount,price from jsonb_to_recordset(p_rows) r(id uuid, amount numeric, previous numeric, price numeric)
    where previous is null order by id on conflict (user_id,product_id) do nothing;
  else
    update naturecare_private.marketer_saved_profits s set amount=r.amount, saved_base=r.price
    from jsonb_to_recordset(p_rows) r(id uuid, amount numeric, previous numeric, price numeric)
    where s.membership_id=member and s.product_id=r.id and s.amount=r.previous and p_replace is true;
    get diagnostics changed = row_count;
    insert into naturecare_private.marketer_saved_profits(membership_id,product_id,amount,saved_base)
    select member,id,amount,price from jsonb_to_recordset(p_rows) r(id uuid, amount numeric, previous numeric, price numeric)
    where previous is null order by id on conflict (membership_id,product_id) do nothing;
  end if;
  get diagnostics added = row_count;
  if added + changed <> total then raise exception 'تغيّر الربح المحفوظ، أعيدي المعاينة'; end if;
  return public.marketer_profit_preferences();
end $$;
revoke all on function public.marketer_save_profits_bulk(jsonb,boolean) from public, anon;
grant execute on function public.marketer_save_profits_bulk(jsonb,boolean) to authenticated;

-- Optional, lazily requested once per seller catalogue. Only aggregate
-- comparable paid pieces, never expose raw orders or another seller's profit.
create function public.seller_price_evidence(p_history boolean default true) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare member uuid:=naturecare_private.member_id(); me uuid; bases jsonb; ranges jsonb;
begin
 if member is null then
  me:=naturecare_private.supervisor_storefront_user();
  if me is null then raise exception 'يتطلب عضوية نشطة'; end if;
  select jsonb_object_agg(product_id,jsonb_build_array(saved_base,amount)) into bases
    from naturecare_private.supervisor_saved_profits where user_id=me and saved_base is not null;
 else
  select jsonb_object_agg(product_id,jsonb_build_array(saved_base,amount)) into bases
    from naturecare_private.marketer_saved_profits where membership_id=member and saved_base is not null;
 end if;
 if not p_history then return jsonb_build_object('bases',coalesce(bases,'{}'::jsonb)); end if;
 with available as materialized (
   select (sku->>'id')::uuid id, (sku->>'price')::numeric price
   from jsonb_array_elements(naturecare_private.seller_catalog()->'products') card
   cross join lateral jsonb_array_elements(coalesce(card->'options',jsonb_build_array(card))) sku
   where sku->>'offer' is null and card->>'offer' is null
 ), summary as (
   select a.id,a.price,percentile_disc(array[0.25,0.5,0.75]) within group(order by i.unit_price) as prices
   from public.orders o join public.order_items i on i.order_id=o.id
   join public.order_price_snapshots s on s.item_id=i.id
   join available a on a.id=i.product_id and s.marketer_price=a.price
   where o.status='delivered' and o.delivered_at>=now()-interval '90 days'
     and o.order_source='marketer_app' and o.discount=0 and i.offer is null
     and i.qty>i.wallet_returned_qty and i.unit_price=s.marketer_price+s.marketer_profit
     and s.seller_auth_id is not null
   group by a.id,a.price having count(distinct o.id)>=10 and count(distinct s.seller_auth_id)>=3
 )
 select jsonb_object_agg(id,jsonb_build_array(price,prices[1],prices[2],prices[3])) into ranges from summary;
 return jsonb_build_object('bases',coalesce(bases,'{}'::jsonb),'ranges',coalesce(ranges,'{}'::jsonb));
end $$;
revoke all on function public.seller_price_evidence(boolean) from public,anon;
grant execute on function public.seller_price_evidence(boolean) to authenticated;
notify pgrst,'reload schema';
