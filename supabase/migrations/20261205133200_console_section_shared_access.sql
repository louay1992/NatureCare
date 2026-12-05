begin;

insert into naturecare_private.console_rpc_access(rpc,section,write_required)
select rpc,section,rpc='peer_transfer_action'
from unnest(array['peer_transfer_page','peer_transfer_details','peer_transfer_analytics','peer_transfer_export',
 'peer_transfer_settings','peer_transfer_captain_policy','peer_proof_list','peer_transfer_action']) rpc
cross join unnest(array['peer-stock','peer-cash']) section;
insert into naturecare_private.console_rpc_access values ('admin_audit','activity',false);

create function naturecare_private.console_scoped() returns boolean
language sql stable security definer set search_path='' as $$
 select exists (select 1 from public.admins a where a.auth_user_id=public.current_business_auth_id()
  and naturecare_private.console_valid_grants(a.perms))
$$;

create function naturecare_private.console_peer_filters(p_filters jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare stock boolean := public.console_can_access('peer-stock'); cash boolean := public.console_can_access('peer-cash');
 kind text := p_filters->>'kind';
begin
 if not naturecare_private.console_scoped() then return p_filters; end if;
 if jsonb_typeof(p_filters) is distinct from 'object' then raise sqlstate 'PT400' using message='الفلاتر غير صالحة'; end if;
 if (not stock and not cash) or (kind='stock' and not stock) or (kind='cash' and not cash) then
  raise sqlstate 'PT403' using message='نوع العملية خارج صلاحيات الحساب';
 end if;
 if stock and cash then return p_filters; end if;
 return p_filters || jsonb_build_object('kind',case when stock then 'stock' else 'cash' end);
end $$;

create function naturecare_private.console_peer_guard(p_id uuid,p_write boolean) returns void
language plpgsql stable security definer set search_path='' as $$
begin
 if naturecare_private.console_scoped() and not exists(
  select 1 from naturecare_private.peer_transfers t
  where t.id=p_id and public.console_can_access('peer-' || t.kind,p_write)
 ) then raise sqlstate 'PT403' using message='العملية خارج صلاحيات الحساب'; end if;
end $$;

-- Existing peer RPCs also serve captains. Enforce the stock/cash boundary only
-- for scoped console accounts and keep the original captain logic intact.
alter function public.peer_transfer_page(jsonb,integer) set schema naturecare_private;
revoke all on function naturecare_private.peer_transfer_page(jsonb,integer) from public,anon,authenticated;
create function public.peer_transfer_page(p_filters jsonb default '{}',p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 return naturecare_private.peer_transfer_page(naturecare_private.console_peer_filters(p_filters),p_offset);
end $$;
revoke all on function public.peer_transfer_page(jsonb,integer) from public,anon;
grant execute on function public.peer_transfer_page(jsonb,integer) to authenticated;

alter function public.peer_transfer_analytics(jsonb) set schema naturecare_private;
revoke all on function naturecare_private.peer_transfer_analytics(jsonb) from public,anon,authenticated;
create function public.peer_transfer_analytics(p_filters jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 return naturecare_private.peer_transfer_analytics(naturecare_private.console_peer_filters(p_filters));
end $$;
revoke all on function public.peer_transfer_analytics(jsonb) from public,anon;
grant execute on function public.peer_transfer_analytics(jsonb) to authenticated;

alter function public.peer_transfer_export(jsonb) set schema naturecare_private;
revoke all on function naturecare_private.peer_transfer_export(jsonb) from public,anon,authenticated;
create function public.peer_transfer_export(p_filters jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 return naturecare_private.peer_transfer_export(naturecare_private.console_peer_filters(p_filters));
end $$;
revoke all on function public.peer_transfer_export(jsonb) from public,anon;
grant execute on function public.peer_transfer_export(jsonb) to authenticated;

alter function public.peer_transfer_details(uuid) set schema naturecare_private;
revoke all on function naturecare_private.peer_transfer_details(uuid) from public,anon,authenticated;
create function public.peer_transfer_details(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 perform naturecare_private.console_peer_guard(p_id,false);
 return naturecare_private.peer_transfer_details(p_id);
end $$;
revoke all on function public.peer_transfer_details(uuid) from public,anon;
grant execute on function public.peer_transfer_details(uuid) to authenticated;

alter function public.peer_proof_list(uuid) set schema naturecare_private;
revoke all on function naturecare_private.peer_proof_list(uuid) from public,anon,authenticated;
create function public.peer_proof_list(p_transfer uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 perform naturecare_private.console_peer_guard(p_transfer,false);
 return naturecare_private.peer_proof_list(p_transfer);
end $$;
revoke all on function public.peer_proof_list(uuid) from public,anon;
grant execute on function public.peer_proof_list(uuid) to authenticated;

alter function public.peer_transfer_action(uuid,uuid,integer,text,jsonb) set schema naturecare_private;
revoke all on function naturecare_private.peer_transfer_action(uuid,uuid,integer,text,jsonb) from public,anon,authenticated;
create function public.peer_transfer_action(p_id uuid,p_request uuid,p_revision integer,p_action text,p_payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 perform naturecare_private.console_peer_guard(p_id,true);
 return naturecare_private.peer_transfer_action(p_id,p_request,p_revision,p_action,p_payload);
end $$;
revoke all on function public.peer_transfer_action(uuid,uuid,integer,text,jsonb) from public,anon;
grant execute on function public.peer_transfer_action(uuid,uuid,integer,text,jsonb) to authenticated;

alter function public.peer_transfer_settings(jsonb) set schema naturecare_private;
revoke all on function naturecare_private.peer_transfer_settings(jsonb) from public,anon,authenticated;
create function public.peer_transfer_settings(p_settings jsonb default null) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if p_settings is not null and naturecare_private.console_scoped() and not (
  public.console_can_access('peer-stock',true) and public.console_can_access('peer-cash',true)
 ) then raise sqlstate 'PT403' using message='تتطلب القواعد المشتركة صلاحية التعديل في قسمي المناقلات والتحويلات'; end if;
 return naturecare_private.peer_transfer_settings(p_settings);
end $$;
revoke all on function public.peer_transfer_settings(jsonb) from public,anon;
grant execute on function public.peer_transfer_settings(jsonb) to authenticated;

alter function public.peer_transfer_captain_policy(uuid,jsonb) set schema naturecare_private;
revoke all on function naturecare_private.peer_transfer_captain_policy(uuid,jsonb) from public,anon,authenticated;
create function public.peer_transfer_captain_policy(p_captain uuid default null,p_policy jsonb default null) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if p_policy is not null and naturecare_private.console_scoped() and not (
  public.console_can_access('peer-stock',true) and public.console_can_access('peer-cash',true)
 ) then raise sqlstate 'PT403' using message='تتطلب القواعد المشتركة صلاحية التعديل في قسمي المناقلات والتحويلات'; end if;
 return naturecare_private.peer_transfer_captain_policy(p_captain,p_policy);
end $$;
revoke all on function public.peer_transfer_captain_policy(uuid,jsonb) from public,anon;
grant execute on function public.peer_transfer_captain_policy(uuid,jsonb) to authenticated;

create or replace function naturecare_private.ads_can_operate() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.has_perm('ads_operations') or public.console_can_access('ad-funding',true)
$$;

create or replace function naturecare_private.ads_can_finance() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.has_perm('ads_finance') or public.console_can_access('ad-funding',true)
$$;

create or replace function public.ads_admin_workspace() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare operation boolean := naturecare_private.ads_can_operate();
  finance boolean := naturecare_private.ads_can_finance(); config boolean := naturecare_private.ads_can_configure();
  read_section boolean := public.console_can_access('ad-funding');
  view_operation boolean := operation or read_section;
  view_finance boolean := finance or read_section;
begin
  if not (view_operation or view_finance or config) then raise exception 'غير مسموح'; end if;
  return jsonb_build_object('enabled', naturecare_private.ads_is_enabled(), 'can_operate', operation,
    'can_finance', finance, 'can_settings', config, 'can_reconcile_overrun', finance and config,
    'settings', naturecare_private.ads_settings_json(),
    'pages', coalesce((select jsonb_agg(case when view_operation then to_jsonb(p) || jsonb_build_object('owner_name',
      naturecare_private.person_name(p.owner_id)) else jsonb_build_object('id', p.id, 'label', p.label,
        'platform', p.platform, 'status', p.status) end order by p.updated_at desc, p.id)
      from naturecare_private.ads_pages p where view_operation or (view_finance and exists (
        select 1 from naturecare_private.ads_campaigns c where c.page_id = p.id and c.accepted_quote_id is not null
      ))), '[]'::jsonb),
    'campaigns', coalesce((select jsonb_agg(case when view_operation then naturecare_private.ads_campaign_json(c.id)
      else (naturecare_private.ads_campaign_json(c.id) - array['creative_url','body','headline','destination','region',
        'audience','product_id','tracking_code','events','note']) #- '{quote,note}' end
      order by c.updated_at desc, c.id) from naturecare_private.ads_campaigns c
      where c.submitted_at is not null and (view_operation or (view_finance and c.accepted_quote_id is not null))), '[]'::jsonb));
end $$;

create or replace function public.ads_creative_storage_access(p_name text, p_write boolean)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select case
    when public.current_business_auth_id() is null or p_name is null or p_name !~
      '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|mp4|mov)$'
      then false
    when p_write then
      naturecare_private.ads_is_enabled()
      and naturecare_private.ads_member_role(public.current_business_auth_id()) is not null
      and split_part(p_name, '/', 1) = public.current_business_auth_id()::text
    when split_part(p_name, '/', 1) = public.current_business_auth_id()::text then
      naturecare_private.ads_member_role(public.current_business_auth_id()) is not null
    else (naturecare_private.ads_can_operate() or public.console_can_access('ad-funding')) and exists (
      select 1
      from naturecare_private.ads_campaigns c
      where c.creative_url = 'ads-creatives/' || p_name
        and c.submitted_at is not null
    )
  end
$$;

create or replace function public.peer_proof_storage_access(p_path text,p_write boolean default false) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from naturecare_private.peer_proofs p where p.object_name=p_path
  and (naturecare_private.peer_proof_member(p.transfer_id) or (not p_write and exists(
   select 1 from naturecare_private.peer_transfers t where t.id=p.transfer_id
   and public.console_can_access('peer-' || t.kind,false)
  )))
  and case when p_write then p.actor_id=public.current_business_auth_id() and p.confirmed_at is null and p.created_at>now()-interval '24 hours'
   else p.confirmed_at is not null or p.actor_id=public.current_business_auth_id() end)
$$;


create function naturecare_private.console_audit_section(p_kind text) returns text
language sql immutable set search_path='' as $$
 select case
  when p_kind in ('delivery_provinces','delivery_areas') then 'coverage'
  when p_kind in ('product_categories','product_media','products','product_collections','product_collection_items','product_relations') then 'catalogue'
  when p_kind in ('sales_teams','team_product_margins','marketer_memberships') then 'teams'
  when p_kind in ('commerce_settings','app_brand_logos') then 'settings'
  when p_kind in ('order_marketer','order_captain') then 'orders'
  when p_kind in ('user_captain','user_marketer','user_supervisor','user_manager','user_deputy') then 'staff'
 end
$$;

create or replace function public.admin_audit(p_filters jsonb default '{}'::jsonb, p_limit integer default 50, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare f jsonb := coalesce(p_filters, '{}'::jsonb); pat text := naturecare_private.like_pattern(f ->> 'search');
  lim integer := least(greatest(coalesce(p_limit, 50), 1), 100); off integer := greatest(coalesce(p_offset, 0), 0); total bigint; rows jsonb;
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  if nullif(f ->> 'from', '') is not null and f ->> 'from' !~ '^\d{4}-\d{2}-\d{2}$' or nullif(f ->> 'to', '') is not null and f ->> 'to' !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'تاريخ غير صالح'; end if;
  with named as (
    select a.*, coalesce(a.after_data ->> 'name', a.before_data ->> 'name', a.after_data ->> 'customer_name', '') entity_name,
      coalesce((select coalesce(nullif(ad.name, ''), ad.email) from public.admins ad where ad.auth_user_id = a.actor_id),
        case when a.actor_id is null then 'النظام' else naturecare_private.person_name(a.actor_id) end) actor_name
    from public.commerce_audit_log a
    where (not naturecare_private.console_scoped() or
      public.console_can_access(naturecare_private.console_audit_section(a.entity_kind)))
      and (nullif(f ->> 'kind', '') is null or a.entity_kind = f ->> 'kind')
      and (nullif(f ->> 'action', '') is null or a.action = f ->> 'action')
      and (nullif(f ->> 'from', '') is null or (a.created_at at time zone 'Asia/Damascus')::date >= (f ->> 'from')::date)
      and (nullif(f ->> 'to', '') is null or (a.created_at at time zone 'Asia/Damascus')::date <= (f ->> 'to')::date)),
  matched as (select * from named n where pat is null or lower(n.entity_name) like pat or lower(n.actor_name) like pat)
  select (select count(*) from matched),
    coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.entity_kind, 'action', m.action, 'at', m.created_at, 'name', m.entity_name, 'actor', m.actor_name,
      'fields', case when m.action = 'UPDATE' then (select coalesce(jsonb_agg(k order by k), '[]'::jsonb) from jsonb_object_keys(m.after_data) k
        where k not in ('updated_at', 'status_at') and m.before_data -> k is distinct from m.after_data -> k) else '[]'::jsonb end) order by m.created_at desc, m.id desc)
      from (select * from matched order by created_at desc, id desc limit lim offset off) m), '[]'::jsonb)
  into total, rows;
  return jsonb_build_object('total', total, 'offset', off, 'limit', lim, 'rows', rows,
    'kinds', coalesce((select jsonb_agg(k order by k) from (select distinct entity_kind k from public.commerce_audit_log a where
      not naturecare_private.console_scoped() or public.console_can_access(naturecare_private.console_audit_section(a.entity_kind))) x), '[]'::jsonb));
end $$;


revoke all on function naturecare_private.console_scoped(),naturecare_private.console_peer_filters(jsonb),
 naturecare_private.console_peer_guard(uuid,boolean),naturecare_private.console_audit_section(text)
 from public,anon,authenticated;

create or replace function naturecare_private.activate_staff() returns trigger language plpgsql security definer set search_path='' as $$
declare ticket uuid:=(new.raw_app_meta_data->>'nc_staff_request')::uuid; r naturecare_private.staff_requests;
 d jsonb; role_name text; province uuid; team uuid; captain uuid; areas uuid[]; changed int; previous text;
begin
 if ticket is null then return new; end if;
 delete from naturecare_private.staff_requests where id=ticket and expires_at>now() returning * into r;
 if not found then raise exception 'انتهت مهلة الطلب'; end if;
 perform pg_advisory_xact_lock(61372,1);
 d:=r.details; role_name:=d->>'role'; province:=(d->>'province')::uuid; team:=(d->>'team')::uuid;
 if new.raw_app_meta_data->>'sales_role' is distinct from role_name or new.email is distinct from ((d->>'phone')||case when role_name='captain' then '@captain.local' else '@sales.naturecare.local' end)
 or not (
  exists(select 1 from public.admins where auth_user_id=r.actor and perms is null)
  or (
   public.subscription_is_current()
   and exists(select 1 from owner_private.runtime_state where id and not maintenance)
   and (
    exists(select 1 from public.subscription_owners where user_id=r.actor and active)
    or exists(select 1 from public.admins where auth_user_id=r.actor and 'console:staff:write'=any(perms))
   )
  )
 )
 then raise exception 'تعذر مطابقة طلب الحساب'; end if;
 if role_name in ('marketer','captain','supervisor') and not exists(select 1 from public.delivery_provinces where id=province and active for share)
 then raise exception 'المحافظة غير متاحة'; end if;
 insert into naturecare_private.staff_accounts values(new.id,ticket,r.actor,role_name,d->>'name',d->>'phone',province);
 if role_name='captain' then
  insert into public.captains(name,phone,email,auth_user_id,warehouse_id)
  values(d->>'name',d->>'phone',new.email,new.id,(d->>'warehouse')::uuid) returning id into captain;
  select array_agg(val::uuid) into areas from jsonb_array_elements_text(d->'areas') val;
  update public.delivery_areas set captain_id=captain where id=any(areas) and active and province_id=province and captain_id is not distinct from ((d->'previous_areas')->>id::text)::uuid;
  get diagnostics changed=row_count;
  if changed<>cardinality(areas) or changed=0 then raise exception 'تغير إسناد المناطق، حدّث القائمة'; end if;
 elsif role_name='supervisor' then
  if not exists(select 1 from public.commerce_settings where (d->>'margin')::numeric between supervisor_min and supervisor_max)
  then raise exception 'تغيرت حدود النسبة'; end if;
  if team is null then
   if not exists(select 1 from naturecare_private.team_leaders where id=(d->>'manager')::uuid and role='manager')
   or (d->>'deputy' is not null and not exists(select 1 from naturecare_private.team_leaders where id=(d->>'deputy')::uuid and role='deputy'))
   then raise exception 'تغيرت حسابات إدارة الفريق'; end if;
   insert into public.sales_teams(name,join_code,supervisor_auth_id,default_margin,manager_id,deputy_id)
   values(d->>'team_name',d->>'team_code',new.id,(d->>'margin')::numeric,(d->>'manager')::uuid,(d->>'deputy')::uuid);
  else
   select u.email into previous from public.sales_teams t left join auth.users u on u.id=t.supervisor_auth_id where t.id=team and t.active for update of t;
   if not found or previous is distinct from d->>'previous' then raise exception 'تغيرت مشرفة الفريق'; end if;
   update public.sales_teams set supervisor_auth_id=new.id,default_margin=(d->>'margin')::numeric where id=team;
  end if;
 elsif role_name='marketer' and team is not null then
  if not exists(select 1 from public.sales_teams where id=team and active for share) then raise exception 'الفريق غير متاح'; end if;
  insert into public.marketer_memberships(auth_user_id,team_id,name,phone,province_id)
  values(new.id,team,d->>'name',d->>'phone',province);
 end if;
 return new;
end $$;

create or replace function public.invest_proof_storage_access(p_name text, p_write boolean) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare parts text[] := string_to_array(coalesce(p_name, ''), '/'); me uuid := public.current_business_auth_id();
begin
  if me is null or array_length(parts, 1) is null then return false; end if;
  if parts[1] = 'channel' then
    if array_length(parts, 1) <> 2 or parts[2] = '' then return false; end if;
    if p_write then return public.is_admin() or public.console_can_access('investments',true); end if;
    return public.is_admin() or public.console_can_access('investments') or exists (select 1 from naturecare_private.staff_accounts
      where user_id = me and role in ('marketer','supervisor','manager','deputy'));
  end if;
  if array_length(parts, 1) <> 3 or parts[3] = '' then return false; end if;
  if not p_write and (public.is_admin() or public.console_can_access('investments')) then return true; end if;
  return parts[1] = me::text and exists (select 1 from naturecare_private.invest_deposits d
    where d.id::text = parts[2] and d.user_id = me and d.channel = 'shamcash'
      and (not p_write or d.status in ('awaiting_transfer','needs_info')));
end $$;

do $$ begin
 if to_regclass('storage.objects') is not null then
  execute $policy$create policy nc_console_invoice_files_read on storage.objects for select to authenticated
   using(bucket_id='inventory-invoices' and (select public.console_can_access('invoices')))$policy$;
  execute $policy$create policy nc_console_invoice_files_insert on storage.objects for insert to authenticated
   with check(bucket_id='inventory-invoices' and (select public.console_can_access('invoices',true))
    and (storage.foldername(name))[1]=(select public.current_business_auth_id()::text)
    and (storage.foldername(name))[2] ~ '^[0-9a-f-]{36}$' and storage.filename(name)='document')$policy$;
 end if;
end $$;

notify pgrst,'reload schema';
commit;
