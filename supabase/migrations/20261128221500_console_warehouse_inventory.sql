alter table public.warehouses add column province_id uuid references public.delivery_provinces(id);
create index warehouses_province_idx on public.warehouses(province_id);

create function public.create_console_warehouse(p_id uuid, p_name text, p_province uuid, p_captain uuid, p_previous uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare province_name text; current_warehouse uuid;
begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 if p_id is null or coalesce(length(btrim(p_name)),0) not between 1 and 120 then raise exception 'أدخل اسم المستودع'; end if;
 select name into strict province_name from public.delivery_provinces where id=p_province and active;
 select warehouse_id into current_warehouse from public.captains where id=p_captain and active for update;
 if not found then raise exception 'اختر كابتناً فعالاً'; end if;
 if current_warehouse=p_id and exists(select 1 from public.warehouses where id=p_id and province_id=p_province and name=btrim(p_name)) then return p_id; end if;
 if current_warehouse is distinct from p_previous then raise exception 'تغيّر مستودع الكابتن. حدّث اللوحة وأعد الاختيار'; end if;
 if current_warehouse is not null and exists(select 1 from public.orders where captain_id=p_captain and status not in ('delivered','cancelled','returned')) then
   raise exception 'لدى الكابتن طلبات مفتوحة. أكملها قبل نقله إلى مستودع آخر'; end if;
 insert into public.warehouses(id,name,province_id,governorate,governorates) values(p_id,btrim(p_name),p_province,province_name,array[province_name]);
 update public.captains set warehouse_id=p_id where id=p_captain;
 return p_id;
end $$;

create function public.import_warehouse_stock(p_warehouse uuid, p_rows jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare line record; ids uuid[]; current_qty integer; changed integer:=0;
begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'بيانات الجرد غير صالحة'; end if;
 perform 1 from public.warehouses where id=p_warehouse for key share;
 if not found then raise exception 'المستودع غير موجود'; end if;
 select array_agg(product_id order by product_id) into ids from jsonb_to_recordset(p_rows) as x(product_id uuid);
 if cardinality(ids) is null or cardinality(ids) <> (select count(*) from public.products where id=any(ids)) then
   raise exception 'يوجد منتج مكرر أو غير معروف'; end if;
 perform public.lock_stock(array[p_warehouse],ids);
 for line in select * from jsonb_to_recordset(p_rows) as x(product_id uuid, expected integer, qty integer) order by product_id loop
  if line.qty is null or line.qty<0 or line.expected is null or line.expected<0 then raise exception 'الكمية غير صالحة'; end if;
  select coalesce((select qty from public.stock where warehouse_id=p_warehouse and product_id=line.product_id),0) into current_qty;
  if current_qty<>line.expected then raise exception 'تغيّر رصيد أحد المنتجات. صدّر جرداً جديداً ثم أعد المحاولة'; end if;
  if current_qty<>line.qty then
   perform public.adjust_stock(p_warehouse,line.product_id,line.qty,'استيراد جرد Excel');
   changed:=changed+1;
  end if;
 end loop;
 return changed;
end $$;
revoke all on function public.create_console_warehouse(uuid,text,uuid,uuid,uuid), public.import_warehouse_stock(uuid,jsonb) from public,anon;
grant execute on function public.create_console_warehouse(uuid,text,uuid,uuid,uuid), public.import_warehouse_stock(uuid,jsonb) to authenticated;

create function public.warehouse_inventory(p_warehouse uuid)
returns table(product_id uuid, name text, qty integer, reserved bigint)
language sql stable security definer set search_path='' as $$
 select p.id,p.name,coalesce(s.qty,0),coalesce(r.reserved,0)
 from public.products p left join public.stock s on s.product_id=p.id and s.warehouse_id=p_warehouse
 left join (select x.product_id,sum(x.qty) reserved from public.stock_reservations x
            where x.warehouse_id=p_warehouse group by x.product_id) r on r.product_id=p.id
 where public.is_admin() and exists(select 1 from public.warehouses where id=p_warehouse)
 order by p.id
$$;
revoke all on function public.warehouse_inventory(uuid) from public,anon;
grant execute on function public.warehouse_inventory(uuid) to authenticated;
