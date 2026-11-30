begin;
-- Additive Club contracts. Installed apps retain their existing RPCs.
alter table public.marketer_programme_settings add column level_days int not null default 30 check(level_days between 7 and 366);
alter table public.marketer_rewards
 add column image_url text check(image_url is null or image_url ~ '^https://'),
 add column category text not null default 'gift' check(category in ('product','sales','cash','gift')),
 add column terms text not null default '' check(length(terms)<=1000),
 add column delivery_method text not null default 'تنسيق الاستلام دون أجرة إضافية' check(length(delivery_method)<=240),
 add column company_cost numeric(14,2) not null default 0 check(company_cost>=0);
update public.marketer_rewards set category=kind where kind in ('cash','product');
create table public.marketer_club_tiers(id int primary key check(id between 1 and 4),title text not null check(length(title) between 1 and 80),threshold bigint unique not null check(threshold>=0),benefits text not null default '' check(length(benefits)<=600),check(id<>1 or threshold=0));
insert into public.marketer_club_tiers values(1,'بداية',0,''),(2,'متألقة',500,''),(3,'محترفة',1500,''),(4,'سفيرة NatureCare',3000,'');
create table public.marketer_point_campaigns(id uuid primary key default gen_random_uuid(),title text not null check(length(title) between 1 and 120),product_id uuid references public.products(id),collection_id uuid references public.product_collections(id),team_id uuid references public.sales_teams(id),extra_points int not null check(extra_points between 1 and 100000),starts_at timestamptz not null,ends_at timestamptz not null check(ends_at>starts_at),active boolean not null default false,check(num_nonnulls(product_id,collection_id)=1));
alter table public.marketer_sales_goals add column reward_id uuid references public.marketer_rewards(id),add column metric text not null default 'units' check(metric in ('units','orders','repeat','variety','improvement','team_orders','points')),add column collection_id uuid references public.product_collections(id),add column minimum_contribution int not null default 1 check(minimum_contribution>0);
do $$declare t text;begin foreach t in array array['marketer_club_tiers','marketer_point_campaigns'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 execute format('grant select,insert,update on public.%I to authenticated',t);
 execute format('create policy club_admin on public.%I for all to authenticated using((select public.is_admin())) with check((select public.is_admin()))',t);
 execute format('create policy subscription_required on public.%I as restrictive to authenticated using((select public.subscription_is_current())) with check((select public.subscription_is_current()))',t);
 execute format('create policy owner_runtime_required on public.%I as restrictive to authenticated using((select public.owner_runtime_available())) with check((select public.owner_runtime_available()))',t);
 execute format('create trigger commerce_audit after insert or update on public.%I for each row execute function naturecare_private.audit_commerce_change()',t);
end loop;end $$;
create table naturecare_private.marketer_club_preferences(member_id uuid primary key references public.marketer_memberships(id),target_reward uuid references public.marketer_rewards(id),garden text not null default 'compact' check(garden in ('show','compact','hide')),account_target boolean not null default false,expiry_reminders boolean not null default true,remind_days int not null default 7 check(remind_days in (3,7,14,30)));
create table naturecare_private.marketer_reward_favourites(member_id uuid references public.marketer_memberships(id),reward_id uuid references public.marketer_rewards(id),primary key(member_id,reward_id));
create table naturecare_private.marketer_club_notice_keys(member_id uuid references public.marketer_memberships(id),notice_key text,primary key(member_id,notice_key));
create table naturecare_private.marketer_reward_fulfilment(claim_id uuid primary key references naturecare_private.marketer_reward_claims(id),request_no bigint generated always as identity unique,revision int not null default 0,stage text not null check(stage in ('pending','preparing','with_captain','fulfilled','rejected')),product_id uuid references public.products(id),warehouse_id uuid references public.warehouses(id),captain_id uuid references public.captains(id),recipient_name text not null default '',phone text not null default '',address text not null default '',image_url text,description text not null default '',cash numeric not null default 0,company_cost numeric not null default 0,terms text not null default '',delivery_method text not null default '',events jsonb not null default '[]',updated_at timestamptz not null default now());
create index club_fulfilment_captain on naturecare_private.marketer_reward_fulfilment(captain_id,stage);
create table naturecare_private.marketer_club_goal_awards(member_id uuid references public.marketer_memberships(id),goal_id uuid references public.marketer_sales_goals(id),claim_id uuid unique not null references naturecare_private.marketer_reward_claims(id),primary key(member_id,goal_id));
do $$declare t text;begin foreach t in array array['marketer_club_preferences','marketer_reward_favourites','marketer_club_notice_keys','marketer_reward_fulfilment','marketer_club_goal_awards'] loop
 execute format('alter table naturecare_private.%I enable row level security',t);execute format('revoke all on naturecare_private.%I from public,anon,authenticated',t);
end loop;end $$;
-- The single reservation pool includes sales, transfers and gifts; physical stock remains authoritative.
do $$declare k text;begin for k in select conname from pg_constraint where conrelid='public.stock_reservations'::regclass and contype='c' and pg_get_constraintdef(oid) like '%num_nonnulls%' loop execute format('alter table public.stock_reservations drop constraint %I',k);end loop;end $$;
alter table public.stock_reservations add column club_claim_id uuid references naturecare_private.marketer_reward_claims(id),add unique(club_claim_id,product_id),add check(num_nonnulls(order_id,transfer_id,club_claim_id)=1);
alter table public.order_item_capital add column club_bonus_points int not null default 0,add column club_campaigns jsonb not null default '[]';
create function naturecare_private.club_campaigns(p_product uuid,p_member uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'title',c.title,'extra_points',c.extra_points,'ends_at',c.ends_at) order by c.id),'[]') from public.marketer_point_campaigns c join public.marketer_memberships m on m.id=p_member where c.active and c.starts_at<=now() and c.ends_at>now() and (c.team_id is null or c.team_id=m.team_id) and (c.product_id=p_product or exists(select 1 from public.product_collection_items i where i.collection_id=c.collection_id and i.product_id=p_product))
$$;
create function naturecare_private.club_snapshot_campaigns() returns trigger language plpgsql security definer set search_path='' as $$
declare pid uuid;member uuid;begin
 select i.product_id,o.membership_id into pid,member from public.order_items i join public.orders o on o.id=i.order_id where i.id=new.item_id;
 if member is not null then new.club_campaigns:=naturecare_private.club_campaigns(pid,member);select coalesce(sum((x->>'extra_points')::int),0) into new.club_bonus_points from jsonb_array_elements(new.club_campaigns) x;new.marketer_points:=new.marketer_points+new.club_bonus_points;end if;return new;
end $$;
create trigger zz_club_campaign_snapshot before insert on public.order_item_capital for each row execute function naturecare_private.club_snapshot_campaigns();
alter function public.commerce_catalog() rename to commerce_catalog_before_club;
revoke all on function public.commerce_catalog_before_club() from public,anon,authenticated;
create function public.commerce_catalog() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare doc jsonb:=public.commerce_catalog_before_club();member uuid:=naturecare_private.member_id();begin return doc||jsonb_build_object('products',coalesce((select jsonb_agg(p||jsonb_build_object('point_campaigns',naturecare_private.club_campaigns((p->>'id')::uuid,member))) from jsonb_array_elements(doc->'products') p),'[]'));end $$;
create function naturecare_private.club_goal_progress(p_goal uuid,p_member uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare g public.marketer_sales_goals;team uuid;n bigint;personal bigint;previous bigint;begin
 select * into g from public.marketer_sales_goals where id=p_goal;select team_id into team from public.marketer_memberships where id=p_member;
 if g.id is null or (g.team_id is not null and g.team_id is distinct from team) then return null;end if;
 with eligible as(select o.id,o.membership_id,o.customer_phone,o.delivered_at,i.product_id,i.qty,c.marketer_points from public.orders o join public.marketer_memberships m on m.id=o.membership_id join public.order_items i on i.order_id=o.id join public.order_item_capital c on c.item_id=i.id where o.status='delivered' and o.delivered_at>=g.starts_at and o.delivered_at<g.ends_at and (o.membership_id=p_member or(g.metric='team_orders' and m.team_id=team)) and(g.product_id is null or i.product_id=g.product_id) and(g.collection_id is null or exists(select 1 from public.product_collection_items x where x.collection_id=g.collection_id and x.product_id=i.product_id)))
 select case g.metric when 'units' then coalesce(sum(qty),0) when 'variety' then count(distinct product_id) when 'points' then coalesce(sum(qty::bigint*marketer_points),0) when 'repeat' then count(distinct id) filter(where exists(select 1 from public.orders old where old.membership_id=p_member and old.status='delivered' and regexp_replace(old.customer_phone,'[^0-9]','','g')=regexp_replace(eligible.customer_phone,'[^0-9]','','g') and length(regexp_replace(old.customer_phone,'[^0-9]','','g'))>=8 and old.delivered_at<eligible.delivered_at)) else count(distinct id) end,count(distinct id) filter(where membership_id=p_member) into n,personal from eligible;
 if g.metric='improvement' then select count(*) into previous from public.orders where membership_id=p_member and status='delivered' and delivered_at>=g.starts_at-(g.ends_at-g.starts_at) and delivered_at<g.starts_at;n:=greatest(0,n-previous);end if;
 return jsonb_build_object('progress',n,'contribution',personal,'eligible',g.metric<>'team_orders' or personal>=g.minimum_contribution);
end $$;
create function naturecare_private.club_claim_snapshot() returns trigger language plpgsql security definer set search_path='' as $$
declare r public.marketer_rewards;m public.marketer_memberships;begin
 select * into r from public.marketer_rewards where id=new.reward_id;select * into m from public.marketer_memberships where id=new.member_id;
 insert into naturecare_private.marketer_reward_fulfilment(claim_id,stage,product_id,recipient_name,phone,image_url,description,cash,company_cost,delivery_method,terms,events) values(new.id,new.state,r.product_id,m.name,m.phone,r.image_url,r.description,r.cash,r.company_cost,r.delivery_method,r.terms,jsonb_build_array(jsonb_build_object('stage',new.state,'at',now())));return null;
end $$;
create trigger club_claim_snapshot after insert on naturecare_private.marketer_reward_claims for each row execute function naturecare_private.club_claim_snapshot();
insert into naturecare_private.marketer_reward_fulfilment(claim_id,stage,product_id,recipient_name,phone,image_url,description,cash,company_cost,delivery_method,terms) select c.id,c.state,r.product_id,m.name,m.phone,r.image_url,r.description,r.cash,r.company_cost,r.delivery_method,r.terms from naturecare_private.marketer_reward_claims c join public.marketer_rewards r on r.id=c.reward_id join public.marketer_memberships m on m.id=c.member_id;
alter function public.marketer_programme() rename to marketer_programme_before_club;
revoke all on function public.marketer_programme_before_club() from public,anon,authenticated;
create function public.marketer_programme() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare member uuid:=naturecare_private.member_id();team uuid;doc jsonb;prefs jsonb;days int;net bigint;begin
 if member is null then raise exception 'يتطلب عضوية فعالة';end if;
 doc:=public.marketer_programme_before_club();select team_id into team from public.marketer_memberships where id=member;select level_days into days from public.marketer_programme_settings where id;
 select coalesce(sum(earned) filter(where reversed_at is null),0) into net from naturecare_private.marketer_point_lots where member_id=member and earned_at>=now()-make_interval(days=>days);
 select to_jsonb(p)-'member_id' into prefs from naturecare_private.marketer_club_preferences p where member_id=member;
 return doc||jsonb_build_object('club_schema',1,'level_days',days,'level_points',net,'preferences',coalesce(prefs,jsonb_build_object('target_reward',null,'garden','compact','account_target',false,'expiry_reminders',true,'remind_days',7)),
 'tiers',(select jsonb_agg(t order by t.threshold,t.id) from public.marketer_club_tiers t),'favourites',coalesce((select jsonb_agg(reward_id) from naturecare_private.marketer_reward_favourites where member_id=member),'[]'),
 'expected',coalesce((select sum(i.qty::bigint*c.marketer_points) from public.orders o join public.order_items i on i.order_id=o.id join public.order_item_capital c on c.item_id=i.id where o.membership_id=member and o.status not in('delivered','returned','cancelled')),0),
 'reserved',coalesce((select sum(cost) from naturecare_private.marketer_reward_claims where member_id=member and state='pending'),0),
 'next_expiry',(select min(expires_at) from naturecare_private.marketer_point_lots where member_id=member and remaining>0 and reversed_at is null and expires_at>now()),
 'target',(select to_jsonb(r)||jsonb_build_object('available_now',r.active and r.quantity>0 and(r.starts_at is null or r.starts_at<=now()) and(r.ends_at is null or r.ends_at>now())) from public.marketer_rewards r join naturecare_private.marketer_club_preferences p on p.target_reward=r.id where p.member_id=member),
 'claims',coalesce((select jsonb_agg(to_jsonb(c)-'member_id'||(to_jsonb(f)-'claim_id') order by c.created_at desc) from(select * from naturecare_private.marketer_reward_claims where member_id=member order by created_at desc limit 100)c join naturecare_private.marketer_reward_fulfilment f on f.claim_id=c.id),'[]'),
 'goals',coalesce((select jsonb_agg(to_jsonb(g)||naturecare_private.club_goal_progress(g.id,member)||jsonb_build_object('prize',(select to_jsonb(r) from public.marketer_rewards r where r.id=g.reward_id),'claim_id',(select claim_id from naturecare_private.marketer_club_goal_awards where member_id=member and goal_id=g.id)) order by g.ends_at) from public.marketer_sales_goals g where g.active and g.starts_at<=now() and(g.team_id is null or g.team_id=team)),'[]'));
end $$;
create function public.marketer_club_preference(p_action text,p_reward uuid default null,p_value text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare member uuid:=naturecare_private.member_id();begin
 if member is null then raise exception 'يتطلب عضوية فعالة';end if;perform pg_advisory_xact_lock(61374,hashtext(member::text));
 insert into naturecare_private.marketer_club_preferences(member_id) values(member) on conflict do nothing;
 if p_reward is not null and(p_action='target' or p_value='true') and not exists(select 1 from public.marketer_rewards where id=p_reward and active and(starts_at is null or starts_at<=now()) and(ends_at is null or ends_at>now())) then raise exception 'العرض غير متاح';end if;
 if p_action='target' then update naturecare_private.marketer_club_preferences set target_reward=p_reward where member_id=member;
 elsif p_action='favourite' and p_reward is not null and p_value in('true','false') then if p_value='true' then insert into naturecare_private.marketer_reward_favourites values(member,p_reward) on conflict do nothing;else delete from naturecare_private.marketer_reward_favourites where member_id=member and reward_id=p_reward;end if;
 elsif p_action='garden' and p_value in('show','compact','hide') then update naturecare_private.marketer_club_preferences set garden=p_value where member_id=member;
 elsif p_action='account_target' and p_value in('true','false') then update naturecare_private.marketer_club_preferences set account_target=p_value='true' where member_id=member;
 elsif p_action='reminders' and p_value in('true','false') then update naturecare_private.marketer_club_preferences set expiry_reminders=p_value='true' where member_id=member;
 elsif p_action='remind_days' and p_value in('3','7','14','30') then update naturecare_private.marketer_club_preferences set remind_days=p_value::int where member_id=member;
 else raise exception 'تفضيل غير صالح';end if;return public.marketer_programme();end $$;
create function naturecare_private.club_expiry_notice(p_member uuid) returns int language plpgsql security definer set search_path='' as $$
declare n bigint;deadline timestamptz;key text:='expiry:'||(now() at time zone 'Asia/Damascus')::date;days int;enabled boolean;begin
 select coalesce(p.remind_days,7),coalesce(p.expiry_reminders,true) into days,enabled from(values(1))dummy(n) left join naturecare_private.marketer_club_preferences p on p.member_id=p_member;
 if not enabled then return 0;end if;
 select sum(remaining),min(expires_at) into n,deadline from naturecare_private.marketer_point_lots where member_id=p_member and reversed_at is null and remaining>0 and expires_at>now() and expires_at<=now()+make_interval(days=>days);
 if coalesce(n,0)=0 then return 0;end if;insert into naturecare_private.marketer_club_notice_keys values(p_member,key) on conflict do nothing;
 if not found then return 0;end if;insert into naturecare_private.marketer_notices(member_id,kind,title,body) values(p_member,'points','استفيدي من نقاطك',n||' نقطة قريبة الانتهاء؛ أقرب موعد '||to_char(deadline at time zone 'Asia/Damascus','DD/MM/YYYY')||'. راجعي المكافآت المتاحة.');return 1;
end $$;
create function public.marketer_club_refresh() returns jsonb language plpgsql security definer set search_path='' as $$
declare member uuid:=naturecare_private.member_id();begin if member is null then raise exception 'يتطلب عضوية فعالة';end if;perform naturecare_private.club_expiry_notice(member);return public.marketer_programme();end $$;
create function public.club_queue_expiry_notices() returns int language plpgsql security definer set search_path='' as $$
declare m record;n int:=0;begin if not public.subscription_is_current() or not public.owner_runtime_available() then return 0;end if;for m in select id from public.marketer_memberships where status='approved' loop n:=n+naturecare_private.club_expiry_notice(m.id);end loop;return n;end $$;
create function naturecare_private.club_restock_notice() returns trigger language plpgsql security definer set search_path='' as $$
begin if old.quantity=0 and new.quantity>0 and new.active and(new.starts_at is null or new.starts_at<=now()) and(new.ends_at is null or new.ends_at>now()) then insert into naturecare_private.marketer_notices(member_id,kind,title,body) select member_id,'points','عادت جائزتك المفضلة',new.name||' متاحة مجدداً في متجر النقاط.' from naturecare_private.marketer_reward_favourites where reward_id=new.id;end if;return null;end $$;
create trigger club_restock_notice after update of quantity on public.marketer_rewards for each row execute function naturecare_private.club_restock_notice();
create function naturecare_private.club_validate_recipient(p_recipient jsonb) returns void language plpgsql set search_path='' as $$
begin if length(btrim(coalesce(p_recipient->>'name',''))) not between 2 and 120 or coalesce(p_recipient->>'phone','') !~ '^\+?[0-9]{8,15}$' or length(btrim(coalesce(p_recipient->>'address',''))) not between 5 and 500 then raise exception 'راجعي اسم المستلمة ورقمها وعنوان استلام الجائزة';end if;end $$;
create function public.marketer_club_redeem(p_claim uuid,p_reward uuid,p_expected int,p_recipient jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare member uuid:=naturecare_private.member_id();r public.marketer_rewards;c naturecare_private.marketer_reward_claims;begin
 if member is null or p_claim is null then raise exception 'يتطلب عضوية فعالة';end if;
 perform pg_advisory_xact_lock(61372,hashtext(public.current_business_auth_id()::text));perform pg_advisory_xact_lock(61374,hashtext(member::text));
 select * into c from naturecare_private.marketer_reward_claims where id=p_claim;if found then if c.member_id<>member or c.reward_id<>p_reward then raise exception 'مرجع استبدال غير صالح';end if;return public.marketer_programme();end if;
 select * into r from public.marketer_rewards where id=p_reward for update;
 if(p_recipient?'expected_cash' and (p_recipient->>'expected_cash')::numeric is distinct from r.cash) or(p_recipient?'expected_terms' and p_recipient->>'expected_terms' is distinct from r.terms) or(p_recipient?'expected_delivery' and p_recipient->>'expected_delivery' is distinct from r.delivery_method) then raise exception 'تغيّرت شروط الجائزة؛ راجعيها مجدداً';end if;
 if r.kind<>'cash' then perform naturecare_private.club_validate_recipient(p_recipient);end if;
 perform public.marketer_redeem(p_claim,p_reward,p_expected);
 if r.kind<>'cash' then update naturecare_private.marketer_reward_fulfilment set recipient_name=btrim(p_recipient->>'name'),phone=p_recipient->>'phone',address=btrim(p_recipient->>'address') where claim_id=p_claim;end if;return public.marketer_programme();end $$;
create function public.marketer_claim_goal(p_claim uuid,p_goal uuid,p_recipient jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare member uuid:=naturecare_private.member_id();g public.marketer_sales_goals;r public.marketer_rewards;progress jsonb;begin
 if member is null or p_claim is null then raise exception 'يتطلب عضوية فعالة';end if;perform pg_advisory_xact_lock(61374,hashtext(member::text));
 if exists(select 1 from naturecare_private.marketer_club_goal_awards where member_id=member and goal_id=p_goal) then return public.marketer_programme();end if;
 select * into g from public.marketer_sales_goals where id=p_goal;progress:=naturecare_private.club_goal_progress(p_goal,member);
 if g.id is null or not g.active or g.starts_at>now() or g.ends_at+interval '14 days'<now() or progress is null or(progress->>'progress')::bigint<g.target or not(progress->>'eligible')::boolean then raise exception 'لم تكتمل شروط استحقاق جائزة التحدي';end if;
 select * into r from public.marketer_rewards where id=g.reward_id for update;if r.id is null or r.kind='cash' or not r.active or r.quantity<=0 or r.starts_at>now() or r.ends_at<=now() then raise exception 'جائزة التحدي العينية غير متاحة حالياً';end if;
 perform naturecare_private.club_validate_recipient(p_recipient);
 if exists(select 1 from naturecare_private.marketer_reward_claims where id=p_claim) then raise exception 'مرجع استبدال غير صالح';end if;
 insert into naturecare_private.marketer_reward_claims(id,member_id,reward_id,reward_name,kind,cost,state) values(p_claim,member,r.id,g.title||' · '||r.name,r.kind,0,'pending');
 update naturecare_private.marketer_reward_fulfilment set recipient_name=btrim(p_recipient->>'name'),phone=p_recipient->>'phone',address=btrim(p_recipient->>'address') where claim_id=p_claim;
 insert into naturecare_private.marketer_club_goal_awards values(member,p_goal,p_claim);update public.marketer_rewards set quantity=quantity-1 where id=r.id;
 insert into naturecare_private.marketer_notices(member_id,kind,title,body) values(member,'points','مبارك إنجاز التحدي','سُجل طلب جائزتك دون خصم نقاط.');return public.marketer_programme();end $$;
alter function public.admin_marketer_reward_decision(uuid,boolean,text) rename to admin_marketer_reward_decision_before_club;
revoke all on function public.admin_marketer_reward_decision_before_club(uuid,boolean,text) from public,anon,authenticated;
create function public.admin_marketer_reward_decision(p_claim uuid,p_accept boolean,p_note text) returns void language plpgsql security definer set search_path='' as $$
declare f naturecare_private.marketer_reward_fulfilment;begin
 if not public.is_admin() then raise exception 'غير مسموح';end if;perform pg_advisory_xact_lock(61374,hashtext((select member_id::text from naturecare_private.marketer_reward_claims where id=p_claim)));
 select * into f from naturecare_private.marketer_reward_fulfilment where claim_id=p_claim for update;
 if f.stage in('preparing','with_captain') or(f.product_id is not null and p_accept) then raise exception 'استخدمي مسار تجهيز وتسليم الجائزة';end if;
 perform public.admin_marketer_reward_decision_before_club(p_claim,p_accept,p_note);update naturecare_private.marketer_reward_fulfilment set stage=case when p_accept then 'fulfilled' else 'rejected' end,revision=revision+1,updated_at=now() where claim_id=p_claim and stage='pending';end $$;
create function public.club_reward_action(p_claim uuid,p_revision int,p_action text,p_captain uuid default null,p_note text default '') returns jsonb language plpgsql security definer set search_path='' as $$
declare c naturecare_private.marketer_reward_claims;f naturecare_private.marketer_reward_fulfilment;admin boolean:=public.is_admin();me uuid:=public.my_captain_id();wh uuid;changed int;begin
 if not admin and me is null then raise exception 'غير مسموح';end if;if length(coalesce(p_note,''))>300 then raise exception 'الملاحظة طويلة';end if;
 select * into c from naturecare_private.marketer_reward_claims where id=p_claim;if not found then raise exception 'طلب الجائزة غير موجود';end if;perform pg_advisory_xact_lock(61374,hashtext(c.member_id::text));
 select * into f from naturecare_private.marketer_reward_fulfilment where claim_id=p_claim for update;if not admin and f.captain_id is distinct from me then raise exception 'طلب الجائزة ليس معك';end if;
 if f.revision is distinct from p_revision then if(p_action='deliver' and f.stage='fulfilled') or(p_action='cancel' and f.stage='rejected') then return to_jsonb(f);end if;raise exception 'تغير طلب الجائزة؛ حدّثي البيانات وراجعيه مجدداً';end if;
 if c.state<>'pending' then return to_jsonb(f);end if;
 if p_action in('prepare','dispatch','deliver') and exists(select 1 from naturecare_private.marketer_club_goal_awards a join public.marketer_sales_goals g on g.id=a.goal_id where a.claim_id=c.id and((naturecare_private.club_goal_progress(a.goal_id,a.member_id)->>'progress')::bigint<g.target or not(naturecare_private.club_goal_progress(a.goal_id,a.member_id)->>'eligible')::boolean)) then raise exception 'تغير استحقاق جائزة التحدي بعد المرتجعات؛ راجعي الإدارة';end if;
 if p_action='prepare' and admin and f.stage='pending' then
  select warehouse_id into wh from public.captains where id=p_captain and active;if wh is null or f.address='' then raise exception 'حددي كابتناً بمستودع وعنوان استلام واضح';end if;
  if f.product_id is not null then perform 1 from public.stock where warehouse_id=wh and product_id=f.product_id for update;
   if coalesce((select qty from public.stock where warehouse_id=wh and product_id=f.product_id),0)-coalesce((select sum(qty) from public.stock_reservations where warehouse_id=wh and product_id=f.product_id),0)<1 then raise exception 'مخزون الجائزة لا يكفي';end if;
   insert into public.stock_reservations(warehouse_id,product_id,qty,club_claim_id) values(wh,f.product_id,1,c.id);end if;
  update naturecare_private.marketer_reward_fulfilment set stage='preparing',captain_id=p_captain,warehouse_id=wh where claim_id=c.id;
 elsif p_action='dispatch' and admin and f.stage='preparing' then update naturecare_private.marketer_reward_fulfilment set stage='with_captain' where claim_id=c.id;
 elsif p_action='deliver' and not admin and f.stage='with_captain' then
  if f.product_id is not null then perform 1 from public.stock where warehouse_id=f.warehouse_id and product_id=f.product_id for update;delete from public.stock_reservations where club_claim_id=c.id;
   update public.stock set qty=qty-1 where warehouse_id=f.warehouse_id and product_id=f.product_id and qty>=1;get diagnostics changed=row_count;if changed<>1 then raise exception 'تعذر مطابقة مخزون الجائزة';end if;
   insert into public.stock_movements(warehouse_id,product_id,qty,kind,note) values(f.warehouse_id,f.product_id,-1,'adjust','تسليم جائزة النادي #'||f.request_no);end if;
  update naturecare_private.marketer_reward_claims set state='fulfilled',decided_at=now(),note=nullif(btrim(p_note),'') where id=c.id;update naturecare_private.marketer_reward_fulfilment set stage='fulfilled' where claim_id=c.id;
 elsif p_action in('cancel','returned') and admin then
  if f.stage='with_captain' and(p_action<>'returned' or length(btrim(p_note))<3) then raise exception 'يلزم إثبات استلام الهدية من الكابتن قبل الإلغاء';end if;
  delete from public.stock_reservations where club_claim_id=c.id;perform public.admin_marketer_reward_decision_before_club(c.id,false,p_note);update naturecare_private.marketer_reward_fulfilment set stage='rejected' where claim_id=c.id;
 else raise exception 'الإجراء غير متاح في حالة الجائزة الحالية';end if;
 update naturecare_private.marketer_reward_fulfilment set revision=revision+1,updated_at=now(),events=events||jsonb_build_array(jsonb_build_object('stage',stage,'at',now(),'actor',public.current_business_auth_id())) where claim_id=c.id returning * into f;
 insert into naturecare_private.marketer_notices(member_id,kind,title,body) values(c.member_id,'points','تحديث جائزتك #'||f.request_no,c.reward_name||' · '||case f.stage when 'preparing' then 'قيد التجهيز' when 'with_captain' then 'مع الكابتن' when 'fulfilled' then 'تم الاستلام' else 'ألغي الاستبدال وفق سياسة النقاط' end);
 if p_action='dispatch' then perform public.notify('captain',f.captain_id,'info','info','هدية للمسوّقة #'||f.request_no,'افتح جوائز المسوّقات لمراجعة التسليم',null);end if;return to_jsonb(f);end $$;
create function public.captain_club_rewards() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare me uuid:=public.my_captain_id();begin if me is null then raise exception 'غير مسموح';end if;return coalesce((select jsonb_agg(to_jsonb(f)||jsonb_build_object('reward_name',c.reward_name) order by f.updated_at desc) from(select * from naturecare_private.marketer_reward_fulfilment where captain_id=me order by updated_at desc limit 100)f join naturecare_private.marketer_reward_claims c on c.id=f.claim_id),'[]');end $$;
alter function public.admin_marketer_programme() rename to admin_marketer_programme_before_club;
revoke all on function public.admin_marketer_programme_before_club() from public,anon,authenticated;
create function public.admin_marketer_programme() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare doc jsonb;begin if not public.is_admin() then raise exception 'غير مسموح';end if;doc:=public.admin_marketer_programme_before_club();return doc||jsonb_build_object('club_schema',1,
 'tiers',(select jsonb_agg(t order by t.id) from public.marketer_club_tiers t),'campaigns',coalesce((select jsonb_agg(c order by c.starts_at desc) from public.marketer_point_campaigns c),'[]'),'collections',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name) from public.product_collections),'[]'),
 'claims',coalesce((select jsonb_agg(to_jsonb(c)||to_jsonb(f)||jsonb_build_object('marketer',m.name,'product',p.name,'captain',cap.name) order by c.created_at desc) from(select * from naturecare_private.marketer_reward_claims order by created_at desc limit 200)c join naturecare_private.marketer_reward_fulfilment f on f.claim_id=c.id join public.marketer_memberships m on m.id=c.member_id left join public.products p on p.id=f.product_id left join public.captains cap on cap.id=f.captain_id),'[]'),
 'goal_results',coalesce((select jsonb_agg(jsonb_build_object('goal_id',g.id,'title',g.title,'member_id',m.id,'marketer',m.name,'target',g.target)||naturecare_private.club_goal_progress(g.id,m.id)) from public.marketer_sales_goals g join public.marketer_memberships m on m.status='approved' and(g.team_id is null or g.team_id=m.team_id) where g.active and g.starts_at<=now()),'[]'),
 'metrics',jsonb_build_object('earned',coalesce((select sum(earned) from naturecare_private.marketer_point_lots where reversed_at is null),0),'available',coalesce((select sum(remaining) from naturecare_private.marketer_point_lots where reversed_at is null and(expires_at is null or expires_at>now())),0),'reserved',coalesce((select sum(cost) from naturecare_private.marketer_reward_claims where state='pending'),0),'redeemed',coalesce((select sum(cost) from naturecare_private.marketer_reward_claims where state='fulfilled'),0),'cost',coalesce((select sum(case when c.kind='cash' then f.cash else f.company_cost end) from naturecare_private.marketer_reward_claims c join naturecare_private.marketer_reward_fulfilment f on f.claim_id=c.id where c.state='fulfilled'),0),'late',coalesce((select count(*) from naturecare_private.marketer_reward_claims where state='pending' and created_at<now()-interval '3 days'),0)));end $$;
-- No private helper or superseded implementation is directly callable by an application.
do $$declare r record;begin for r in select oid::regprocedure as signature from pg_proc where pronamespace='naturecare_private'::regnamespace and proname like 'club_%' loop execute format('revoke all on function %s from public,anon,authenticated',r.signature);end loop;end $$;
revoke all on function public.club_queue_expiry_notices() from public,anon,authenticated;
grant execute on function public.club_queue_expiry_notices() to service_role;
revoke all on function public.commerce_catalog(),public.marketer_programme(),public.marketer_club_preference(text,uuid,text),public.marketer_club_refresh(),public.marketer_club_redeem(uuid,uuid,int,jsonb),public.marketer_claim_goal(uuid,uuid,jsonb),public.club_reward_action(uuid,int,text,uuid,text),public.captain_club_rewards(),public.admin_marketer_programme(),public.admin_marketer_reward_decision(uuid,boolean,text) from public,anon;
grant execute on function public.commerce_catalog(),public.marketer_programme(),public.marketer_club_preference(text,uuid,text),public.marketer_club_refresh(),public.marketer_club_redeem(uuid,uuid,int,jsonb),public.marketer_claim_goal(uuid,uuid,jsonb),public.club_reward_action(uuid,int,text,uuid,text),public.captain_club_rewards(),public.admin_marketer_programme(),public.admin_marketer_reward_decision(uuid,boolean,text) to authenticated;
-- Restoring business tables must reconstruct current gift holds, without rewinding the private redemption ledger.
create function naturecare_private.club_rebuild_reservations() returns void language plpgsql security definer set search_path='' as $$
declare f record;available bigint;begin
 delete from public.stock_reservations where club_claim_id is not null;
 for f in select * from naturecare_private.marketer_reward_fulfilment where stage in ('preparing','with_captain') and product_id is not null order by warehouse_id,product_id,claim_id loop
  perform 1 from public.stock where warehouse_id=f.warehouse_id and product_id=f.product_id for update;
  select coalesce((select qty from public.stock where warehouse_id=f.warehouse_id and product_id=f.product_id),0)-coalesce((select sum(qty) from public.stock_reservations where warehouse_id=f.warehouse_id and product_id=f.product_id),0) into available;
  if available<1 then raise exception 'تعذر مطابقة مخزون جوائز النادي بعد الاستعادة';end if;
  insert into public.stock_reservations(warehouse_id,product_id,qty,club_claim_id) values(f.warehouse_id,f.product_id,1,f.claim_id);
 end loop;
end $$;
revoke all on function naturecare_private.club_rebuild_reservations() from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
