-- Orders created by a full administrator from the console, by delivery area.
-- Existing functions are not changed. Two paths are added:
--   1. on behalf of an approved marketer: the same pricing, price snapshots and stock reservation as an app order;
--   2. direct (no marketer): administration price only, no supervisor margin and no marketer profit. It is an
--      'operations' order, the same kind the older administration panel created, with area fee and area captain.

create function public.commerce_admin_quote_order(p_member uuid,p_province uuid,p_area uuid,p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 if not exists(select 1 from public.marketer_memberships m join public.marketers k on k.id=m.marketer_id and k.active
  join public.sales_teams t on t.id=m.team_id and t.active where m.id=p_member and m.status='approved') then raise exception 'العضوية غير مفعلة'; end if;
 return naturecare_private.present_quote(naturecare_private.quote_order(p_member,p_province,p_area,p_items));
end $$;

create function naturecare_private.quote_direct_order(p_province uuid,p_area uuid,p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare area public.delivery_areas; it jsonb; pr public.products; q int; lines jsonb:='[]'; subtotal numeric:=0;
begin
 select a.* into area from public.delivery_areas a join public.delivery_provinces p on p.id=a.province_id and p.active
 where a.id=p_area and a.province_id=p_province and a.active;
 if area.id is null then raise exception 'المنطقة غير متاحة أو لا تتبع المحافظة'; end if;
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100 then raise exception 'أضف من منتج إلى 100 منتج'; end if;
 if (select count(distinct value->>'product_id') from jsonb_array_elements(p_items))<>jsonb_array_length(p_items) then raise exception 'وحّد كميات المنتج المكرر'; end if;
 for it in select value from jsonb_array_elements(p_items) order by value->>'product_id' loop
  if (it->>'qty')::numeric<>trunc((it->>'qty')::numeric) then raise exception 'الكمية يجب أن تكون عددًا صحيحًا'; end if;
  q:=(it->>'qty')::int;
  if q is null or q not between 1 and 10000 then raise exception 'راجع الكمية'; end if;
  select * into pr from public.products where id=(it->>'product_id')::uuid and active;
  if pr.id is null then raise exception 'منتج غير متاح'; end if;
  lines:=lines||jsonb_build_array(jsonb_build_object('product_id',pr.id,'name',pr.name,'qty',q,'unit_price',pr.price));
  subtotal:=subtotal+pr.price*q;
 end loop;
 return jsonb_build_object('items',lines,'items_total',subtotal,'delivery_fee',area.delivery_fee,'total',subtotal+area.delivery_fee,'province_id',p_province,'area_id',p_area);
end $$;

create function public.commerce_admin_quote_direct_order(p_province uuid,p_area uuid,p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare q jsonb;
begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 q:=naturecare_private.quote_direct_order(p_province,p_area,p_items);
 return q||jsonb_build_object('revision',md5(q::text));
end $$;

-- One body for both submissions. p_member is null for a direct order.
create function naturecare_private.create_admin_area_order(p_request uuid,p_revision text,p_member uuid,p_province uuid,p_area uuid,p_customer jsonb,p_items jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare v_actor uuid:=public.current_business_auth_id(); q jsonb; previous public.order_submissions; oid uuid; cap uuid; reason text; it jsonb; line uuid; payload bytea;
 kind text:=case when p_member is null then 'admin_direct' else 'admin_marketer_app' end;
begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 if p_request is null then raise exception 'معرف الطلب مطلوب'; end if;
 payload:=sha256(convert_to(jsonb_build_object('kind',kind,'member',p_member,'province',p_province,'area',p_area,'customer',p_customer,'items',p_items,'revision',p_revision)::text,'UTF8'));
 perform pg_advisory_xact_lock(hashtextextended('admin-submit:'||v_actor::text||':'||p_request::text,0));
 select s.* into previous from public.order_submissions s where s.actor_id=v_actor and s.request_id=p_request;
 if previous.request_id is not null then
  if previous.fingerprint<>payload then raise exception 'معرف الإرسال استُخدم لبيانات مختلفة'; end if;
  if previous.order_id is null then raise exception 'لم يعد الطلب السابق متاحًا بعد الاستعادة؛ راجع الطلبات'; end if;
  return previous.order_id;
 end if;
 insert into public.order_submissions(actor_id,request_id,fingerprint) values(v_actor,p_request,payload);
 if coalesce(length(btrim(p_customer->>'name')),0) not between 1 and 120
 or coalesce(length(btrim(p_customer->>'phone')),0) not between 7 and 24
 or coalesce(length(btrim(p_customer->>'address')),0) not between 3 and 1000 then raise exception 'أكمل اسم الزبون ورقمه وعنوانه'; end if;
 perform pg_advisory_xact_lock(61371,1); perform pg_advisory_xact_lock(61372,1);
 if p_member is null then
  q:=naturecare_private.quote_direct_order(p_province,p_area,p_items);
  if p_revision is distinct from md5(q::text) then raise exception 'تغيّر السعر أو أجرة التوصيل؛ راجع الملخص وأكد مجددًا'; end if;
 else
  if not exists(select 1 from public.marketer_memberships m join public.marketers k on k.id=m.marketer_id and k.active
   join public.sales_teams t on t.id=m.team_id and t.active where m.id=p_member and m.status='approved') then raise exception 'العضوية غير مفعلة'; end if;
  q:=naturecare_private.quote_order(p_member,p_province,p_area,p_items);
  if p_revision is distinct from (naturecare_private.present_quote(q)->>'revision') then raise exception 'تغيّر السعر أو أجرة التوصيل؛ راجع الملخص وأكد مجددًا'; end if;
 end if;
 select c.id into cap from public.delivery_areas a join public.captains c on c.id=a.captain_id and c.active
 join public.warehouses w on w.id=c.warehouse_id where a.id=p_area for share of a,c;
 reason:=case when cap is null then 'بانتظار ربط كابتن فعال ومستودع للمنطقة' else null end;
 insert into public.orders(customer_name,customer_phone,customer_address,note,marketer_id,governorate,captain_id,status,delivery_fee,
  order_source,membership_id,province_id,area_id,assignment_reason)
 select btrim(p_customer->>'name'),btrim(p_customer->>'phone'),btrim(p_customer->>'address'),nullif(btrim(p_customer->>'note'),''),
  m.marketer_id,p.name,cap,case when cap is null then 'new' else 'assigned' end,(q->>'delivery_fee')::numeric,
  case when p_member is null then 'operations' else 'marketer_app' end,p_member,p_province,p_area,reason
 from public.delivery_provinces p left join public.marketer_memberships m on m.id=p_member where p.id=p_province returning id into oid;
 for it in select value from jsonb_array_elements(q->'items') loop
  insert into public.order_items(order_id,product_id,qty,unit_price,list_price) values(oid,(it->>'product_id')::uuid,(it->>'qty')::int,(it->>'unit_price')::numeric,(it->>'unit_price')::numeric) returning id into line;
  if p_member is not null then perform naturecare_private.fix_line(line,p_member,it); end if;
 end loop;
 update public.orders set items_total=(q->>'items_total')::numeric,list_total=(q->>'items_total')::numeric,total=(q->>'total')::numeric where id=oid;
 insert into public.order_events(order_id,status,note) values(oid,case when cap is null then 'new' else 'assigned' end,
  case when p_member is null then 'أنشأ الإداري الطلب مباشرة' else 'أنشأ الإداري الطلب باسم المسوّقة' end||'. '||coalesce(reason,'أُسند حسب المنطقة'));
 update public.order_submissions set order_id=oid where actor_id=v_actor and request_id=p_request;
 return oid;
end $$;

create function public.commerce_admin_submit_order(p_request uuid,p_revision text,p_member uuid,p_province uuid,p_area uuid,p_customer jsonb,p_items jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
begin
 if p_member is null then raise exception 'اختر المسوّقة'; end if;
 return naturecare_private.create_admin_area_order(p_request,p_revision,p_member,p_province,p_area,p_customer,p_items);
end $$;
create function public.commerce_admin_submit_direct_order(p_request uuid,p_revision text,p_province uuid,p_area uuid,p_customer jsonb,p_items jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
begin
 return naturecare_private.create_admin_area_order(p_request,p_revision,null,p_province,p_area,p_customer,p_items);
end $$;

revoke all on function naturecare_private.quote_direct_order(uuid,uuid,jsonb),naturecare_private.create_admin_area_order(uuid,text,uuid,uuid,uuid,jsonb,jsonb) from public,anon,authenticated,service_role;
revoke all on function public.commerce_admin_quote_order(uuid,uuid,uuid,jsonb),public.commerce_admin_quote_direct_order(uuid,uuid,jsonb),
 public.commerce_admin_submit_order(uuid,text,uuid,uuid,uuid,jsonb,jsonb),public.commerce_admin_submit_direct_order(uuid,text,uuid,uuid,jsonb,jsonb) from public,anon;
grant execute on function public.commerce_admin_quote_order(uuid,uuid,uuid,jsonb),public.commerce_admin_quote_direct_order(uuid,uuid,jsonb),
 public.commerce_admin_submit_order(uuid,text,uuid,uuid,uuid,jsonb,jsonb),public.commerce_admin_submit_direct_order(uuid,text,uuid,uuid,jsonb,jsonb) to authenticated;
notify pgrst,'reload schema';
