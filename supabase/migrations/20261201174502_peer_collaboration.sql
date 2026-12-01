-- Collaboration: request stock without reserving it; provider fulfilment creates the normal pending transfer.
-- Global financial ceilings apply to EACH sender, by currency and Damascus creation day. Per-captain ceilings
-- can restrict them. Pending/disputed and accepted/reversed cash consume the day; a reversal cannot reset it.
begin;
set local lock_timeout='5s';
alter table naturecare_private.peer_settings add column daily_limit numeric(14,2)
 check(daily_limit is null or daily_limit between 0.01 and 9999999999.99);
create table naturecare_private.peer_captain_policies(
 captain_id uuid primary key references public.captains(id) on delete cascade,
 stock_enabled boolean, cash_enabled boolean, max_amount numeric(14,2), daily_limit numeric(14,2),
 revision integer not null default 0, updated_by uuid, updated_at timestamptz not null default clock_timestamp(),
 check(max_amount is null or max_amount between 0.01 and 9999999999.99),
 check(daily_limit is null or daily_limit between 0.01 and 9999999999.99)
);
create table naturecare_private.peer_favourites(
 user_id uuid not null references auth.users(id) on delete cascade,
 captain_id uuid not null references public.captains(id) on delete cascade,
 created_at timestamptz not null default clock_timestamp(),primary key(user_id,captain_id)
);
alter table naturecare_private.peer_captain_policies enable row level security;
alter table naturecare_private.peer_favourites enable row level security;
revoke all on naturecare_private.peer_captain_policies,naturecare_private.peer_favourites from public,anon,authenticated;

create function naturecare_private.peer_pair_eligible(p_from uuid,p_to uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.captains a join public.warehouses w on w.id=a.warehouse_id
  join public.captains b on b.id=p_to and b.active join public.warehouses d on d.id=b.warehouse_id
  join public.delivery_provinces p on p.id=w.province_id and p.active
  where a.id=p_from and a.active and a.id<>b.id and w.id<>d.id and w.province_id=d.province_id)
$$;
create function naturecare_private.peer_enabled(p_captain uuid,p_kind text) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(case when p_kind='cash' then g.cash_enabled and coalesce(c.cash_enabled,true)
  else g.stock_enabled and coalesce(c.stock_enabled,true) end,false)
 from naturecare_private.peer_settings g left join naturecare_private.peer_captain_policies c on c.captain_id=p_captain where g.id
$$;
create function naturecare_private.peer_daily_used(p_captain uuid,p_currency text,p_day date,p_except uuid default null) returns numeric
language sql stable security definer set search_path='' as $$
 select coalesce(sum(t.amount),0) from naturecare_private.peer_transfers t where t.kind='cash' and t.sender_id=p_captain
  and t.currency=p_currency and t.status in('pending','disputed','accepted','reversed') and t.id is distinct from p_except
  and t.created_at>=(p_day::timestamp at time zone 'Asia/Damascus') and t.created_at<((p_day+1)::timestamp at time zone 'Asia/Damascus')
$$;
create function naturecare_private.peer_policy_json(p_captain uuid,p_currency text) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('stock_enabled',naturecare_private.peer_enabled(p_captain,'stock'),
  'cash_enabled',naturecare_private.peer_enabled(p_captain,'cash'),'max_amount',least(g.max_amount,c.max_amount),
  'daily_limit',least(g.daily_limit,c.daily_limit),'daily_used',v.used,
  'daily_remaining',case when least(g.daily_limit,c.daily_limit) is null then null else greatest(0,least(g.daily_limit,c.daily_limit)-v.used) end,
  'day',naturecare_private.today(),'currency',p_currency)
 from naturecare_private.peer_settings g left join naturecare_private.peer_captain_policies c on c.captain_id=p_captain
 cross join lateral(select naturecare_private.peer_daily_used(p_captain,p_currency,naturecare_private.today()) used)v where g.id
$$;

-- The core already locks both captains before INSERT/amount correction. Enforcing here preserves its lock order
-- (transfer advisory -> captains -> transfer -> stock), including callers such as request fulfilment.
create function naturecare_private.peer_policy_guard() returns trigger
language plpgsql security definer set search_path='' as $$
declare g naturecare_private.peer_settings; c naturecare_private.peer_captain_policies; ceiling numeric; daily numeric; used numeric;
begin
 if not naturecare_private.peer_enabled(new.sender_id,new.kind) or not naturecare_private.peer_enabled(new.receiver_id,new.kind) then
  raise exception 'هذه العملية غير مفعلة لأحد الكابتنين؛ راجع صلاحيات العمليات بين الكباتن';end if;
 if new.kind='cash' then
  select * into g from naturecare_private.peer_settings where id;
  select * into c from naturecare_private.peer_captain_policies where captain_id=new.sender_id;
  ceiling:=least(g.max_amount,c.max_amount);daily:=least(g.daily_limit,c.daily_limit);
  if ceiling is not null and new.amount>ceiling then raise exception 'المبلغ يتجاوز سقف العملية لهذا الكابتن';end if;
  used:=naturecare_private.peer_daily_used(new.sender_id,new.currency,(new.created_at at time zone 'Asia/Damascus')::date,new.id);
  if daily is not null and used+new.amount>daily then raise exception 'المبلغ يتجاوز الحد اليومي للكابتن؛ المتبقي % %',greatest(0,daily-used),new.currency;end if;
 end if;return new;
end $$;
create trigger peer_captain_policy_guard before insert or update of amount on naturecare_private.peer_transfers
 for each row execute function naturecare_private.peer_policy_guard();

alter function public.peer_transfer_settings(jsonb) set schema naturecare_private;
alter function naturecare_private.peer_transfer_settings(jsonb) rename to peer_transfer_settings_core;
revoke all on function naturecare_private.peer_transfer_settings_core(jsonb) from public,anon,authenticated;
create function public.peer_transfer_settings(p_settings jsonb default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare response jsonb; value numeric;
begin
 if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل';end if;
 if p_settings is not null and p_settings?'daily_limit' then
  value:=(p_settings->>'daily_limit')::numeric;
  if value is not null and(value not between 0.01 and 9999999999.99 or value<>round(value,2)) then raise exception 'الحد اليومي غير صالح؛ أدخل مبلغاً موجباً بدقتين عشريتين أو اتركه بلا حد';end if;
 end if;
 response:=naturecare_private.peer_transfer_settings_core(p_settings);
 if p_settings is not null and p_settings?'daily_limit' then update naturecare_private.peer_settings set daily_limit=value where id;end if;
 return(select to_jsonb(g)-'id' from naturecare_private.peer_settings g where id);
end $$;
create function public.peer_transfer_captain_policy(p_captain uuid default null,p_policy jsonb default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c naturecare_private.peer_captain_policies; value numeric; field text;
begin
 if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل';end if;
 if p_policy is not null then
  if p_captain is null or jsonb_typeof(p_policy) is distinct from 'object' or not(p_policy?'revision') then raise exception 'بيانات صلاحيات الكابتن غير صالحة';end if;
  perform 1 from public.captains where id=p_captain for update;
  if not found then raise exception 'الكابتن غير موجود';end if;
  select * into c from naturecare_private.peer_captain_policies where captain_id=p_captain for update;
  if(p_policy->>'revision')::integer is distinct from coalesce(c.revision,0) then raise exception 'تغيّرت صلاحيات الكابتن؛ حدّث القائمة وأعد المراجعة';end if;
  foreach field in array array['max_amount','daily_limit'] loop
   if p_policy?field then value:=(p_policy->>field)::numeric;
    if value is not null and(value not between 0.01 and 9999999999.99 or value<>round(value,2)) then raise exception 'حد العملية أو اليوم غير صالح؛ أدخل مبلغاً موجباً بدقتين عشريتين';end if;
   end if;
  end loop;
  insert into naturecare_private.peer_captain_policies(captain_id,stock_enabled,cash_enabled,max_amount,daily_limit,revision,updated_by)
   values(p_captain,case when p_policy?'stock_enabled' then(p_policy->>'stock_enabled')::boolean else c.stock_enabled end,
    case when p_policy?'cash_enabled' then(p_policy->>'cash_enabled')::boolean else c.cash_enabled end,
    case when p_policy?'max_amount' then(p_policy->>'max_amount')::numeric else c.max_amount end,
    case when p_policy?'daily_limit' then(p_policy->>'daily_limit')::numeric else c.daily_limit end,coalesce(c.revision,0)+1,public.current_business_auth_id())
   on conflict(captain_id) do update set stock_enabled=excluded.stock_enabled,cash_enabled=excluded.cash_enabled,max_amount=excluded.max_amount,
    daily_limit=excluded.daily_limit,revision=excluded.revision,updated_by=excluded.updated_by,updated_at=clock_timestamp();
 end if;
 return jsonb_build_object('rows',coalesce((select jsonb_agg(jsonb_build_object('captain_id',a.id,'name',a.name,'province_id',w.province_id,
  'stock_enabled',cp.stock_enabled,'cash_enabled',cp.cash_enabled,'max_amount',cp.max_amount,'daily_limit',cp.daily_limit,'revision',coalesce(cp.revision,0)) order by a.name,a.id)
  from public.captains a left join public.warehouses w on w.id=a.warehouse_id left join naturecare_private.peer_captain_policies cp on cp.captain_id=a.id
  where p_captain is null or a.id=p_captain),'[]'::jsonb),'settings',(select to_jsonb(g)-'id' from naturecare_private.peer_settings g where id));
end $$;
create function public.peer_transfer_preferences(p_captain uuid default null,p_favorite boolean default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=public.my_captain_id(); actor uuid:=public.current_business_auth_id();
begin
 if me is null then raise exception 'غير مسموح';end if;
 if p_captain is not null or p_favorite is not null then
  if p_captain is null or p_favorite is null then raise exception 'اختيار المفضلة غير صالح';end if;
  if p_favorite then
   if not naturecare_private.peer_pair_eligible(me,p_captain) then raise exception 'الكابتن غير متاح في محافظتك';end if;
   insert into naturecare_private.peer_favourites(user_id,captain_id) values(actor,p_captain) on conflict do nothing;
  else delete from naturecare_private.peer_favourites where user_id=actor and captain_id=p_captain;end if;
 end if;
 return jsonb_build_object('favorites',coalesce((select jsonb_agg(captain_id order by captain_id) from naturecare_private.peer_favourites where user_id=actor),'[]'::jsonb));
end $$;

alter function public.peer_transfer_context(text,text) set schema naturecare_private;
alter function naturecare_private.peer_transfer_context(text,text) rename to peer_transfer_context_core;
revoke all on function naturecare_private.peer_transfer_context_core(text,text) from public,anon,authenticated;
create function public.peer_transfer_context(p_kind text default 'cash',p_search text default '') returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare response jsonb; policy jsonb; me uuid:=public.my_captain_id(); actor uuid:=public.current_business_auth_id();
begin
 response:=naturecare_private.peer_transfer_context_core(p_kind,p_search);
 policy:=naturecare_private.peer_policy_json(me,response->>'currency');
 return response||jsonb_build_object('enabled',naturecare_private.peer_enabled(me,p_kind),'policy',policy,
  'max_amount',policy->'max_amount','daily_limit',policy->'daily_limit','daily_used',policy->'daily_used','daily_remaining',policy->'daily_remaining',
  'captains',coalesce((select jsonb_agg(v||jsonb_build_object('favorite',f.yes) order by f.yes desc,v->>'name',v->>'id')
   from jsonb_array_elements(response->'captains')v cross join lateral(select exists(select 1 from naturecare_private.peer_favourites where user_id=actor and captain_id=(v->>'id')::uuid) yes)f
   where naturecare_private.peer_enabled((v->>'id')::uuid,p_kind)),'[]'::jsonb));
end $$;
create function public.peer_transfer_repeat_context(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare me uuid:=public.my_captain_id(); t naturecare_private.peer_transfers; response jsonb; wh uuid;
begin
 select * into t from naturecare_private.peer_transfers where id=p_id;
 if me is null or t.sender_id is distinct from me or t.kind<>'stock' then raise exception 'تكرار المناقلة متاح لمرسلها من حسابه فقط';end if;
 response:=public.peer_transfer_context('stock','');select warehouse_id into wh from public.captains where id=me;
 return response||jsonb_build_object('repeat_receiver_id',case when naturecare_private.peer_pair_eligible(me,t.receiver_id) and naturecare_private.peer_enabled(t.receiver_id,'stock') then t.receiver_id end,
  'products_total',(select count(*) from naturecare_private.peer_items where transfer_id=t.id),
  'products',coalesce((select jsonb_agg(jsonb_build_object('id',i.product_id,'name',coalesce(p.name,i.name),'image',i.image,
   'on_hand',coalesce(s.qty,0),'reserved',r.qty,'available',case when coalesce(p.active,false) then greatest(0,coalesce(s.qty,0)-r.qty) else 0 end,
   'requested_qty',i.qty) order by i.name,i.product_id)
   from naturecare_private.peer_items i left join public.products p on p.id=i.product_id left join public.stock s on s.warehouse_id=wh and s.product_id=i.product_id
   cross join lateral(select coalesce(sum(qty),0) qty from public.stock_reservations where warehouse_id=wh and product_id=i.product_id)r where i.transfer_id=t.id),'[]'::jsonb));
end $$;

-- One filter definition is shared by the live list, its atomic export and analytics.
create function naturecare_private.peer_matching(p_filters jsonb,p_me uuid,p_admin boolean) returns setof naturecare_private.peer_transfers
language sql stable security definer set search_path='' as $$
 select t.* from naturecare_private.peer_transfers t where(p_admin or p_me in(t.sender_id,t.receiver_id))
 and(coalesce(p_filters->>'kind','all')='all' or t.kind=p_filters->>'kind')
 and(nullif(p_filters->>'captain_id','') is null or(p_filters->>'captain_id')::uuid in(t.sender_id,t.receiver_id))
 and(nullif(p_filters->>'province_id','') is null or t.province_id=(p_filters->>'province_id')::uuid)
 and(nullif(p_filters->>'currency','') is null or t.currency=p_filters->>'currency')
 and(coalesce(p_filters->>'direction','all')='all' or(p_filters->>'direction'='incoming' and t.receiver_id=p_me and t.status in('pending','disputed'))
  or(p_filters->>'direction'='outgoing' and t.sender_id=p_me and t.status in('pending','disputed')) or(p_filters->>'direction'='history' and t.status not in('pending','disputed')))
 and(nullif(p_filters->>'from','') is null or t.created_at>=((p_filters->>'from')::date::timestamp at time zone 'Asia/Damascus'))
 and(nullif(p_filters->>'to','') is null or t.created_at<(((p_filters->>'to')::date+1)::timestamp at time zone 'Asia/Damascus'))
 and(coalesce(p_filters->>'search','')='' or position(lower(left(btrim(p_filters->>'search'),120)) in lower(t.sender_name||' '||t.receiver_name||' '||t.transfer_no||' '||case when t.kind='cash' then 'NC-CASH-' else 'NC-STOCK-' end||t.transfer_no))>0)
 and(coalesce(p_filters->>'status','all')='all' or t.status=p_filters->>'status' or(p_filters->>'status'='open' and t.status in('pending','disputed'))
  or(p_filters->>'status'='overdue' and t.status in('pending','disputed') and t.updated_at<now()-make_interval(hours=>(select escalation_hours from naturecare_private.peer_settings where id))))
$$;
create or replace function public.peer_transfer_page(p_filters jsonb default '{}',p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare me uuid:=public.my_captain_id(); admin boolean:=public.is_admin();
begin
 if not admin and me is null then raise exception 'غير مسموح';end if;
 if jsonb_typeof(p_filters) is distinct from 'object' then raise exception 'الفلاتر غير صالحة';end if;
 return(with matching as(select * from naturecare_private.peer_matching(p_filters,me,admin)),
 base as(select * from naturecare_private.peer_matching(p_filters-'status',me,admin)),
 page as(select * from matching order by updated_at desc,id desc offset greatest(0,coalesce(p_offset,0)) limit 50)
 select jsonb_build_object('rows',coalesce((select jsonb_agg(naturecare_private.peer_json(p,me,admin) order by updated_at desc,id desc) from page p),'[]'::jsonb),
  'total',(select count(*) from matching),'attention',(select count(*) from naturecare_private.peer_transfers where receiver_id=me and status in('pending','disputed')),
  'incoming_count',(select count(*) from naturecare_private.peer_transfers where receiver_id=me and status in('pending','disputed')),
  'stats',jsonb_build_object('pending',(select count(*) from base where status='pending'),'disputed',(select count(*) from base where status='disputed'),
   'overdue',(select count(*) from base where status in('pending','disputed') and updated_at<now()-make_interval(hours=>(select escalation_hours from naturecare_private.peer_settings where id))))));
end $$;

-- The stock request and its immutable events are separate from transfer holds and inventory journals.
create table naturecare_private.peer_stock_requests(
 id uuid primary key,request_no bigint generated always as identity unique,
 requester_id uuid references public.captains(id) on delete set null,provider_id uuid references public.captains(id) on delete set null,
 requester_name text not null,provider_name text not null,province_id uuid not null,
 requester_warehouse uuid not null,provider_warehouse uuid not null,
 status text not null check(status in('requested','fulfilled','rejected','cancelled')),revision integer not null check(revision>0),
 note text not null default '' check(length(note)<=500),allocated_transfer_id uuid not null default gen_random_uuid() unique,
 transfer_id uuid unique references naturecare_private.peer_transfers(id),created_at timestamptz not null default clock_timestamp(),updated_at timestamptz not null default clock_timestamp(),
 check(requester_id is null or provider_id is null or requester_id<>provider_id),check((status='fulfilled')=(transfer_id is not null))
);
create index peer_stock_requests_provider on naturecare_private.peer_stock_requests(provider_id,status,updated_at desc);
create index peer_stock_requests_requester on naturecare_private.peer_stock_requests(requester_id,status,updated_at desc);
create table naturecare_private.peer_stock_request_items(
 request_id uuid not null references naturecare_private.peer_stock_requests(id),product_id uuid not null,name text not null,image text,
 qty integer not null check(qty>0),primary key(request_id,product_id)
);
create table naturecare_private.peer_stock_request_events(
 stock_request_id uuid not null references naturecare_private.peer_stock_requests(id),request_id uuid not null,revision integer not null,
 action text not null,payload jsonb not null,actor_id uuid not null,actor_name text not null,result jsonb not null,
 occurred_at timestamptz not null default clock_timestamp(),primary key(stock_request_id,request_id),unique(stock_request_id,revision)
);
do $$declare t text;begin foreach t in array array['peer_stock_requests','peer_stock_request_items','peer_stock_request_events'] loop
 execute format('alter table naturecare_private.%I enable row level security',t);
 execute format('revoke all on naturecare_private.%I from public,anon,authenticated',t);
end loop;end $$;
alter table public.notifications add column peer_stock_request_id uuid references naturecare_private.peer_stock_requests(id);

create function naturecare_private.peer_stock_request_json(r naturecare_private.peer_stock_requests,p_me uuid,p_admin boolean) returns jsonb
language sql stable security definer set search_path='' as $$
 select(to_jsonb(r)-'allocated_transfer_id')||jsonb_build_object('reference','NC-REQ-'||r.request_no,
  'me_role',case when p_admin then 'admin' when p_me=r.provider_id then 'provider' else 'requester' end,
  'item_count',(select count(*) from naturecare_private.peer_stock_request_items where request_id=r.id),
  'units',(select coalesce(sum(qty),0) from naturecare_private.peer_stock_request_items where request_id=r.id),
  'actions',to_jsonb(array_remove(array[
   case when p_me=r.requester_id and r.status='requested' then 'cancel' end,
   case when p_me=r.provider_id and r.status='requested' then 'reject' end,
   case when p_me=r.provider_id and r.status='requested' and naturecare_private.peer_enabled(r.provider_id,'stock') and naturecare_private.peer_enabled(r.requester_id,'stock') then 'fulfill' end
  ]::text[],null)))
$$;
create function public.peer_stock_request_context(p_provider uuid default null,p_search text default '') returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare me uuid:=public.my_captain_id(); actor uuid:=public.current_business_auth_id(); context jsonb; query text:=left(btrim(coalesce(p_search,'')),120);
begin
 if me is null then raise exception 'غير مسموح';end if;
 if p_provider is not null and not naturecare_private.peer_pair_eligible(me,p_provider) then raise exception 'الكابتن غير متاح في محافظتك';end if;
 context:=public.peer_transfer_context('stock',case when p_provider is null then p_search else '' end);
 return jsonb_build_object('enabled',naturecare_private.peer_enabled(me,'stock'),'me',context->'me','providers',context->'captains',
  'products_total',(select count(*) from public.products p where p.active and(query='' or position(lower(query) in lower(p.name))>0)),
  'products',coalesce((select jsonb_agg(v.doc order by v.name,v.id) from(select p.id,p.name,jsonb_build_object('id',p.id,'name',p.name,
    'image',(select coalesce(m.thumb_url,m.url) from public.product_media m where m.product_id=p.id and m.kind='image' order by (m.role='card') desc,m.position,m.id limit 1)) doc
   from public.products p where p.active and(query='' or position(lower(query) in lower(p.name))>0) order by p.name,p.id limit 50)v),'[]'::jsonb));
end $$;
create function public.peer_stock_request_page(p_filters jsonb default '{}',p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare me uuid:=public.my_captain_id(); admin boolean:=public.is_admin(); query text:=left(btrim(coalesce(p_filters->>'search','')),120);
begin
 if not admin and me is null then raise exception 'غير مسموح';end if;
 if jsonb_typeof(p_filters) is distinct from 'object' then raise exception 'الفلاتر غير صالحة';end if;
 return(with matching as(select r.* from naturecare_private.peer_stock_requests r where(admin or me in(r.requester_id,r.provider_id))
  and(coalesce(p_filters->>'status','all')='all' or r.status=p_filters->>'status' or(p_filters->>'status'='open' and r.status='requested'))
  and(nullif(p_filters->>'captain_id','') is null or(p_filters->>'captain_id')::uuid in(r.requester_id,r.provider_id))
  and(nullif(p_filters->>'province_id','') is null or r.province_id=(p_filters->>'province_id')::uuid)
  and(coalesce(p_filters->>'direction','all')='all' or(p_filters->>'direction'='incoming' and r.provider_id=me) or(p_filters->>'direction'='outgoing' and r.requester_id=me) or(p_filters->>'direction'='history' and r.status<>'requested'))
  and(nullif(p_filters->>'from','') is null or r.created_at>=((p_filters->>'from')::date::timestamp at time zone 'Asia/Damascus'))
  and(nullif(p_filters->>'to','') is null or r.created_at<(((p_filters->>'to')::date+1)::timestamp at time zone 'Asia/Damascus'))
  and(query='' or position(lower(query) in lower(r.requester_name||' '||r.provider_name||' NC-REQ-'||r.request_no))>0)),
 page as(select * from matching order by updated_at desc,id desc offset greatest(0,coalesce(p_offset,0)) limit 50)
 select jsonb_build_object('rows',coalesce((select jsonb_agg(naturecare_private.peer_stock_request_json(p,me,admin) order by updated_at desc,id desc) from page p),'[]'::jsonb),
  'total',(select count(*) from matching),'incoming_count',(select count(*) from naturecare_private.peer_stock_requests where provider_id=me and status='requested')));
end $$;
create function public.peer_stock_request_details(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare r naturecare_private.peer_stock_requests; me uuid:=public.my_captain_id(); admin boolean:=public.is_admin();
begin
 select * into r from naturecare_private.peer_stock_requests where id=p_id;
 if r.id is null or(not admin and not coalesce(me in(r.requester_id,r.provider_id),false)) then raise exception 'طلب البضاعة غير متاح لهذا الحساب';end if;
 return naturecare_private.peer_stock_request_json(r,me,admin)||jsonb_build_object(
  'items',coalesce((select jsonb_agg((to_jsonb(i)-'request_id')||case when me=r.provider_id or admin then
    jsonb_build_object('on_hand',coalesce(s.qty,0),'reserved',v.qty,'available',greatest(0,coalesce(s.qty,0)-v.qty)) else '{}'::jsonb end order by i.name,i.product_id)
   from naturecare_private.peer_stock_request_items i left join public.captains c on c.id=r.provider_id left join public.stock s on s.warehouse_id=c.warehouse_id and s.product_id=i.product_id
   cross join lateral(select coalesce(sum(qty),0) qty from public.stock_reservations where warehouse_id=c.warehouse_id and product_id=i.product_id)v where i.request_id=r.id),'[]'::jsonb),
  'events',coalesce((select jsonb_agg(jsonb_build_object('action',e.action,'actor',e.actor_name,'date',e.occurred_at,'revision',e.revision,'note',e.payload->>'note') order by e.revision desc)
   from naturecare_private.peer_stock_request_events e where e.stock_request_id=r.id),'[]'::jsonb));
end $$;

create function naturecare_private.peer_stock_request_notify(p_id uuid,p_body text) returns void
language plpgsql security definer set search_path='' as $$
declare r naturecare_private.peer_stock_requests; cap uuid; nid uuid; title text;
begin
 select * into r from naturecare_private.peer_stock_requests where id=p_id;title:='طلب بضاعة #'||r.request_no;
 for cap in select unnest(array[r.requester_id,r.provider_id]) loop
  if cap is null then continue;end if;
  insert into public.notifications(audience,captain_id,kind,level,title,body,peer_stock_request_id)
   values('captain',cap,'peer_stock_request','info',title,p_body,p_id) returning id into nid;
  perform public.dispatch_order_push('captain',cap,title,p_body,'notification:'||nid,null);
 end loop;
end $$;
create function public.peer_stock_request_action(p_id uuid,p_request uuid,p_revision integer,p_action text,p_payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=public.my_captain_id(); actor uuid:=public.current_business_auth_id(); r naturecare_private.peer_stock_requests;
 previous naturecare_private.peer_stock_request_events; requester uuid; provider uuid; memo text:=btrim(coalesce(p_payload->>'note',''));
 lines jsonb:=p_payload->'items'; line jsonb; quantity numeric; ids uuid[]; response jsonb; transfer_response jsonb; from_wh uuid; to_wh uuid;
begin
 if me is null then raise exception 'غير مسموح';end if;
 if p_id is null or p_request is null or p_revision is null or p_revision<0 or p_action is null or p_action not in('request','fulfill','reject','cancel')
  or jsonb_typeof(p_payload) is distinct from 'object' or length(memo)>500 or octet_length(p_payload::text)>100000 then raise exception 'بيانات طلب البضاعة غير صالحة';end if;
 perform pg_advisory_xact_lock(hashtextextended('naturecare-peer-stock-request:'||p_id,0));
 select * into r from naturecare_private.peer_stock_requests where id=p_id;
 if r.id is not null then
  -- Acquire the future transfer's core advisory lock BEFORE captain locks, so fulfilment nests safely in the core.
  if p_action='fulfill' then perform pg_advisory_xact_lock(hashtextextended('naturecare-peer:'||r.allocated_transfer_id,0));end if;
  requester:=r.requester_id;provider:=r.provider_id;
 else requester:=me;provider:=(p_payload->>'provider_id')::uuid;end if;
 perform 1 from public.captains where id in(requester,provider) order by id for update;
 select * into r from naturecare_private.peer_stock_requests where id=p_id for update;
 if r.id is not null and not coalesce(me in(r.requester_id,r.provider_id),false) then raise exception 'طلب البضاعة غير متاح لهذا الحساب';end if;
 select * into previous from naturecare_private.peer_stock_request_events where stock_request_id=p_id and request_id=p_request;
 if found then
  if previous.actor_id<>actor or previous.action<>p_action or previous.payload<>p_payload or previous.revision<>p_revision+1 then raise exception 'مفتاح الإرسال مستخدم لعملية أخرى';end if;
  return previous.result;
 end if;
 if(p_action='request' and(r.id is not null or p_revision<>0)) or(p_action<>'request' and(r.id is null or r.revision<>p_revision)) then raise exception 'تغيّر طلب البضاعة؛ حدّث التفاصيل';end if;
 if p_action in('request','fulfill') then
  if not naturecare_private.peer_pair_eligible(requester,provider) then raise exception 'تغيّر ربط الكابتن أو المستودع أو المحافظة؛ راجع الطلب مع الإدارة';end if;
  if not naturecare_private.peer_enabled(requester,'stock') or not naturecare_private.peer_enabled(provider,'stock') then raise exception 'طلبات البضاعة غير مفعلة لأحد الكابتنين';end if;
  select warehouse_id into from_wh from public.captains where id=provider;
  select warehouse_id into to_wh from public.captains where id=requester;
  if p_action='fulfill' and(row(from_wh,to_wh) is distinct from row(r.provider_warehouse,r.requester_warehouse) or (select province_id from public.warehouses where id=from_wh) is distinct from r.province_id) then raise exception 'تغيّر ربط المستودع؛ ألغ الطلب وأعد مراجعته';end if;
 end if;
 if p_action='request' then
  if jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines) not between 1 and 150 then raise exception 'أضف من منتج واحد إلى 150 منتجاً';end if;
  ids:=array(select(v->>'product_id')::uuid from jsonb_array_elements(lines)v);
  if cardinality(ids)<>(select count(distinct x) from unnest(ids)x) then raise exception 'لا تكرر المنتج في طلب البضاعة';end if;
  for line in select * from jsonb_array_elements(lines) loop
   quantity:=(line->>'qty')::numeric;
   if quantity is null or quantity<>trunc(quantity) or quantity not between 1 and 2147483647 or not exists(select 1 from public.products where id=(line->>'product_id')::uuid and active) then raise exception 'أدخل كمية صحيحة موجبة لمنتج فعال';end if;
  end loop;
  insert into naturecare_private.peer_stock_requests(id,requester_id,provider_id,requester_name,provider_name,province_id,requester_warehouse,provider_warehouse,status,revision,note)
   values(p_id,requester,provider,(select name from public.captains where id=requester),(select name from public.captains where id=provider),
    (select province_id from public.warehouses where id=from_wh),to_wh,from_wh,'requested',1,memo) returning * into r;
  insert into naturecare_private.peer_stock_request_items(request_id,product_id,name,image,qty)
   select p_id,p.id,p.name,(select coalesce(m.thumb_url,m.url) from public.product_media m where m.product_id=p.id and m.kind='image' order by(m.role='card') desc,m.position,m.id limit 1),(v->>'qty')::integer
   from jsonb_array_elements(lines)v join public.products p on p.id=(v->>'product_id')::uuid;
 elsif p_action='fulfill' then
  if me is distinct from provider or r.status<>'requested' then raise exception 'قبول تجهيز الطلب للكابتن المزوّد وعلى طلب معلّق فقط';end if;
  select jsonb_agg(jsonb_build_object('product_id',product_id,'qty',qty) order by product_id) into lines from naturecare_private.peer_stock_request_items where request_id=p_id;
  transfer_response:=public.peer_transfer_action(r.allocated_transfer_id,p_request,0,'send',jsonb_build_object('kind','stock','receiver_id',requester,'items',lines,'note',left('تجهيز طلب البضاعة #'||r.request_no||case when memo='' then '' else ' · '||memo end,500)));
  update naturecare_private.peer_stock_requests set status='fulfilled',revision=revision+1,transfer_id=r.allocated_transfer_id,updated_at=clock_timestamp() where id=p_id returning * into r;
 else
  if r.status<>'requested' or(p_action='reject' and me is distinct from provider) or(p_action='cancel' and me is distinct from requester) or memo='' then raise exception 'يلزم سبب واضح وصلاحية الطرف لمعالجة الطلب المعلّق';end if;
  update naturecare_private.peer_stock_requests set status=case when p_action='reject' then 'rejected' else 'cancelled' end,revision=revision+1,updated_at=clock_timestamp() where id=p_id returning * into r;
 end if;
 response:=jsonb_build_object('id',r.id,'request_no',r.request_no,'reference','NC-REQ-'||r.request_no,'status',r.status,'revision',r.revision,'transfer_id',r.transfer_id);
 insert into naturecare_private.peer_stock_request_events(stock_request_id,request_id,revision,action,payload,actor_id,actor_name,result)
  values(p_id,p_request,r.revision,p_action,p_payload,actor,(select name from public.captains where id=me),response);
 perform naturecare_private.peer_stock_request_notify(p_id,case when p_action='request' then 'طلب بضاعة جديد للمراجعة؛ لا حجز أو نقل للمخزون قبل إنشاء المناقلة.'
  when p_action='fulfill' then 'أنشئت مناقلة بانتظار تأكيد الاستلام الفعلي؛ راجع الوارد.' else 'حُدّث طلب البضاعة. راجع سجله.' end);
 return response;
end $$;

create function public.peer_transfer_analytics(p_filters jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل';end if;
 if jsonb_typeof(p_filters) is distinct from 'object' then raise exception 'الفلاتر غير صالحة';end if;
 return(with all_transfers as(select * from naturecare_private.peer_matching(p_filters,null,true)),
 accepted as(select * from all_transfers where status='accepted'),
 pieces as(select t.*,i.product_id,i.name product_name,i.qty from accepted t join naturecare_private.peer_items i on i.transfer_id=t.id where t.kind='stock'),
 participants as(select v.captain_id,coalesce((select name from public.captains where id=v.captain_id),max(v.name)) name from(select sender_id captain_id,sender_name name from all_transfers union all select receiver_id,receiver_name from all_transfers)v group by v.captain_id),
 routes as(select t.source_id,coalesce((select name from public.warehouses where id=t.source_id),max(t.source_name)) source_name,t.destination_id,coalesce((select name from public.warehouses where id=t.destination_id),max(t.destination_name)) destination_name from all_transfers t group by t.source_id,t.destination_id)
 select jsonb_build_object('issued_at',statement_timestamp(),
  'summary',jsonb_build_object('transfers',(select count(*) from all_transfers),'accepted',(select count(*) from accepted),'pending',(select count(*) from all_transfers where status in('pending','disputed')),
   'disputed',(select count(*) from all_transfers where status='disputed'),'stock_units',(select coalesce(sum(qty),0) from pieces),
   'by_currency',coalesce((select jsonb_agg(v order by v.currency) from(select currency,coalesce(sum(amount) filter(where status='accepted'),0) amount,
     coalesce(sum(amount) filter(where status in('pending','disputed')),0) pending from all_transfers where kind='cash' group by currency)v),'[]'::jsonb)),
  'captains',coalesce((select jsonb_agg(jsonb_build_object('captain_id',c.captain_id,'name',c.name,
    'sent',(select count(*) from accepted where sender_id=c.captain_id),'received',(select count(*) from accepted where receiver_id=c.captain_id),
    'pending',(select count(*) from all_transfers where c.captain_id in(sender_id,receiver_id) and status in('pending','disputed')),
    'stock_units',(select coalesce(sum(qty),0) from pieces where c.captain_id in(sender_id,receiver_id)),
    'cash',coalesce((select jsonb_agg(v order by v.currency) from(select currency,
      coalesce(sum(amount) filter(where sender_id=c.captain_id),0) sent,coalesce(sum(amount) filter(where receiver_id=c.captain_id),0) received
      from accepted where kind='cash' and c.captain_id in(sender_id,receiver_id) group by currency)v),'[]'::jsonb)) order by c.name,c.captain_id) from participants c where c.captain_id is not null),'[]'::jsonb),
  'products',coalesce((select jsonb_agg(v order by v.units desc,v.name,v.product_id) from(select product_id,max(product_name) name,sum(qty) units,count(distinct id) transfers from pieces group by product_id)v),'[]'::jsonb),
  'routes',coalesce((select jsonb_agg(jsonb_build_object('source_id',r.source_id,'source_name',r.source_name,'destination_id',r.destination_id,'destination_name',r.destination_name,
    'transfers',(select count(*) from accepted where source_id=r.source_id and destination_id=r.destination_id),
    'pending',(select count(*) from all_transfers where source_id=r.source_id and destination_id=r.destination_id and status in('pending','disputed')),
    'units',(select coalesce(sum(qty),0) from pieces where source_id=r.source_id and destination_id=r.destination_id),
    'cash',coalesce((select jsonb_agg(v order by v.currency) from(select currency,sum(amount) amount from accepted where kind='cash' and source_id=r.source_id and destination_id=r.destination_id group by currency)v),'[]'::jsonb))
    order by r.source_name,r.destination_name,r.source_id,r.destination_id) from routes r),'[]'::jsonb)));
end $$;

-- Do not lose an unfulfilled stock request in a legacy restore or orphan it by deleting its participant.
create function naturecare_private.peer_stock_request_delete_guard() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from naturecare_private.peer_stock_requests where old.id in(requester_id,provider_id) and status='requested') then raise exception 'الكابتن لديه طلب بضاعة معلّق؛ عالجه قبل حذف الحساب';end if;
 return old;
end $$;
create trigger peer_stock_request_delete_guard before delete on public.captains for each row execute function naturecare_private.peer_stock_request_delete_guard();
create or replace function naturecare_private.peer_restore_guard() returns void
language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from naturecare_private.peer_transfers) or exists(select 1 from naturecare_private.peer_stock_requests) then
  raise exception 'توجد عمليات أو طلبات بين الكباتن؛ الاستعادة تحتاج نسخة تشمل سجلها وحجوزاتها قبل استبدال الأرصدة والمخزون';end if;
end $$;

-- Legacy imports disable FK cascades. Keep settings for every surviving account; remove only metadata whose
-- referenced account no longer exists in the restored snapshot. No live policy is reset to a broader default.
create function naturecare_private.peer_restore_repair() returns void
language plpgsql security definer set search_path='' as $$
begin
 delete from naturecare_private.peer_favourites f where not exists(select 1 from auth.users u where u.id=f.user_id)
  or not exists(select 1 from public.captains c where c.id=f.captain_id);
 delete from naturecare_private.peer_captain_policies p where not exists(select 1 from public.captains c where c.id=p.captain_id);
end $$;

do $$declare r record;begin for r in select oid::regprocedure signature from pg_proc where pronamespace='naturecare_private'::regnamespace and proname like 'peer_%' loop
 execute format('revoke all on function %s from public,anon,authenticated',r.signature);
end loop;end $$;
revoke all on function public.peer_transfer_settings(jsonb),public.peer_transfer_context(text,text),public.peer_transfer_captain_policy(uuid,jsonb),public.peer_transfer_preferences(uuid,boolean),
 public.peer_transfer_repeat_context(uuid),public.peer_stock_request_context(uuid,text),public.peer_stock_request_page(jsonb,integer),public.peer_stock_request_details(uuid),
 public.peer_stock_request_action(uuid,uuid,integer,text,jsonb),public.peer_transfer_analytics(jsonb) from public,anon;
grant execute on function public.peer_transfer_settings(jsonb),public.peer_transfer_context(text,text),public.peer_transfer_captain_policy(uuid,jsonb),public.peer_transfer_preferences(uuid,boolean),
 public.peer_transfer_repeat_context(uuid),public.peer_stock_request_context(uuid,text),public.peer_stock_request_page(jsonb,integer),public.peer_stock_request_details(uuid),
 public.peer_stock_request_action(uuid,uuid,integer,text,jsonb),public.peer_transfer_analytics(jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
