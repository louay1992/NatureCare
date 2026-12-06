begin;

-- A scoped account loads the current section, not the full administration console.
create function public.console_section_data(p_section text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb := '{}'::jsonb; editable boolean;
begin
 if not public.console_can_access(p_section,false) then raise sqlstate 'PT403' using message = 'هذا القسم خارج صلاحيات الحساب'; end if;
 editable := public.console_can_access(p_section,true);
 if p_section in ('orders','coverage','stock','invoices','transfers','finance','settings','staff','teams') then
  result := result || jsonb_build_object(
   'captains',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'active',c.active,'warehouse_id',c.warehouse_id)
     order by c.name) from public.captains c),'[]'::jsonb),
   'warehouses',coalesce((select jsonb_agg(jsonb_build_object('id',w.id,'name',w.name,'is_main',w.is_main,'province_id',w.province_id)
     order by w.name) from public.warehouses w),'[]'::jsonb)
  );
 end if;
 if p_section in ('coverage','settings','stock','orders','staff','teams','transfers','invoices') then
  result := result || jsonb_build_object(
   'provinces',coalesce((select jsonb_agg(to_jsonb(p) order by p.name) from public.delivery_provinces p),'[]'::jsonb),
   'areas',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'province_id',a.province_id,
     'captain_id',a.captain_id,'delivery_fee',a.delivery_fee,'active',a.active) order by a.name)
     from public.delivery_areas a),'[]'::jsonb)
  );
 end if;
 if p_section in ('catalogue','stock','transfers','invoices','goals') or (p_section='orders' and editable) then
  result := result || jsonb_build_object('categories',
   coalesce((select jsonb_agg(to_jsonb(c) order by c.position,c.name) from public.product_categories c),'[]'::jsonb));
 end if;
 if p_section = 'catalogue' then
  result := result || jsonb_build_object('media',
   coalesce((select jsonb_agg(to_jsonb(m) order by m.position,m.id) from public.product_media m),'[]'::jsonb));
 end if;
 if p_section in ('goals','transfers','stock','invoices') or (p_section='orders' and editable) then
  result := result || jsonb_build_object('products',coalesce((
   select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'category_id',p.category_id,'price',p.price,
    'active',p.active,'app_published',p.app_published,'barcode',p.barcode) order by p.name) from public.products p
  ),'[]'::jsonb));
 end if;
 if p_section in ('teams','staff','catalogue','settings') then
  result := result || jsonb_build_object('settings',(
   select case when p_section='settings' then to_jsonb(s) else
    jsonb_build_object('supervisor_min',s.supervisor_min,'supervisor_max',s.supervisor_max) end
   from public.commerce_settings s where s.id
  ));
 end if;
 if p_section in ('teams','goals') or (p_section='orders' and editable) then
  result := result || jsonb_build_object('teams',coalesce((
   select jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,'active',t.active,'join_code',t.join_code) order by t.name)
   from public.sales_teams t
  ),'[]'::jsonb));
 end if;
 if p_section = 'orders' then
  result := result || jsonb_build_object('priceRequests',coalesce((
   select jsonb_agg(to_jsonb(p) order by p.created_at desc) from public.price_requests p where p.status='pending'
  ),'[]'::jsonb));
 end if;
 if p_section = 'finance' then
  result := result || jsonb_build_object(
   'balances',coalesce((select jsonb_agg(to_jsonb(b)) from public.captain_balances b),'[]'::jsonb),
   'payments',coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at desc) from (
      select * from public.captain_payments order by created_at desc limit 100) p),'[]'::jsonb)
  );
 end if;
 return result;
end $$;
revoke all on function public.console_section_data(text) from public,anon;
grant execute on function public.console_section_data(text) to authenticated;

-- One existing write endpoint handles multiple unrelated sections. Validate its kind as
-- well as the request's route before allowing its existing transaction to run.
insert into naturecare_private.console_rpc_access values
 ('commerce_save','coverage',true),('commerce_save','catalogue',true),
 ('commerce_save','teams',true),('commerce_save','settings',true),
 ('invest_admin_settings','investments',false);

create or replace function public.commerce_save(p_kind text,p_id uuid,p_data jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare section text := case p_kind
 when 'province' then 'coverage' when 'area' then 'coverage' when 'category' then 'catalogue'
 when 'product' then 'catalogue' when 'team' then 'teams' when 'limits' then 'settings'
 end;
begin
 if not naturecare_private.console_full_admin() and not public.console_can_access(section,true) then
  raise sqlstate 'PT403' using message = 'غير مسموح بتعديل هذا القسم دون الصلاحية المطلوبة';
 end if;
 if p_kind='area' then return public.save_delivery_area(p_id,p_data); end if;
 return naturecare_private.commerce_save(p_kind,p_id,p_data);
end $$;

alter function public.invest_admin_settings(jsonb) set schema naturecare_private;
revoke all on function naturecare_private.invest_admin_settings(jsonb) from public,anon,authenticated;
create function public.invest_admin_settings(p_settings jsonb default null) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if not public.console_can_access('investments',p_settings is not null) then
  raise sqlstate 'PT403' using message = 'غير مسموح بالوصول إلى إعدادات الاستثمار دون الصلاحية المطلوبة';
 end if;
 return naturecare_private.invest_admin_settings(p_settings);
end $$;
revoke all on function public.invest_admin_settings(jsonb) from public,anon;
grant execute on function public.invest_admin_settings(jsonb) to authenticated;

-- Diagnostics deployments use RLS/Edge checks outside the Data API RPC when authorizing exports.
create or replace function public.diagnostics_permission(p_write boolean default false) returns boolean
language sql stable security definer set search_path='' as $$
 select public.owner_has_strong_session()
  or (naturecare_private.console_full_admin() and exists (
   select 1 from naturecare_private.diagnostics_access a
   where a.user_id=public.current_business_auth_id() and (not p_write or a.can_write)
  ))
  or (not naturecare_private.console_full_admin() and public.console_can_access('diagnostics',p_write))
$$;

-- Direct table actions remain subject to RLS even when the matching menu is available.
do $$
declare pair record;
begin
 for pair in select * from (values
  ('marketer_sales_goals','goals'),('marketer_rewards','points'),('marketer_programme_settings','points'),
  ('marketer_home_cards','catalogue'),('app_brand_logos','settings')
 ) v(tab,section) loop
  execute format('create policy console_scope_read on public.%I for select to authenticated using ((select public.console_can_access(%L,false)))',pair.tab,pair.section);
  execute format('create policy console_scope_insert on public.%I for insert to authenticated with check ((select public.console_can_access(%L,true)))',pair.tab,pair.section);
  execute format('create policy console_scope_update on public.%I for update to authenticated using ((select public.console_can_access(%L,true))) with check ((select public.console_can_access(%L,true)))',pair.tab,pair.section,pair.section);
 end loop;
 if to_regclass('storage.objects') is not null then
  execute $policy$create policy nc_console_catalogue_media_insert on storage.objects for insert to authenticated
   with check (bucket_id='catalogue-media' and (select public.console_can_access('catalogue',true)))$policy$;
 end if;
end $$;

notify pgrst, 'reload schema';
commit;
