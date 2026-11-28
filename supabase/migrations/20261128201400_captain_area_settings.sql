-- Keep the existing RPC contract for the catalogue and other console editors.
alter function public.commerce_save(text,uuid,jsonb) set schema naturecare_private;
revoke all on function naturecare_private.commerce_save(text,uuid,jsonb) from public,anon,authenticated;

create function public.save_delivery_area(p_id uuid,p_data jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare area_id uuid := coalesce(p_id,gen_random_uuid());
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  perform pg_advisory_xact_lock(61372,1);
  insert into public.delivery_areas as a (id,name,province_id,delivery_fee,active)
  values(area_id,btrim(p_data->>'name'),(p_data->>'province_id')::uuid,
    (p_data->>'delivery_fee')::numeric,coalesce((p_data->>'active')::boolean,true))
  on conflict(id) do update set name=excluded.name, province_id=excluded.province_id,
    delivery_fee=excluded.delivery_fee, active=coalesce((p_data->>'active')::boolean,a.active);
  return area_id;
end $$;

create function public.commerce_save(p_kind text,p_id uuid,p_data jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
begin
  if p_kind='area' then return public.save_delivery_area(p_id,p_data); end if;
  return naturecare_private.commerce_save(p_kind,p_id,p_data);
end $$;

create function public.save_captain_areas(p_captain uuid,p_add uuid[],p_remove uuid[]) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  perform pg_advisory_xact_lock(61372,1);
  perform 1 from public.captains where id=p_captain for update;
  if not found then raise exception 'تعذر العثور على الكابتن'; end if;
  if cardinality(p_add)>0 and not exists(select from public.captains c join public.warehouses w on w.id=c.warehouse_id
      where c.id=p_captain and c.active) then raise exception 'يحتاج الإسناد إلى كابتن فعّال مرتبط بمستودع'; end if;
  if p_add && p_remove then raise exception 'اختيار المناطق متعارض'; end if;
  perform 1 from public.delivery_areas where id=any(p_add) or id=any(p_remove) order by id for update;
  if exists(select from unnest(p_add) selected(id) left join public.delivery_areas a on a.id=selected.id
      where a.id is null or (a.captain_id is not null and a.captain_id<>p_captain)) then
    raise exception 'تغيّر إسناد إحدى المناطق. حدّث القائمة وأعد الاختيار';
  end if;
  update public.delivery_areas set captain_id=null where id=any(p_remove) and captain_id=p_captain;
  update public.delivery_areas set captain_id=p_captain where id=any(p_add) and captain_id is null;
end $$;
revoke all on function public.commerce_save(text,uuid,jsonb),public.save_delivery_area(uuid,jsonb),public.save_captain_areas(uuid,uuid[],uuid[]) from public,anon;
grant execute on function public.commerce_save(text,uuid,jsonb),public.save_delivery_area(uuid,jsonb),public.save_captain_areas(uuid,uuid[],uuid[]) to authenticated;
