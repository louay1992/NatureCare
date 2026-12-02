begin;
-- Goal vouchers and the goal simulation (owner's batch of 2 December 2026: marketer item 5, console item 3).
--
-- Model, chosen to fit the earnings ledger instead of repricing orders:
--  * A goal may carry a voucher. When a marketer reaches the goal the server issues her exactly one voucher, valid for
--    a set number of days from its issue. Issue happens on delivery (the moment progress changes) and again whenever
--    the marketer opens her programme, so a goal published after the sales still pays.
--  * Redeeming a voucher credits her earnings ledger once ('admin_reward', unique key per voucher):
--      fixed   - a set amount;
--      percent - a share of the marketer price of one of her own delivered orders placed after the voucher was issued
--                and before it expired, up to a cap. The order itself is never repriced.
--  * Server checks: the voucher belongs to the caller, is not used, has not expired, the goal is still reached after
--    returns, and an order carries at most one voucher. A replay of the same redemption changes nothing.
--  * Every issue and redemption is written to commerce_audit_log, and the credit is an immutable ledger row.
-- The simulation replays a draft goal over the most recent period of the same length (up to 90 days) and returns
-- how many marketers would reach it, its expected reward cost and the progress distribution, before publishing.

alter table public.marketer_sales_goals
 add column voucher_kind text check(voucher_kind in ('fixed','percent')),
 add column voucher_value numeric(14,2) check(voucher_value>0),
 add column voucher_cap numeric(14,2) check(voucher_cap>0),
 add column voucher_days int check(voucher_days between 1 and 365),
 add column max_winners int check(max_winners>0),
 add constraint marketer_sales_goals_voucher_shape check(
  (voucher_kind is null and voucher_value is null and voucher_cap is null and voucher_days is null)
  or (voucher_kind='fixed' and voucher_value is not null and voucher_cap is null and voucher_days is not null)
  or (voucher_kind='percent' and voucher_value is not null and voucher_value<=100 and voucher_cap is not null and voucher_days is not null));

create table naturecare_private.marketer_goal_vouchers(
 id uuid primary key default gen_random_uuid(),
 code text not null unique,
 goal_id uuid not null references public.marketer_sales_goals(id),
 member_id uuid not null references public.marketer_memberships(id),
 title text not null,
 kind text not null check(kind in ('fixed','percent')),
 value numeric(14,2) not null check(value>0),
 cap numeric(14,2) check(cap>0),
 issued_at timestamptz not null default now(),
 expires_at timestamptz not null,
 state text not null default 'active' check(state in ('active','used')),
 used_at timestamptz,
 order_id uuid unique references public.orders(id),
 order_no bigint,
 amount numeric(12,2) check(amount>0),
 unique(goal_id,member_id),
 check(expires_at>issued_at),
 check((kind='percent')=(cap is not null)),
 check((state='used')=(used_at is not null and amount is not null))
);
create index marketer_goal_vouchers_member on naturecare_private.marketer_goal_vouchers(member_id,issued_at desc);
alter table naturecare_private.marketer_goal_vouchers enable row level security;
revoke all on naturecare_private.marketer_goal_vouchers from public,anon,authenticated;
create trigger commerce_audit after insert or update on naturecare_private.marketer_goal_vouchers
 for each row execute function naturecare_private.audit_commerce_change();

-- Progress of any goal row, saved or draft. club_goal_progress keeps its contract and now delegates here, so the
-- simulation measures exactly what the marketer screen, the prize claim and the voucher issue measure.
create function naturecare_private.goal_metric_progress(g public.marketer_sales_goals,p_member uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare team uuid;n bigint;personal bigint;previous bigint;begin
 select team_id into team from public.marketer_memberships where id=p_member;
 if g.target is null or (g.team_id is not null and g.team_id is distinct from team) then return null;end if;
 with eligible as(select o.id,o.membership_id,o.customer_phone,o.delivered_at,i.product_id,i.qty,c.marketer_points from public.orders o join public.marketer_memberships m on m.id=o.membership_id join public.order_items i on i.order_id=o.id join public.order_item_capital c on c.item_id=i.id where o.status='delivered' and o.delivered_at>=g.starts_at and o.delivered_at<g.ends_at and (o.membership_id=p_member or(g.metric='team_orders' and m.team_id=team)) and(g.product_id is null or i.product_id=g.product_id) and(g.collection_id is null or exists(select 1 from public.product_collection_items x where x.collection_id=g.collection_id and x.product_id=i.product_id)))
 select case g.metric when 'units' then coalesce(sum(qty),0) when 'variety' then count(distinct product_id) when 'points' then coalesce(sum(qty::bigint*marketer_points),0) when 'repeat' then count(distinct id) filter(where exists(select 1 from public.orders old where old.membership_id=p_member and old.status='delivered' and regexp_replace(old.customer_phone,'[^0-9]','','g')=regexp_replace(eligible.customer_phone,'[^0-9]','','g') and length(regexp_replace(old.customer_phone,'[^0-9]','','g'))>=8 and old.delivered_at<eligible.delivered_at)) else count(distinct id) end,count(distinct id) filter(where membership_id=p_member) into n,personal from eligible;
 if g.metric='improvement' then select count(*) into previous from public.orders where membership_id=p_member and status='delivered' and delivered_at>=g.starts_at-(g.ends_at-g.starts_at) and delivered_at<g.starts_at;n:=greatest(0,n-previous);end if;
 return jsonb_build_object('progress',n,'contribution',personal,'eligible',g.metric<>'team_orders' or personal>=g.minimum_contribution);
end $$;
create or replace function naturecare_private.club_goal_progress(p_goal uuid,p_member uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare g public.marketer_sales_goals;begin
 select * into g from public.marketer_sales_goals where id=p_goal;
 if g.id is null then return null;end if;
 return naturecare_private.goal_metric_progress(g,p_member);
end $$;

-- The marketer price of an order: the base of a percent voucher.
create function naturecare_private.goal_voucher_order_base(p_order uuid) returns numeric
language sql stable security definer set search_path='' as $$
 select coalesce(sum(i.qty*s.marketer_price),0)::numeric(14,2) from public.order_items i
 join public.order_price_snapshots s on s.item_id=i.id where i.order_id=p_order
$$;

-- What the marketer sees of a voucher: its status is derived, never stored, so expiry needs no job.
create function naturecare_private.goal_voucher_public(v naturecare_private.marketer_goal_vouchers) returns jsonb
language sql stable set search_path='' as $$
 select (to_jsonb(v)-'member_id')||jsonb_build_object('status',case when v.state='used' then 'used' when v.expires_at<=now() then 'expired' else 'active' end)
$$;

create function naturecare_private.goal_voucher_issue(p_goal uuid,p_member uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare g public.marketer_sales_goals;p jsonb;h text;v naturecare_private.marketer_goal_vouchers;begin
 -- One writer per goal, so the winners cap and the single voucher per marketer hold under concurrent deliveries.
 perform pg_advisory_xact_lock(61375,hashtext(p_goal::text));
 select * into g from public.marketer_sales_goals where id=p_goal;
 if g.id is null or g.voucher_kind is null or not g.active or now()<g.starts_at or now()>=g.ends_at+interval '14 days' then return false;end if;
 if exists(select 1 from naturecare_private.marketer_goal_vouchers where goal_id=p_goal and member_id=p_member) then return false;end if;
 if not exists(select 1 from public.marketer_memberships where id=p_member and status='approved') then return false;end if;
 p:=naturecare_private.goal_metric_progress(g,p_member);
 if p is null or (p->>'progress')::bigint<g.target or not (p->>'eligible')::boolean then return false;end if;
 if g.max_winners is not null and (select count(*) from naturecare_private.marketer_goal_vouchers where goal_id=p_goal)>=g.max_winners then return false;end if;
 h:=upper(replace(gen_random_uuid()::text,'-',''));
 insert into naturecare_private.marketer_goal_vouchers(code,goal_id,member_id,title,kind,value,cap,expires_at)
  values('NC-'||substr(h,1,4)||'-'||substr(h,5,4),g.id,p_member,g.title,g.voucher_kind,g.voucher_value,g.voucher_cap,now()+make_interval(days=>g.voucher_days))
  returning * into v;
 insert into naturecare_private.marketer_notices(member_id,kind,title,body) values(p_member,'points','حصلتِ على قسيمة',
  'أنجزتِ «'||g.title||'». قسيمتك '||v.code||' صالحة حتى '||to_char(v.expires_at at time zone 'Asia/Damascus','DD/MM/YYYY')||'. تجدينها في أهدافي.');
 return true;
end $$;

-- Issue on delivery: the only moment a marketer's goal progress can grow.
create function naturecare_private.goal_vouchers_on_delivery() returns trigger
language plpgsql security definer set search_path='' as $$
declare g record;m record;team uuid;stamp timestamptz:=coalesce(new.delivered_at,now());begin
 if new.membership_id is null or new.status is not distinct from old.status or new.status<>'delivered' then return null;end if;
 select team_id into team from public.marketer_memberships where id=new.membership_id;
 for g in select id,metric from public.marketer_sales_goals where active and voucher_kind is not null
   and starts_at<=stamp and ends_at>stamp and (team_id is null or team_id=team) order by id loop
  if g.metric='team_orders' then
   for m in select id from public.marketer_memberships where team_id=team and status='approved' order by id loop
    perform naturecare_private.goal_voucher_issue(g.id,m.id);
   end loop;
  else
   perform naturecare_private.goal_voucher_issue(g.id,new.membership_id);
  end if;
 end loop;
 return null;
end $$;
create trigger nc_goal_vouchers after update of status on public.orders
 for each row execute function naturecare_private.goal_vouchers_on_delivery();

-- Issue for goals that became reachable without a new delivery (published late, or the cap was raised).
create function naturecare_private.goal_voucher_sweep(p_member uuid) returns void
language plpgsql security definer set search_path='' as $$
declare g record;team uuid;begin
 select team_id into team from public.marketer_memberships where id=p_member;
 for g in select s.id from public.marketer_sales_goals s where s.active and s.voucher_kind is not null and s.starts_at<=now()
   and s.ends_at>now()-interval '14 days' and (s.team_id is null or s.team_id=team)
   and not exists(select 1 from naturecare_private.marketer_goal_vouchers v where v.goal_id=s.id and v.member_id=p_member)
   order by s.id loop
  perform naturecare_private.goal_voucher_issue(g.id,p_member);
 end loop;
end $$;

-- The marketer programme gains her vouchers and the orders a percent voucher can apply to. Goals already carry their
-- voucher columns (to_jsonb of the goal row).
alter function public.marketer_programme() rename to marketer_programme_before_vouchers;
revoke all on function public.marketer_programme_before_vouchers() from public,anon,authenticated;
create function public.marketer_programme() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare member uuid:=naturecare_private.member_id();doc jsonb;since timestamptz;begin
 doc:=public.marketer_programme_before_vouchers();
 select min(issued_at) into since from naturecare_private.marketer_goal_vouchers
  where member_id=member and state='active' and kind='percent' and expires_at>now();
 return doc||jsonb_build_object('voucher_schema',1,
  'vouchers',coalesce((select jsonb_agg(naturecare_private.goal_voucher_public(v) order by v.issued_at desc,v.id)
    from(select * from naturecare_private.marketer_goal_vouchers where member_id=member order by issued_at desc limit 100) v),'[]'::jsonb),
  'voucher_orders',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'order_no',x.order_no,'created_at',x.created_at,
     'delivered_at',x.delivered_at,'base',naturecare_private.goal_voucher_order_base(x.id)) order by x.delivered_at desc,x.id)
    from(select o.* from public.orders o where since is not null and o.membership_id=member and o.status='delivered' and o.created_at>=since
     and not exists(select 1 from naturecare_private.marketer_goal_vouchers u where u.order_id=o.id)
     order by o.delivered_at desc limit 30) x),'[]'::jsonb));
end $$;

create or replace function public.marketer_club_refresh() returns jsonb language plpgsql security definer set search_path='' as $$
declare member uuid:=naturecare_private.member_id();begin
 if member is null then raise exception 'يتطلب عضوية فعالة';end if;
 perform naturecare_private.club_expiry_notice(member);
 perform naturecare_private.goal_voucher_sweep(member);
 return public.marketer_programme();
end $$;

create function public.marketer_redeem_goal_voucher(p_voucher uuid,p_order uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare member uuid:=naturecare_private.member_id();actor uuid:=public.current_business_auth_id();
 v naturecare_private.marketer_goal_vouchers;g public.marketer_sales_goals;p jsonb;o public.orders;credit numeric;begin
 if member is null or p_voucher is null then raise exception 'يتطلب عضوية فعالة';end if;
 perform pg_advisory_xact_lock(61374,hashtext(member::text));
 select * into v from naturecare_private.marketer_goal_vouchers where id=p_voucher for update;
 if not found or v.member_id<>member then raise exception 'القسيمة غير موجودة';end if;
 if v.state='used' then
  if v.order_id is not distinct from p_order then return public.marketer_programme();end if;
  raise exception 'استُخدمت هذه القسيمة من قبل';
 end if;
 if v.expires_at<=now() then raise exception 'انتهت صلاحية القسيمة';end if;
 select * into g from public.marketer_sales_goals where id=v.goal_id;
 p:=naturecare_private.goal_metric_progress(g,member);
 if p is null or (p->>'progress')::bigint<g.target or not (p->>'eligible')::boolean then
  raise exception 'تغيّر استحقاق القسيمة بعد المرتجعات؛ راجعي الإدارة';
 end if;
 if v.kind='fixed' then
  if p_order is not null then raise exception 'هذه القسيمة تُضاف إلى رصيدك دون طلب';end if;
  credit:=v.value;
 else
  if p_order is null then raise exception 'اختاري الطلب الذي تُطبَّق عليه القسيمة';end if;
  select * into o from public.orders where id=p_order for update;
  if not found or o.membership_id is distinct from member then raise exception 'الطلب غير متاح لهذه القسيمة';end if;
  if o.status<>'delivered' or o.created_at<v.issued_at or o.created_at>=v.expires_at then
   raise exception 'تُطبَّق القسيمة على طلب مسلَّم أُنشئ بعد إصدارها وخلال صلاحيتها';
  end if;
  if exists(select 1 from naturecare_private.marketer_goal_vouchers where order_id=p_order) then raise exception 'طُبّقت قسيمة أخرى على هذا الطلب';end if;
  credit:=least(v.cap,round(naturecare_private.goal_voucher_order_base(p_order)*v.value/100,2));
  if credit<=0 then raise exception 'لا قيمة للقسيمة على هذا الطلب';end if;
 end if;
 update naturecare_private.marketer_goal_vouchers set state='used',used_at=now(),order_id=p_order,order_no=o.order_no,amount=credit where id=v.id;
 perform naturecare_private.ledger_add(actor,'marketer','admin_reward',credit,null,v.id,'قسيمة هدف · '||v.title||' · '||v.code,actor,'goal-voucher:'||v.id);
 insert into naturecare_private.marketer_notices(member_id,kind,title,body) values(member,'points','استُخدمت قسيمتك',
  'أُضيف '||to_char(credit,'FM999G999G999G990')||' ل.س إلى رصيدك من القسيمة '||v.code||'.');
 return public.marketer_programme();
end $$;

-- Simulation of a draft goal (unsaved fields as JSON) over the most recent period of the same length.
create function public.admin_goal_simulation(p_goal jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare g public.marketer_sales_goals;span interval;prize numeric:=0;result jsonb;begin
 if not public.is_admin() then raise exception 'غير مسموح';end if;
 g:=jsonb_populate_record(null::public.marketer_sales_goals,coalesce(p_goal,'{}'::jsonb));
 if g.target is null or g.target<=0 or g.metric is null or g.metric not in('units','orders','repeat','variety','improvement','team_orders','points')
   or g.starts_at is null or g.ends_at is null or g.ends_at<=g.starts_at then
  raise exception 'أكملي معيار الهدف ورقمه وفترته قبل المحاكاة';
 end if;
 if g.voucher_kind is not null and (g.voucher_value is null or g.voucher_value<=0 or (g.voucher_kind='percent' and (g.voucher_value>100 or g.voucher_cap is null or g.voucher_cap<=0))) then
  raise exception 'راجعي قيمة القسيمة وحدّها';
 end if;
 span:=least(g.ends_at-g.starts_at,interval '90 days');
 g.id:=coalesce(g.id,'00000000-0000-4000-8000-000000000000'::uuid);
 g.ends_at:=now();g.starts_at:=now()-span;g.minimum_contribution:=coalesce(g.minimum_contribution,1);
 if g.reward_id is not null then select coalesce(company_cost,0) into prize from public.marketer_rewards where id=g.reward_id;end if;
 with audience as(select m.id,m.name from public.marketer_memberships m where m.status='approved' and(g.team_id is null or g.team_id=m.team_id)),
 scored as(select a.id,a.name,naturecare_private.goal_metric_progress(g,a.id) p from audience a),
 flat as(select id,name,coalesce((p->>'progress')::bigint,0) progress,coalesce((p->>'eligible')::boolean,false) eligible from scored),
 ranked as(select f.*,f.progress>=g.target and f.eligible as reached,
   row_number() over(order by (f.progress>=g.target and f.eligible) desc,f.progress desc,f.id) as place from flat f),
 winners as(select r.*,case g.voucher_kind when 'fixed' then g.voucher_value
   when 'percent' then least(g.voucher_cap,round(coalesce((select max(naturecare_private.goal_voucher_order_base(o.id)) from public.orders o
     where o.membership_id=r.id and o.status='delivered' and o.delivered_at>=g.starts_at and o.delivered_at<g.ends_at),0)*g.voucher_value/100,2))
   else 0 end as voucher from ranked r where r.reached and(g.max_winners is null or r.place<=g.max_winners)),
 buckets as(select case when reached then 'reached' when progress>=g.target then 'near' when progress=0 then 'none'
   when progress*4<g.target then 'quarter' when progress*2<g.target then 'half' when progress*4<g.target*3 then 'three' else 'near' end as key,count(*) n from ranked group by 1)
 select jsonb_build_object(
  'window',jsonb_build_object('from',g.starts_at,'to',g.ends_at,'days',round(extract(epoch from span)/86400.0,1)),
  'audience',(select count(*) from flat),
  'reached',(select count(*) from ranked where reached),
  'winners',(select count(*) from winners),
  'capped',g.max_winners is not null and(select count(*) from ranked where reached)>g.max_winners,
  'voucher_cost',coalesce((select sum(voucher) from winners),0),
  'voucher_max',case g.voucher_kind when 'fixed' then g.voucher_value*(select count(*) from winners) when 'percent' then g.voucher_cap*(select count(*) from winners) else 0 end,
  'prize_cost',prize*(select count(*) from winners),
  'total_cost',coalesce((select sum(voucher) from winners),0)+prize*(select count(*) from winners),
  'median',coalesce((select percentile_cont(0.5) within group(order by progress) from flat),0),
  'distribution',(select jsonb_agg(jsonb_build_object('key',k,'count',coalesce((select n from buckets b where b.key=k),0)) order by o)
    from unnest(array['none','quarter','half','three','near','reached']) with ordinality u(k,o)),
  'leaders',coalesce((select jsonb_agg(jsonb_build_object('name',name,'progress',progress,'reached',reached) order by place)
    from ranked where place<=5 and progress>0),'[]'::jsonb)) into result;
 return result;
end $$;

-- The admin programme gains every voucher with its marketer and the voucher totals.
alter function public.admin_marketer_programme() rename to admin_marketer_programme_before_vouchers;
revoke all on function public.admin_marketer_programme_before_vouchers() from public,anon,authenticated;
create function public.admin_marketer_programme() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare doc jsonb;begin
 if not public.is_admin() then raise exception 'غير مسموح';end if;
 doc:=public.admin_marketer_programme_before_vouchers();
 return doc||jsonb_build_object('voucher_schema',1,
  'vouchers',coalesce((select jsonb_agg(naturecare_private.goal_voucher_public(v)||jsonb_build_object('member_id',v.member_id,'marketer',m.name) order by v.issued_at desc,v.id)
    from(select * from naturecare_private.marketer_goal_vouchers order by issued_at desc limit 300) v join public.marketer_memberships m on m.id=v.member_id),'[]'::jsonb),
  'voucher_metrics',jsonb_build_object(
   'issued',(select count(*) from naturecare_private.marketer_goal_vouchers),
   'active',(select count(*) from naturecare_private.marketer_goal_vouchers where state='active' and expires_at>now()),
   'used',(select count(*) from naturecare_private.marketer_goal_vouchers where state='used'),
   'expired',(select count(*) from naturecare_private.marketer_goal_vouchers where state='active' and expires_at<=now()),
   'credited',coalesce((select sum(amount) from naturecare_private.marketer_goal_vouchers where state='used'),0)));
end $$;

-- Owner restore keeps vouchers like the rest of the private points ledger (scripts/backup/operations.py). A voucher
-- whose membership is not in the snapshot goes with it; an applied order that is not in the snapshot keeps its number.
create function naturecare_private.goal_voucher_restore_repair() returns void language plpgsql security definer set search_path='' as $$
begin
 delete from naturecare_private.marketer_goal_vouchers v where not exists(select 1 from public.marketer_memberships m where m.id=v.member_id);
 update naturecare_private.marketer_goal_vouchers v set order_id=null where order_id is not null and not exists(select 1 from public.orders o where o.id=v.order_id);
end $$;
alter function naturecare_private.club_restore_repair() rename to club_restore_repair_before_vouchers;
create function naturecare_private.club_restore_repair() returns void language plpgsql security definer set search_path='' as $$
begin
 perform naturecare_private.club_restore_repair_before_vouchers();
 perform naturecare_private.goal_voucher_restore_repair();
end $$;

revoke all on function naturecare_private.goal_metric_progress(public.marketer_sales_goals,uuid),
 naturecare_private.club_goal_progress(uuid,uuid),naturecare_private.goal_voucher_order_base(uuid),
 naturecare_private.goal_voucher_public(naturecare_private.marketer_goal_vouchers),naturecare_private.goal_voucher_issue(uuid,uuid),
 naturecare_private.goal_vouchers_on_delivery(),naturecare_private.goal_voucher_sweep(uuid),
 naturecare_private.goal_voucher_restore_repair(),naturecare_private.club_restore_repair(),
 naturecare_private.club_restore_repair_before_vouchers() from public,anon,authenticated;
revoke all on function public.marketer_programme(),public.marketer_club_refresh(),public.marketer_redeem_goal_voucher(uuid,uuid),
 public.admin_goal_simulation(jsonb),public.admin_marketer_programme() from public,anon;
grant execute on function public.marketer_programme(),public.marketer_club_refresh(),public.marketer_redeem_goal_voucher(uuid,uuid),
 public.admin_goal_simulation(jsonb),public.admin_marketer_programme() to authenticated;
notify pgrst,'reload schema';
commit;
