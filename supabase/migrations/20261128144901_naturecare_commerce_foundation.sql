-- Additive foundation: existing orders and catalogue stay on the existing workflow.
create schema naturecare_private;
revoke all on schema naturecare_private from public, anon, authenticated;

create table public.delivery_provinces (
 id uuid primary key default gen_random_uuid(), name text not null check (length(btrim(name)) between 1 and 100),
 active boolean not null default true, created_at timestamptz not null default now()
);
create unique index delivery_provinces_name on public.delivery_provinces(lower(btrim(name)));
create table public.delivery_areas (
 id uuid primary key default gen_random_uuid(), province_id uuid not null references public.delivery_provinces(id),
 name text not null check (length(btrim(name)) between 1 and 120), captain_id uuid references public.captains(id),
 delivery_fee numeric(12,2) not null check (delivery_fee between 0 and 9999999999.99), active boolean not null default true,
 created_at timestamptz not null default now()
);
create unique index delivery_areas_name on public.delivery_areas(province_id,lower(btrim(name)));
create index delivery_areas_captain on public.delivery_areas(captain_id);
create table public.product_categories (
 id uuid primary key default gen_random_uuid(), name text not null check (length(btrim(name)) between 1 and 120),
 description text not null default '', image_url text, position integer not null default 0, active boolean not null default true
);
create unique index product_categories_name on public.product_categories(lower(btrim(name)));
alter table public.products add column category_id uuid references public.product_categories(id),
 add column description text not null default '', add column sales_unit text not null default 'قطعة',
 add column marketer_profit_cap numeric(7,2) check (marketer_profit_cap between 0 and 1000),
 add column app_published boolean not null default false;
create index products_category on public.products(category_id);
create table public.product_media (
 id uuid primary key default gen_random_uuid(), product_id uuid not null references public.products(id) on delete cascade,
 kind text not null check (kind in ('image','video','spin360','panorama')),
 url text, frames jsonb not null default '[]', alt text not null default '', position integer not null default 0,
 check ((kind='spin360' and jsonb_typeof(frames)='array' and jsonb_array_length(frames) between 8 and 120 and url is null)
  or (kind<>'spin360' and url is not null and url ~ '^https://[^[:space:]]+$' and frames='[]'::jsonb))
);
create index product_media_product on public.product_media(product_id,position);
create table public.commerce_settings (
 id boolean primary key default true check(id), supervisor_min numeric(7,2) not null check(supervisor_min between 0 and 1000),
 supervisor_max numeric(7,2) not null check(supervisor_max between supervisor_min and 1000),
 updated_at timestamptz not null default now()
);
-- No invented margins, geography, product media or migration of legacy free text.
create table public.sales_teams (
 id uuid primary key default gen_random_uuid(), name text not null check(length(btrim(name)) between 1 and 120),
 join_code text not null unique check(join_code ~ '^[A-Z0-9]{6,24}$'), supervisor_auth_id uuid references auth.users(id) on delete set null,
 default_margin numeric(7,2) not null check(default_margin between 0 and 1000), active boolean not null default true
);
create index sales_teams_supervisor on public.sales_teams(supervisor_auth_id);
create table public.team_product_margins (
 team_id uuid not null references public.sales_teams(id), product_id uuid not null references public.products(id),
 margin numeric(7,2) not null check(margin between 0 and 1000), primary key(team_id,product_id)
);
create index team_product_margins_product on public.team_product_margins(product_id);
create table public.marketer_memberships (
 id uuid primary key default gen_random_uuid(), auth_user_id uuid unique references auth.users(id) on delete set null,
 team_id uuid not null references public.sales_teams(id), name text not null check(length(btrim(name)) between 1 and 120),
 phone text not null check(length(btrim(phone)) between 7 and 24), province_id uuid not null references public.delivery_provinces(id),
 status text not null default 'pending' check(status in ('pending','approved','rejected','suspended')),
 marketer_id uuid unique references public.marketers(id), requested_at timestamptz not null default now(),
 decided_by uuid references auth.users(id) on delete set null, decided_at timestamptz
);
create index marketer_memberships_team on public.marketer_memberships(team_id,status);
create index marketer_memberships_province on public.marketer_memberships(province_id);
create index marketer_memberships_decider on public.marketer_memberships(decided_by);

create table public.commerce_audit_log (
 id bigint generated always as identity primary key, actor_id uuid, entity_kind text not null, entity_id text,
 action text not null check(action in ('INSERT','UPDATE','DELETE')), before_data jsonb, after_data jsonb,
 created_at timestamptz not null default now()
);
create index commerce_audit_recent on public.commerce_audit_log(created_at desc,id desc);
revoke all on sequence public.commerce_audit_log_id_seq from public,anon,authenticated;
create function naturecare_private.audit_commerce_change() returns trigger language plpgsql security definer set search_path='' as $$
declare before_row jsonb; after_row jsonb; row_data jsonb; begin
 before_row:=case when tg_op='INSERT' then null else to_jsonb(old) end;
 after_row:=case when tg_op='DELETE' then null else to_jsonb(new) end;
 if before_row is not distinct from after_row then return new; end if;
 row_data:=coalesce(after_row,before_row);
 insert into public.commerce_audit_log(actor_id,entity_kind,entity_id,action,before_data,after_data)
 values(public.current_business_auth_id(),tg_table_name,coalesce(row_data->>'id',(row_data->>'team_id')||':'||(row_data->>'product_id')),tg_op,before_row,after_row);
 if tg_op='DELETE' then return old; end if; return new;
end $$;
do $$declare t text; begin
 foreach t in array array['delivery_provinces','delivery_areas','product_categories','product_media','products','commerce_settings','sales_teams','team_product_margins','marketer_memberships'] loop
  execute format('create trigger commerce_audit after insert or update or delete on public.%I for each row execute function naturecare_private.audit_commerce_change()',t);
 end loop;
end $$;

-- Server session identity and subscription checks are shared with the operational apps.
create function naturecare_private.sales_actor() returns uuid language sql stable security definer set search_path='' as $$
 select actor from (select public.current_business_auth_id() actor) s where actor is not null
 and not exists(select 1 from public.admins where auth_user_id=actor)
 and not exists(select 1 from public.captains where auth_user_id=actor)
 and not exists(select 1 from public.subscription_owners where user_id=actor)
$$;
create function naturecare_private.member_id() returns uuid language sql stable security definer set search_path='' as $$
 select m.id from public.marketer_memberships m join public.sales_teams t on t.id=m.team_id join public.marketers mk on mk.id=m.marketer_id and mk.active
 where m.auth_user_id=naturecare_private.sales_actor() and m.status='approved' and t.active
 and public.subscription_is_current() and public.owner_runtime_available()
$$;
create function public.commerce_my_access() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce((select jsonb_build_object('membership_id',m.id,'status',m.status,'name',m.name,'team',t.name)
 from public.marketer_memberships m join public.sales_teams t on t.id=m.team_id
 where m.auth_user_id=naturecare_private.sales_actor() and public.subscription_is_current() and public.owner_runtime_available()),'{}'::jsonb)
$$;

-- Only explicit projections are public. No direct grants on team/member pricing or write tables.
do $$declare t text; begin
 foreach t in array array['delivery_provinces','delivery_areas','product_categories','product_media','commerce_settings','sales_teams','team_product_margins','marketer_memberships','commerce_audit_log'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
  execute format('create policy admin_read on public.%I for select to authenticated using ((select public.is_admin()))',t);
  execute format('create policy subscription_required on public.%I as restrictive to authenticated using ((select public.subscription_is_current())) with check ((select public.subscription_is_current()))',t);
  execute format('create policy owner_runtime_required on public.%I as restrictive to authenticated using ((select public.owner_runtime_available())) with check ((select public.owner_runtime_available()))',t);
 end loop;
end $$;

create function public.commerce_admin_data() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 return jsonb_build_object('schema',1,
  'provinces',coalesce((select jsonb_agg(p order by p.name) from public.delivery_provinces p),'[]'::jsonb),
  'areas',coalesce((select jsonb_agg(a order by a.name) from public.delivery_areas a),'[]'::jsonb),
  'categories',coalesce((select jsonb_agg(c order by c.position,c.name) from public.product_categories c),'[]'::jsonb),
  'media',coalesce((select jsonb_agg(m order by m.position,m.id) from public.product_media m),'[]'::jsonb),
  'settings',(select to_jsonb(s) from public.commerce_settings s where id),
  'audit',coalesce((select jsonb_agg(v order by v.id desc) from (select a.id,a.entity_kind,a.action,a.created_at,
    coalesce(a.after_data->>'name',a.before_data->>'name','') entity_name,
    coalesce((select coalesce(nullif(ad.name,''),ad.email) from public.admins ad where ad.auth_user_id=a.actor_id),
      (select mm.name from public.marketer_memberships mm where mm.auth_user_id=a.actor_id),
      (select 'مشرفة '||t.name from public.sales_teams t where t.supervisor_auth_id=a.actor_id limit 1),'النظام') actor_name
    from public.commerce_audit_log a order by a.id desc limit 100) v),'[]'::jsonb),
  'teams',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,'join_code',t.join_code,
   'supervisor_email',u.email,'default_margin',t.default_margin,'active',t.active) order by t.name)
   from public.sales_teams t join auth.users u on u.id=t.supervisor_auth_id),'[]'::jsonb),
  'memberships',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,'phone',m.phone,
   'team_id',m.team_id,'status',m.status,'requested_at',m.requested_at) order by m.requested_at desc)
   from public.marketer_memberships m),'[]'::jsonb));
end $$;

create function public.commerce_save(p_kind text,p_id uuid,p_data jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare result uuid; actor uuid; settings public.commerce_settings; m jsonb; position int:=0; k text; frames jsonb;
begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 if jsonb_typeof(p_data) is distinct from 'object' then raise exception 'بيانات غير صالحة'; end if;
 -- Serialize configuration writes; FK validation and full media replacement are atomic.
 perform pg_advisory_xact_lock(61372,1);
 result:=coalesce(p_id,gen_random_uuid());
 if p_kind='province' then
  insert into public.delivery_provinces(id,name,active) values(result,btrim(p_data->>'name'),coalesce((p_data->>'active')::boolean,true))
  on conflict(id) do update set name=excluded.name,active=excluded.active;
 elsif p_kind='area' then
  if not exists(select 1 from public.delivery_provinces where id=(p_data->>'province_id')::uuid) then raise exception 'اختر محافظة صحيحة'; end if;
  if nullif(p_data->>'captain_id','') is not null and not exists(select 1 from public.captains c join public.warehouses w on w.id=c.warehouse_id
   where c.id=(p_data->>'captain_id')::uuid and c.active) then raise exception 'اختر كابتنًا فعالًا مرتبطًا بمستودع'; end if;
  insert into public.delivery_areas(id,province_id,name,captain_id,delivery_fee,active)
  values(result,(p_data->>'province_id')::uuid,btrim(p_data->>'name'),nullif(p_data->>'captain_id','')::uuid,(p_data->>'delivery_fee')::numeric,coalesce((p_data->>'active')::boolean,true))
  on conflict(id) do update set province_id=excluded.province_id,name=excluded.name,captain_id=excluded.captain_id,delivery_fee=excluded.delivery_fee,active=excluded.active;
 elsif p_kind='category' then
  if nullif(p_data->>'image_url','') is not null and p_data->>'image_url' !~ '^https://[^[:space:]]+$' then raise exception 'رابط الصورة يجب أن يبدأ بـ HTTPS'; end if;
  insert into public.product_categories(id,name,description,image_url,position,active)
  values(result,btrim(p_data->>'name'),coalesce(p_data->>'description',''),nullif(p_data->>'image_url',''),coalesce((p_data->>'position')::int,0),coalesce((p_data->>'active')::boolean,true))
  on conflict(id) do update set name=excluded.name,description=excluded.description,image_url=excluded.image_url,position=excluded.position,active=excluded.active;
 elsif p_kind='limits' then
  insert into public.commerce_settings(id,supervisor_min,supervisor_max) values(true,(p_data->>'min')::numeric,(p_data->>'max')::numeric)
  on conflict(id) do update set supervisor_min=excluded.supervisor_min,supervisor_max=excluded.supervisor_max,updated_at=now();
  -- Existing overrides remain visible; an out-of-range price cannot be used for a new order.
 elsif p_kind='team' then
  select * into settings from public.commerce_settings where id;
  if settings.id is null or not ((p_data->>'default_margin')::numeric between settings.supervisor_min and settings.supervisor_max) then raise exception 'حدد نسبة الفريق ضمن حدود ربح المشرفة'; end if;
  select id into actor from auth.users where lower(email)=lower(btrim(p_data->>'supervisor_email')) and email_confirmed_at is not null;
  if actor is null then raise exception 'حساب المشرفة غير موجود أو لم يؤكد بريده بعد'; end if;
  if exists(select 1 from public.captains where auth_user_id=actor) or exists(select 1 from public.admins where auth_user_id=actor)
   or exists(select 1 from public.subscription_owners where user_id=actor) then raise exception 'استخدم حساب مشرفة مستقلًا عن الإدارة والكابتن والمالك'; end if;
  insert into public.sales_teams(id,name,join_code,supervisor_auth_id,default_margin,active)
  values(result,btrim(p_data->>'name'),upper(btrim(p_data->>'join_code')),actor,(p_data->>'default_margin')::numeric,coalesce((p_data->>'active')::boolean,true))
  on conflict(id) do update set name=excluded.name,join_code=excluded.join_code,supervisor_auth_id=excluded.supervisor_auth_id,default_margin=excluded.default_margin,active=excluded.active;
 elsif p_kind='product' then
  if p_id is null then raise exception 'احفظ اسم المنتج وسعره أولًا'; end if;
  update public.products set category_id=nullif(p_data->>'category_id','')::uuid,description=coalesce(p_data->>'description',''),
   sales_unit=coalesce(nullif(btrim(p_data->>'sales_unit'),''),'قطعة'),marketer_profit_cap=nullif(p_data->>'profit_cap','')::numeric,
   app_published=coalesce((p_data->>'published')::boolean,false) where id=p_id;
  if not found then raise exception 'المنتج غير موجود'; end if;
  if (p_data->>'published')::boolean and (not exists(select 1 from public.products p join public.product_categories c on c.id=p.category_id
    where p.id=p_id and c.active and p.active and p.marketer_profit_cap is not null) or not exists(select 1 from public.commerce_settings)) then
   raise exception 'للنشر: منتج وصنف فعالان وسقف ربح وحدود مشرفة محددة'; end if;
  if jsonb_typeof(p_data->'media') is distinct from 'array' or jsonb_array_length(p_data->'media')>50 then raise exception 'أضف حتى 50 وسيطًا'; end if;
  delete from public.product_media where product_id=p_id;
  for m in select value from jsonb_array_elements(p_data->'media') loop
   k:=m->>'kind'; frames:=coalesce(m->'frames','[]'::jsonb);
   if k='spin360' and exists(select 1 from jsonb_array_elements(frames) f where jsonb_typeof(f)<>'string' or (f#>>'{}') !~ '^https://[^[:space:]]+$') then raise exception 'راجع روابط إطارات 360°'; end if;
   insert into public.product_media(product_id,kind,url,frames,alt,position)
   values(p_id,k,nullif(m->>'url',''),frames,coalesce(m->>'alt',''),position); position:=position+1;
  end loop;
 else raise exception 'نوع إعداد غير معروف'; end if;
 return result;
end $$;

create function public.commerce_join_team(p_code text,p_name text,p_phone text,p_province uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare actor uuid:=naturecare_private.sales_actor(); team uuid; result uuid;
begin
 if actor is null or not public.subscription_is_current() or not public.owner_runtime_available() then raise exception 'سجل الدخول أولًا'; end if;
 if exists(select 1 from public.admins where auth_user_id=actor) or exists(select 1 from public.captains where auth_user_id=actor)
 or exists(select 1 from public.subscription_owners where user_id=actor) then raise exception 'استخدم حساب المسوّقة المستقل'; end if;
 select id into team from public.sales_teams where join_code=upper(btrim(p_code)) and active for share;
 if team is null then raise exception 'كود الفريق غير صالح'; end if;
 if not exists(select 1 from public.delivery_provinces where id=p_province and active) then raise exception 'المحافظة غير متاحة'; end if;
 insert into public.marketer_memberships(auth_user_id,team_id,name,phone,province_id)
 values(actor,team,btrim(p_name),btrim(p_phone),p_province) returning id into result;
 return result;
end $$;
create function public.commerce_decide_member(p_member uuid,p_approve boolean) returns void
language plpgsql security definer set search_path='' as $$
declare m public.marketer_memberships; actor uuid:=naturecare_private.sales_actor(); mid uuid;
begin
 select mm.* into m from public.marketer_memberships mm join public.sales_teams t on t.id=mm.team_id
 where mm.id=p_member and t.supervisor_auth_id=actor and t.active for update of mm;
 if m.id is null or not public.subscription_is_current() or not public.owner_runtime_available() then raise exception 'غير مسموح'; end if;
 if m.status<>'pending' then raise exception 'تمت معالجة الطلب سابقًا'; end if;
 if p_approve is null then raise exception 'اختر القرار'; end if;
 if p_approve then
  insert into public.marketers(name,phone,governorate) select m.name,m.phone,p.name from public.delivery_provinces p where p.id=m.province_id returning id into mid;
 end if;
 update public.marketer_memberships set status=case when p_approve then 'approved' else 'rejected' end,
 marketer_id=mid,decided_by=actor,decided_at=now() where id=m.id;
end $$;
create function public.commerce_set_margins(p_team uuid,p_products uuid[],p_margin numeric) returns void
language plpgsql security definer set search_path='' as $$
declare limits public.commerce_settings;
begin
 if not public.subscription_is_current() or not public.owner_runtime_available() or not exists(select 1 from public.sales_teams
 where id=p_team and active and supervisor_auth_id=naturecare_private.sales_actor()) then raise exception 'غير مسموح'; end if;
 perform pg_advisory_xact_lock(61372,1);
 select * into limits from public.commerce_settings where id;
 if p_margin is null or not (p_margin between limits.supervisor_min and limits.supervisor_max) or limits.id is null then raise exception 'النسبة خارج حدود ربح المشرفة'; end if;
 if p_products is null then
  update public.sales_teams set default_margin=p_margin where id=p_team;
  delete from public.team_product_margins where team_id=p_team;
 else
  if cardinality(p_products)=0 or cardinality(p_products)>1000 then raise exception 'اختر منتجات صحيحة'; end if;
  insert into public.team_product_margins(team_id,product_id,margin) select p_team,p,p_margin from (select distinct unnest(p_products) p) s
  on conflict(team_id,product_id) do update set margin=excluded.margin;
 end if;
end $$;

-- Safe projections for approved marketers; purchase cost and administrator price are never exposed.
create function public.commerce_catalog() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare member uuid:=naturecare_private.member_id(); team uuid;
begin
 if member is null then raise exception 'يتطلب موافقة المشرفة وعضوية فعالة'; end if;
 select team_id into team from public.marketer_memberships where id=member;
 return jsonb_build_object('schema',1,'categories',coalesce((select jsonb_agg(c order by c.position,c.name) from public.product_categories c where c.active),'[]'::jsonb),
 'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'category_id',p.category_id,'description',p.description,'unit',p.sales_unit,
 'price',round(p.price*(1+coalesce(m.margin,t.default_margin)/100),2),'profit_cap',p.marketer_profit_cap,
 'max_profit',trunc(round(p.price*(1+coalesce(m.margin,t.default_margin)/100),2)*p.marketer_profit_cap/100,2),
 'media',coalesce((select jsonb_agg(jsonb_build_object('kind',v.kind,'url',v.url,'frames',v.frames,'alt',v.alt) order by v.position,v.id) from public.product_media v where v.product_id=p.id),'[]'::jsonb)))
 from public.products p join public.product_categories c on c.id=p.category_id and c.active
 join public.sales_teams t on t.id=team join public.commerce_settings s on s.id
 left join public.team_product_margins m on m.team_id=team and m.product_id=p.id
 where p.active and p.app_published and p.marketer_profit_cap is not null and coalesce(m.margin,t.default_margin) between s.supervisor_min and s.supervisor_max),'[]'::jsonb),
 'provinces',coalesce((select jsonb_agg(p order by p.name) from public.delivery_provinces p where p.active),'[]'::jsonb),
 'areas',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'province_id',a.province_id,'delivery_fee',a.delivery_fee) order by a.name)
 from public.delivery_areas a join public.delivery_provinces p on p.id=a.province_id and p.active where a.active),'[]'::jsonb));
end $$;

-- Avoid unrestricted default EXECUTE on SECURITY DEFINER RPCs.
revoke all on all functions in schema naturecare_private from public,anon,authenticated;
revoke all on function public.commerce_admin_data(),public.commerce_save(text,uuid,jsonb),public.commerce_my_access(),
 public.commerce_join_team(text,text,text,uuid),public.commerce_decide_member(uuid,boolean),public.commerce_set_margins(uuid,uuid[],numeric),public.commerce_catalog() from public,anon;
grant execute on function public.commerce_admin_data(),public.commerce_save(text,uuid,jsonb),public.commerce_my_access(),
 public.commerce_join_team(text,text,text,uuid),public.commerce_decide_member(uuid,boolean),public.commerce_set_margins(uuid,uuid[],numeric),public.commerce_catalog() to authenticated;
notify pgrst,'reload schema';
