-- Batch validation for address changes only. Keep the revision lock, ownership,
-- error order and exact matches for retired entries. Delivery eligibility uses
-- the same joins as area_served. Checkout and delivery are not affected.
begin;
create or replace function public.customer_address_book(p_user uuid, p_revision integer default null, p_entries jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := naturecare_private.customer_required();
  book naturecare_private.customer_address_books;
  existing jsonb[]; places jsonb; place jsonb;
  x jsonb; province text; area text; ids uuid[] := '{}'; result jsonb := '[]'; uid uuid;
begin
  if auth.uid() is distinct from p_user or p_user is null then raise exception 'CUSTOMER_CHANGED' using errcode = '42501'; end if;
  if p_entries is null then
    select * into book from naturecare_private.customer_address_books where customer_id = me;
  else
    insert into naturecare_private.customer_address_books(customer_id) values (me) on conflict do nothing;
    select * into book from naturecare_private.customer_address_books where customer_id = me for update;
    if p_revision is distinct from book.revision then raise exception 'ADDRESS_REVISION' using errcode = 'P0001'; end if;
    if jsonb_typeof(p_entries) <> 'array' or jsonb_array_length(p_entries) > 30 or octet_length(p_entries::text)>90000 then
      raise exception 'ADDRESS_LIMIT' using errcode = '22023';
    end if;
    -- The first entry is always the one default. Do not trap a person with a retired area: they can keep or delete it.
    existing := array(select value from jsonb_array_elements(book.entries));
    for x in select value from jsonb_array_elements(p_entries) loop
      uid := (x->>'id')::uuid;
      if uid is null or uid = any(ids) then raise exception 'ADDRESS_ID' using errcode = '22023'; end if;
      ids := array_append(ids, uid);
      if x = any(existing) then
        result := result || jsonb_build_array(x); continue;
      end if;
      if coalesce(x->>'kind','') not in ('home','work','other')
        or coalesce(length(btrim(x->>'label')),0) not between 1 and 40
        or coalesce(length(btrim(x->>'detail')),0) not between 3 and 300
        or length(x->>'building') > 40 or length(x->>'floor') > 24 or length(x->>'apartment') > 24 then
        raise exception 'INVALID_ADDRESS' using errcode = '22023';
      end if;
      -- Load only on the first edit. Use safe casts for later entries here;
      -- the ordered loop still reports the first invalid field, as before.
      if places is null then
        with requested as (
          select distinct case when pg_input_is_valid(e->>'area','uuid') then (e->>'area')::uuid end as id
          from jsonb_array_elements(p_entries) as entries(e)
        )
        select coalesce(jsonb_object_agg(a.id,jsonb_build_object(
            'province',p.id, 'provinceName',p.name,'areaName',a.name,
            'served',coalesce((a.fulfillment_mode='shipping' and a.shipping_company_id is not null) or w.id is not null,false)
          )), '{}'::jsonb) into places
        from requested r join public.delivery_areas a on a.id=r.id and a.active
          join public.delivery_provinces p on p.id=a.province_id and p.active
          left join public.captains c on c.id=a.captain_id and c.active
          left join public.warehouses w on w.id=c.warehouse_id;
      end if;
      place := places -> ((x->>'area')::uuid)::text;
      area := place->>'areaName';
      province := place->>'provinceName';
      -- As in the original join, an absent area fails before comparing the province.
      if area is null then raise exception 'INVALID_AREA' using errcode = '22023'; end if;
      if (place->>'province')::uuid is distinct from (x->>'province')::uuid then
        raise exception 'INVALID_AREA' using errcode = '22023';
      end if;
      if (place->>'served')::boolean is not true then
        raise exception 'AREA_UNSERVED' using errcode = '55000',
          detail = 'لا يصل التوصيل إلى ' || area || ' الآن. اختر منطقة أخرى.';
      end if;
      result := result || jsonb_build_array(jsonb_build_object('id',uid,'kind',x->>'kind','label',btrim(x->>'label'),
        'detail',btrim(x->>'detail'),'province',(x->>'province')::uuid,'area',(x->>'area')::uuid,'provinceName',province,'areaName',area,
        'building',coalesce(btrim(x->>'building'),''),'floor',coalesce(btrim(x->>'floor'),''),'apartment',coalesce(btrim(x->>'apartment'),'')));
    end loop;
    update naturecare_private.customer_address_books set entries=result,revision=revision+1 where customer_id=me returning * into book;
  end if;
  return jsonb_build_object('revision',coalesce(book.revision,0),'entries',coalesce(book.entries,'[]'::jsonb));
end $$;
revoke all on function public.customer_address_book(uuid,integer,jsonb) from public, anon;
grant execute on function public.customer_address_book(uuid,integer,jsonb) to authenticated;
commit;
