begin;
-- NatureCare Club admin controls (owner's request of 2 December 2026). Contract: docs/club-admin-contract.md.
--
--  1. Manual vouchers live in the goal voucher table (source 'manual', no goal, a mandatory reason), so the marketer
--     programme lists them and marketer_redeem_goal_voucher redeems them exactly like goal vouchers. A percent voucher
--     may have no cap and a minimum order value. Any active voucher can be cancelled or have its expiry extended.
--  2. Manual points adjustments. An addition is a points lot of its own (source 'adjustment', normal validity unless
--     an expiry is given), so availability, expiry, redemption and debt settlement treat it like earned points. A
--     deduction is taken at once from available lots (soonest expiry first) and is refused when it exceeds the
--     available balance; adjustments never create a points debt (the debt semantics of returns are unchanged).
--     Adjustments count in tier progress (level_points) within the level window, never below zero.
--  3. Member ledger, members list and vouchers list for the console.
--  4. Store offers gain an order, a highlight badge and archiving. Archived offers leave the marketer store.
--  5. admin_marketer_programme().metrics gains honest 30-day redemption windows, claim stage counts and the club start;
--     its voucher_metrics come from the same function as admin_club_vouchers(source=>'goal').
-- Every admin write is idempotent on p_operation (naturecare_private.club_admin_operations), takes the marketer lock
-- used by every points writer (61374), is audited in commerce_audit_log and tells the marketer in her notices.

-- ---------------------------------------------------------------------------------------------------------------
-- Operations journal: one row per admin write, replayed instead of repeated.
create table naturecare_private.club_admin_operations(
 id uuid primary key,
 actor uuid not null,
 kind text not null check(kind in('issue_vouchers','voucher_cancel','voucher_extend','adjust_points','duplicate_reward')),
 member_id uuid,
 target uuid,
 reason text,
 detail jsonb not null default '{}'::jsonb,
 result jsonb not null,
 created_at timestamptz not null default now()
);
create index club_admin_operations_member on naturecare_private.club_admin_operations(member_id,created_at desc);
create index club_admin_operations_target on naturecare_private.club_admin_operations(target,created_at desc);

-- ---------------------------------------------------------------------------------------------------------------
-- 2. Points adjustments and the lots they create.
create table naturecare_private.marketer_point_adjustments(
 id uuid primary key default gen_random_uuid(),
 member_id uuid not null references public.marketer_memberships(id),
 points bigint not null check(points<>0 and abs(points)<=1000000),
 reason text not null check(length(btrim(reason)) between 3 and 300),
 expires_at timestamptz,
 applied bigint not null default 0 check(applied>=0),
 debt_added bigint not null default 0 check(debt_added=0),
 actor uuid,
 operation_id uuid not null unique,
 created_at timestamptz not null default now(),
 check(points>0 or expires_at is null),
 check(points<0 or (applied=0 and debt_added=0)),
 check(points>0 or applied=-points)
);
create index marketer_point_adjustments_member on naturecare_private.marketer_point_adjustments(member_id,created_at desc);

-- A lot is keyed by order_id. An adjustment lot uses the adjustment id as its key; each kind keeps a real foreign key
-- through a generated column, so the existing writers (redeem, settle debt, reward decision) work unchanged.
do $$declare k text;begin
 for k in select conname from pg_constraint where conrelid='naturecare_private.marketer_point_lots'::regclass and contype='f'
   and confrelid='public.orders'::regclass loop
  execute format('alter table naturecare_private.marketer_point_lots drop constraint %I',k);
 end loop;
end $$;
alter table naturecare_private.marketer_point_lots
 add column source text not null default 'order' check(source in('order','adjustment'));
alter table naturecare_private.marketer_point_lots
 add column order_ref uuid generated always as (case when source='order' then order_id end) stored
  constraint marketer_point_lots_order_ref_fkey references public.orders(id) on delete restrict,
 add column adjustment_ref uuid generated always as (case when source='adjustment' then order_id end) stored
  constraint marketer_point_lots_adjustment_ref_fkey references naturecare_private.marketer_point_adjustments(id);

-- ---------------------------------------------------------------------------------------------------------------
-- 1. Manual vouchers in the goal voucher table.
do $$declare k record;dropped int:=0;begin
 for k in select conname,pg_get_constraintdef(oid) d from pg_constraint
   where conrelid='naturecare_private.marketer_goal_vouchers'::regclass and contype='c' loop
  if k.d like '%(kind = ''percent''::text) = (cap IS NOT NULL)%' or (k.d like '%state%' and k.d like '%''used''::text%' and k.d not like '%used_at%') then
   execute format('alter table naturecare_private.marketer_goal_vouchers drop constraint %I',k.conname);dropped:=dropped+1;
  end if;
 end loop;
 if dropped<>2 then raise exception 'unexpected marketer_goal_vouchers constraints (%)',dropped;end if;
end $$;
alter table naturecare_private.marketer_goal_vouchers
 alter column goal_id drop not null,
 add column source text not null default 'goal' check(source in('goal','manual')),
 add column reason text check(reason is null or length(btrim(reason)) between 3 and 300),
 add column min_order numeric(14,2),
 add column issued_by uuid,
 add column operation_id uuid,
 add column cancelled_at timestamptz,
 add column cancelled_by uuid,
 add column cancel_reason text check(cancel_reason is null or length(btrim(cancel_reason)) between 3 and 300),
 add constraint marketer_goal_vouchers_state_check check(state in('active','used','cancelled')),
 add constraint marketer_goal_vouchers_cancelled check((state='cancelled')=(cancelled_at is not null)),
 add constraint marketer_goal_vouchers_source check((source='goal')=(goal_id is not null) and (source='goal' or reason is not null)),
 add constraint marketer_goal_vouchers_cap check(kind='percent' or cap is null),
 add constraint marketer_goal_vouchers_goal_cap check(source<>'goal' or (kind='percent')=(cap is not null)),
 add constraint marketer_goal_vouchers_percent check(kind<>'percent' or value<=100),
 add constraint marketer_goal_vouchers_min_order check(min_order is null or (kind='percent' and min_order>0)),
 add constraint marketer_goal_vouchers_operation unique(operation_id,member_id);
create index marketer_goal_vouchers_recent on naturecare_private.marketer_goal_vouchers(issued_at desc,id);

-- What the marketer sees: no staff identities or operation keys, and the derived status includes cancelled.
create or replace function naturecare_private.goal_voucher_public(v naturecare_private.marketer_goal_vouchers) returns jsonb
language sql stable set search_path='' as $$
 select (to_jsonb(v)-'member_id'-'issued_by'-'cancelled_by'-'operation_id')||jsonb_build_object('status',
  case when v.state='used' then 'used' when v.state='cancelled' then 'cancelled' when v.expires_at<=now() then 'expired' else 'active' end)
$$;

-- Redemption: unchanged for goal vouchers; a manual voucher has no goal to re-check, a cancelled one is refused and a
-- percent voucher honours its minimum order and may have no cap.
create or replace function public.marketer_redeem_goal_voucher(p_voucher uuid,p_order uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare member uuid:=naturecare_private.member_id();actor uuid:=public.current_business_auth_id();
 v naturecare_private.marketer_goal_vouchers;g public.marketer_sales_goals;p jsonb;o public.orders;credit numeric;base numeric;begin
 if member is null or p_voucher is null then raise exception 'يتطلب عضوية فعالة';end if;
 perform pg_advisory_xact_lock(61374,hashtext(member::text));
 select * into v from naturecare_private.marketer_goal_vouchers where id=p_voucher for update;
 if not found or v.member_id<>member then raise exception 'القسيمة غير موجودة';end if;
 if v.state='used' then
  if v.order_id is not distinct from p_order then return public.marketer_programme();end if;
  raise exception 'استُخدمت هذه القسيمة من قبل';
 end if;
 if v.state='cancelled' then raise exception 'أُلغيت هذه القسيمة';end if;
 if v.expires_at<=now() then raise exception 'انتهت صلاحية القسيمة';end if;
 if v.goal_id is not null then
  select * into g from public.marketer_sales_goals where id=v.goal_id;
  p:=naturecare_private.goal_metric_progress(g,member);
  if p is null or (p->>'progress')::bigint<g.target or not (p->>'eligible')::boolean then
   raise exception 'تغيّر استحقاق القسيمة بعد المرتجعات؛ راجعي الإدارة';
  end if;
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
  base:=naturecare_private.goal_voucher_order_base(p_order);
  if v.min_order is not null and base<v.min_order then
   raise exception 'قيمة الطلب أقل من الحد الأدنى للقسيمة (% ل.س)',to_char(v.min_order,'FM999G999G999G990');
  end if;
  credit:=round(base*v.value/100,2);
  if v.cap is not null then credit:=least(v.cap,credit);end if;
  if credit<=0 then raise exception 'لا قيمة للقسيمة على هذا الطلب';end if;
 end if;
 update naturecare_private.marketer_goal_vouchers set state='used',used_at=now(),order_id=p_order,order_no=o.order_no,amount=credit where id=v.id;
 perform naturecare_private.ledger_add(actor,'marketer','admin_reward',credit,null,v.id,
  case when v.source='goal' then 'قسيمة هدف · ' else 'قسيمة · ' end||v.title||' · '||v.code,actor,'goal-voucher:'||v.id);
 insert into naturecare_private.marketer_notices(member_id,kind,title,body) values(member,'points','استُخدمت قسيمتك',
  'أُضيف '||to_char(credit,'FM999G999G999G990')||' ل.س إلى رصيدك من القسيمة '||v.code||'.');
 return public.marketer_programme();
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- 4. Store offers: order, badge and archive.
alter table public.marketer_rewards
 add column sort_order int,
 add column badge text check(badge is null or badge in('featured','new','limited')),
 add column archived_at timestamptz;
update public.marketer_rewards r set sort_order=x.n*10 from(select id,row_number() over(order by points,id) n from public.marketer_rewards) x where x.id=r.id;
-- Nullable only for rows written with triggers off (owner restore); they sort last.
alter table public.marketer_rewards add constraint marketer_rewards_archived_inactive check(archived_at is null or not active);
create index marketer_rewards_store on public.marketer_rewards(sort_order,points,id) where archived_at is null;

-- New offers go last; archiving switches an offer off, and switching an archived offer on brings it back.
create function naturecare_private.club_reward_shape() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.sort_order is null then
  if tg_op='UPDATE' then new.sort_order:=old.sort_order;
  else select coalesce(max(sort_order),0)+10 into new.sort_order from public.marketer_rewards;end if;
 end if;
 if new.archived_at is not null and (tg_op='INSERT' or old.archived_at is null) then new.active:=false;
 elsif new.active and new.archived_at is not null then new.archived_at:=null;
 end if;
 return new;
end $$;
create trigger club_reward_shape before insert or update on public.marketer_rewards
 for each row execute function naturecare_private.club_reward_shape();

-- ---------------------------------------------------------------------------------------------------------------
-- Tier progress: delivered sales (lots not reversed) earned in the level window plus every admin adjustment made in
-- that window (additions raise it, deductions lower it), never below zero. The single source for the marketer
-- programme, the members list and the member ledger.
create function naturecare_private.club_level_points(p_member uuid) returns bigint language sql stable security definer set search_path='' as $$
 with w as(select now()-make_interval(days=>coalesce((select level_days from public.marketer_programme_settings where id),30)) since)
 select greatest(0,
  coalesce((select sum(l.earned) from naturecare_private.marketer_point_lots l,w where l.member_id=p_member and l.source='order' and l.reversed_at is null and l.earned_at>=w.since),0)
  +coalesce((select sum(a.points) from naturecare_private.marketer_point_adjustments a,w where a.member_id=p_member and a.created_at>=w.since),0))::bigint
$$;

-- Marketer programme: store offers in the admin's order without archived ones, tier progress including admin
-- adjustments (naturecare_private.club_level_points), and her points adjustments for the history.
alter function public.marketer_programme() rename to marketer_programme_before_admin_controls;
revoke all on function public.marketer_programme_before_admin_controls() from public,anon,authenticated;
create function public.marketer_programme() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare member uuid:=naturecare_private.member_id();doc jsonb;begin
 doc:=public.marketer_programme_before_admin_controls();
 return doc||jsonb_build_object('club_admin_schema',1,
  'rewards',coalesce((select jsonb_agg(to_jsonb(r)-'company_cost'-'archived_at' order by r.sort_order,r.points,r.id) from public.marketer_rewards r
    where r.active and r.archived_at is null and(r.starts_at is null or r.starts_at<=now()) and(r.ends_at is null or r.ends_at>now())),'[]'::jsonb),
  'level_points',naturecare_private.club_level_points(member),
  'point_adjustments',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'points',a.points,'reason',a.reason,'created_at',a.created_at,
     'expires_at',coalesce(l.expires_at,a.expires_at),'remaining',l.remaining,'applied',a.applied,'debt_added',a.debt_added) order by a.created_at desc,a.id)
    from(select * from naturecare_private.marketer_point_adjustments where member_id=member order by created_at desc limit 100) a
    left join naturecare_private.marketer_point_lots l on l.order_id=a.id and l.source='adjustment'),'[]'::jsonb));
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- Shared helpers.
create function naturecare_private.club_admin_replay(p_operation uuid,p_kind text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare op naturecare_private.club_admin_operations;begin
 if p_operation is null then raise exception 'محاولة غير صالحة';end if;
 perform pg_advisory_xact_lock(61376,hashtext(p_operation::text));
 select * into op from naturecare_private.club_admin_operations where id=p_operation;
 if not found then return null;end if;
 if op.kind<>p_kind or op.actor is distinct from public.current_business_auth_id() then raise exception 'محاولة غير صالحة';end if;
 return op.result||jsonb_build_object('replayed',true);
end $$;

create function naturecare_private.club_voucher_code() returns text language plpgsql volatile security definer set search_path='' as $$
declare h text;c text;begin
 loop
  h:=upper(replace(gen_random_uuid()::text,'-',''));c:='NC-'||substr(h,1,4)||'-'||substr(h,5,4);
  exit when not exists(select 1 from naturecare_private.marketer_goal_vouchers where code=c);
 end loop;
 return c;
end $$;

create function naturecare_private.club_damascus_date(p timestamptz) returns text language sql stable set search_path='' as $$
 select to_char(p at time zone 'Asia/Damascus','DD/MM/YYYY')
$$;

-- Tier of a marketer from her level points (sales and admin adjustments in the level window), with the gap to the next tier.
create function naturecare_private.club_member_level(p_member uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare days int;n bigint;t public.marketer_club_tiers;nxt public.marketer_club_tiers;begin
 select coalesce(level_days,30) into days from public.marketer_programme_settings where id;
 n:=naturecare_private.club_level_points(p_member);
 select * into t from public.marketer_club_tiers where threshold<=n order by threshold desc limit 1;
 select * into nxt from public.marketer_club_tiers where threshold>n order by threshold limit 1;
 return jsonb_build_object('level_days',coalesce(days,30),'level_points',n,
  'tier',case when t.id is null then null else jsonb_build_object('id',t.id,'title',t.title,'threshold',t.threshold) end,
  'next_tier',case when nxt.id is null then null else jsonb_build_object('id',nxt.id,'title',nxt.title,'threshold',nxt.threshold,'gap',nxt.threshold-n) end);
end $$;

create function naturecare_private.club_member_summary(p_member uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
  'available',coalesce((select sum(remaining) from naturecare_private.marketer_point_lots where member_id=p_member and reversed_at is null and(expires_at is null or expires_at>now())),0),
  'reserved',coalesce((select sum(cost) from naturecare_private.marketer_reward_claims where member_id=p_member and state='pending'),0),
  'earned',coalesce((select sum(earned) from naturecare_private.marketer_point_lots where member_id=p_member and source='order' and reversed_at is null),0),
  'reversed',coalesce((select sum(earned) from naturecare_private.marketer_point_lots where member_id=p_member and source='order' and reversed_at is not null),0),
  'redeemed',coalesce((select sum(cost) from naturecare_private.marketer_reward_claims where member_id=p_member and state='fulfilled'),0),
  'expired',coalesce((select sum(remaining) from naturecare_private.marketer_point_lots where member_id=p_member and reversed_at is null and expires_at<=now()),0),
  'expiring_30',coalesce((select sum(remaining) from naturecare_private.marketer_point_lots where member_id=p_member and reversed_at is null and expires_at>now() and expires_at<=now()+interval '30 days'),0),
  'next_expiry',(select min(expires_at) from naturecare_private.marketer_point_lots where member_id=p_member and remaining>0 and reversed_at is null and expires_at>now()),
  'adjusted_in',coalesce((select sum(points) from naturecare_private.marketer_point_adjustments where member_id=p_member and points>0),0),
  'adjusted_out',coalesce((select -sum(points) from naturecare_private.marketer_point_adjustments where member_id=p_member and points<0),0),
  'debt',coalesce((select points from naturecare_private.marketer_point_debts where member_id=p_member),0),
  'expected',coalesce((select sum(i.qty::bigint*c.marketer_points) from public.orders o join public.order_items i on i.order_id=o.id join public.order_item_capital c on c.item_id=i.id
    where o.membership_id=p_member and o.status not in('delivered','returned','cancelled')),0),
  'vouchers_active',(select count(*) from naturecare_private.marketer_goal_vouchers where member_id=p_member and state='active' and expires_at>now()),
  'vouchers_credited',coalesce((select sum(amount) from naturecare_private.marketer_goal_vouchers where member_id=p_member and state='used'),0))
  ||naturecare_private.club_member_level(p_member)
$$;

create function naturecare_private.club_voucher_admin(v naturecare_private.marketer_goal_vouchers) returns jsonb language sql stable security definer set search_path='' as $$
 select naturecare_private.goal_voucher_public(v)||jsonb_build_object('member_id',v.member_id,'issued_by',v.issued_by,'cancelled_by',v.cancelled_by,
  'marketer',m.name,'phone',m.phone,'team_id',m.team_id,'team',t.name,'goal',g.title)
 from public.marketer_memberships m left join public.sales_teams t on t.id=m.team_id left join public.marketer_sales_goals g on g.id=v.goal_id
 where m.id=v.member_id
$$;

create function naturecare_private.club_like(p text) returns text language sql immutable set search_path='' as $$
 select '%'||replace(replace(replace(p,'\','\\'),'%','\%'),'_','\_')||'%'
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Issue manual vouchers to several marketers (and optionally every approved member of a team) in one call.
create function public.admin_club_issue_vouchers(p_marketers uuid[],p_kind text,p_value numeric,p_cap numeric,p_min_order numeric,
 p_expires_at timestamptz,p_title text,p_reason text,p_operation uuid,p_team uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.current_business_auth_id();prior jsonb;members uuid[];m uuid;v naturecare_private.marketer_goal_vouchers;
 issued jsonb:='[]'::jsonb;title text:=coalesce(nullif(btrim(p_title),''),'قسيمة من NatureCare');why text:=nullif(btrim(p_reason),'');result jsonb;begin
 if not public.is_admin() then raise exception 'غير مسموح';end if;
 prior:=naturecare_private.club_admin_replay(p_operation,'issue_vouchers');
 if prior is not null then return prior;end if;
 if p_kind is null or p_kind not in('fixed','percent') then raise exception 'اختاري نوع القسيمة: مبلغ ثابت أو نسبة من الطلب';end if;
 if p_kind='fixed' and (p_value is null or p_value<=0 or p_value>100000000 or round(p_value,2)<>p_value) then raise exception 'أدخلي مبلغ القسيمة';end if;
 if p_kind='fixed' and (p_cap is not null or p_min_order is not null) then raise exception 'الحد الأعلى والحد الأدنى للطلب لقسيمة النسبة فقط';end if;
 if p_kind='percent' and (p_value is null or p_value<=0 or p_value>100 or round(p_value,2)<>p_value) then raise exception 'نسبة القسيمة بين 0.01 و100';end if;
 if p_kind='percent' and ((p_cap is not null and (p_cap<=0 or p_cap>100000000)) or (p_min_order is not null and (p_min_order<=0 or p_min_order>100000000))) then
  raise exception 'راجعي الحد الأعلى للقسيمة والحد الأدنى للطلب';
 end if;
 if p_expires_at is null or p_expires_at<=now()+interval '1 hour' or p_expires_at>now()+interval '730 days' then
  raise exception 'تاريخ انتهاء القسيمة بين ساعة وسنتين من الآن';
 end if;
 if length(title)>120 then raise exception 'عنوان القسيمة طويل';end if;
 if why is null or length(why)<3 or length(why)>300 then raise exception 'اكتبي سبب القسيمة (3 إلى 300 حرف)';end if;
 select coalesce(array_agg(distinct x order by x),'{}') into members from(
  select unnest(coalesce(p_marketers,'{}'::uuid[])) x
  union select id from public.marketer_memberships where p_team is not null and team_id=p_team and status='approved') s where x is not null;
 if cardinality(members)=0 then raise exception 'اختاري مسوّقة واحدة على الأقل';end if;
 if cardinality(members)>500 then raise exception 'الحد 500 مسوّقة في العملية الواحدة';end if;
 if p_team is not null and not exists(select 1 from public.sales_teams where id=p_team) then raise exception 'الفريق غير موجود';end if;
 if (select count(*) from public.marketer_memberships where id=any(members) and status='approved')<>cardinality(members) then
  raise exception 'بعض المسوّقات المختارات غير موجودات أو غير مفعّلات';
 end if;
 foreach m in array members loop
  perform pg_advisory_xact_lock(61374,hashtext(m::text));
  insert into naturecare_private.marketer_goal_vouchers(code,goal_id,member_id,title,kind,value,cap,min_order,expires_at,source,reason,issued_by,operation_id)
   values(naturecare_private.club_voucher_code(),null,m,title,p_kind,p_value,case when p_kind='percent' then p_cap end,case when p_kind='percent' then p_min_order end,
    p_expires_at,'manual',why,actor,p_operation) returning * into v;
  insert into naturecare_private.marketer_notices(member_id,kind,title,body) values(m,'points','حصلتِ على قسيمة',
   '«'||title||'» · '||why||'. قسيمتك '||v.code||' صالحة حتى '||naturecare_private.club_damascus_date(v.expires_at)||'. تجدينها في قسائمي.');
  issued:=issued||jsonb_build_array(jsonb_build_object('id',v.id,'code',v.code,'marketer_id',m));
 end loop;
 result:=jsonb_build_object('issued',issued,'count',jsonb_array_length(issued));
 insert into naturecare_private.club_admin_operations(id,actor,kind,member_id,reason,detail,result)
  values(p_operation,actor,'issue_vouchers',case when cardinality(members)=1 then members[1] end,why,
   jsonb_build_object('kind',p_kind,'value',p_value,'cap',p_cap,'min_order',p_min_order,'expires_at',p_expires_at,'title',title,'team_id',p_team),result);
 return result;
end $$;

-- Cancel an active voucher, or move its expiry later (also revives an expired, unused voucher).
create function public.admin_club_voucher_action(p_voucher uuid,p_action text,p_expires_at timestamptz,p_reason text,p_operation uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.current_business_auth_id();prior jsonb;v naturecare_private.marketer_goal_vouchers;owner uuid;why text:=nullif(btrim(p_reason),'');
 kind text;result jsonb;previous timestamptz;begin
 if not public.is_admin() then raise exception 'غير مسموح';end if;
 if p_action is null or p_action not in('cancel','extend') then raise exception 'إجراء غير صالح';end if;
 kind:='voucher_'||p_action;
 prior:=naturecare_private.club_admin_replay(p_operation,kind);
 if prior is not null then return prior;end if;
 select member_id into owner from naturecare_private.marketer_goal_vouchers where id=p_voucher;
 if owner is null then raise exception 'القسيمة غير موجودة';end if;
 perform pg_advisory_xact_lock(61374,hashtext(owner::text));
 select * into v from naturecare_private.marketer_goal_vouchers where id=p_voucher for update;
 if v.state='used' then raise exception 'استُخدمت القسيمة؛ لا يمكن تعديلها';end if;
 if v.state='cancelled' then raise exception 'القسيمة ملغاة من قبل';end if;
 if why is not null and (length(why)<3 or length(why)>300) then raise exception 'السبب بين 3 و300 حرف';end if;
 previous:=v.expires_at;
 if p_action='cancel' then
  if why is null then raise exception 'اكتبي سبب الإلغاء';end if;
  update naturecare_private.marketer_goal_vouchers set state='cancelled',cancelled_at=now(),cancelled_by=actor,cancel_reason=why where id=v.id returning * into v;
  insert into naturecare_private.marketer_notices(member_id,kind,title,body) values(v.member_id,'points','أُلغيت قسيمة',
   'أُلغيت القسيمة '||v.code||' («'||v.title||'»): '||why||'.');
 else
  if p_expires_at is null or p_expires_at<=now()+interval '1 hour' or p_expires_at<=v.expires_at or p_expires_at>now()+interval '730 days' then
   raise exception 'اختاري تاريخاً بعد الصلاحية الحالية وبعد ساعة من الآن، وخلال سنتين';
  end if;
  update naturecare_private.marketer_goal_vouchers set expires_at=p_expires_at where id=v.id returning * into v;
  insert into naturecare_private.marketer_notices(member_id,kind,title,body) values(v.member_id,'points','مُدّدت صلاحية قسيمتك',
   'القسيمة '||v.code||' («'||v.title||'») صالحة الآن حتى '||naturecare_private.club_damascus_date(v.expires_at)||'.');
 end if;
 result:=jsonb_build_object('voucher',naturecare_private.club_voucher_admin(v));
 insert into naturecare_private.club_admin_operations(id,actor,kind,member_id,target,reason,detail,result)
  values(p_operation,actor,kind,v.member_id,v.id,why,jsonb_build_object('from',previous,'to',v.expires_at),result);
 return result;
end $$;

-- Add (a lot of its own) or deduct (from available lots, soonest expiry first; refused above the available balance) points.
create function public.admin_club_adjust_points(p_marketer uuid,p_points integer,p_reason text,p_expires_at timestamptz,p_operation uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.current_business_auth_id();prior jsonb;why text:=nullif(btrim(p_reason),'');a naturecare_private.marketer_point_adjustments;
 days int;expiry timestamptz;need bigint;used bigint;lot record;result jsonb;available bigint;begin
 if not public.is_admin() then raise exception 'غير مسموح';end if;
 prior:=naturecare_private.club_admin_replay(p_operation,'adjust_points');
 if prior is not null then return prior;end if;
 if p_points is null or p_points=0 or abs(p_points)>1000000 then raise exception 'أدخلي عدد نقاط غير صفري حتى مليون';end if;
 if why is null or length(why)<3 or length(why)>300 then raise exception 'اكتبي سبب التعديل (3 إلى 300 حرف)';end if;
 if p_points<0 and p_expires_at is not null then raise exception 'تاريخ الانتهاء للنقاط المضافة فقط';end if;
 if p_expires_at is not null and (p_expires_at<=now()+interval '1 day' or p_expires_at>now()+interval '1825 days') then
  raise exception 'تاريخ انتهاء النقاط بين يوم وخمس سنوات من الآن';
 end if;
 if not exists(select 1 from public.marketer_memberships where id=p_marketer and status in('approved','suspended')) then raise exception 'المسوّقة غير موجودة';end if;
 perform pg_advisory_xact_lock(61374,hashtext(p_marketer::text));
 if p_points>0 then
  select validity_days into days from public.marketer_programme_settings where id;
  expiry:=coalesce(p_expires_at,case when days is not null then now()+make_interval(days=>days) end);
  insert into naturecare_private.marketer_point_adjustments(member_id,points,reason,expires_at,actor,operation_id)
   values(p_marketer,p_points,why,expiry,actor,p_operation) returning * into a;
  insert into naturecare_private.marketer_point_lots(order_id,member_id,earned,remaining,earned_at,expires_at,source)
   values(a.id,p_marketer,p_points,p_points,now(),expiry,'adjustment');
  perform naturecare_private.marketer_settle_debt(p_marketer);
 else
  -- An outstanding return debt is settled first, as before any redemption. Her lots stay locked until commit, so no
  -- concurrent redemption or settlement can spend the points between the check and the deduction.
  perform naturecare_private.marketer_settle_debt(p_marketer);
  perform 1 from naturecare_private.marketer_point_lots where member_id=p_marketer for update;
  select coalesce(sum(remaining),0) into available from naturecare_private.marketer_point_lots
   where member_id=p_marketer and reversed_at is null and(expires_at is null or expires_at>now());
  need:=-p_points;
  if need>available then
   raise exception 'لا يمكن خصم % نقطة: الرصيد المتاح % نقطة فقط.',
    need,available;
  end if;
  insert into naturecare_private.marketer_point_adjustments(member_id,points,reason,actor,operation_id,applied)
   values(p_marketer,p_points,why,actor,p_operation,need) returning * into a;
  for lot in select order_id,remaining from naturecare_private.marketer_point_lots where member_id=p_marketer and reversed_at is null
    and remaining>0 and(expires_at is null or expires_at>now()) order by expires_at nulls last,earned_at,order_id loop
   used:=least(need,lot.remaining);
   update naturecare_private.marketer_point_lots set remaining=remaining-used where order_id=lot.order_id;
   need:=need-used;
   exit when need=0;
  end loop;
 end if;
 select coalesce(sum(remaining),0) into available from naturecare_private.marketer_point_lots where member_id=p_marketer and reversed_at is null and(expires_at is null or expires_at>now());
 insert into naturecare_private.marketer_notices(member_id,kind,title,body) values(p_marketer,'points','تعديل على نقاطك',
  case when p_points>0 then 'أُضيفت '||p_points||' نقطة إلى رصيدك'||coalesce(' صالحة حتى '||naturecare_private.club_damascus_date(expiry),'')
   else 'خُصمت '||(-p_points)||' نقطة من رصيدك' end||': '||why||'.');
 result:=jsonb_build_object('adjustment_id',a.id,'points',a.points,'expires_at',a.expires_at,'applied',a.applied,'debt_added',a.debt_added,
  'available',available,'debt',coalesce((select points from naturecare_private.marketer_point_debts where member_id=p_marketer),0));
 insert into naturecare_private.club_admin_operations(id,actor,kind,member_id,target,reason,detail,result)
  values(p_operation,actor,'adjust_points',p_marketer,a.id,why,jsonb_build_object('points',p_points,'expires_at',p_expires_at),result);
 return result;
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- Members list.
create function public.admin_club_members(p_query text default null,p_team uuid default null,p_offset int default 0,p_limit int default 50) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare q text:=nullif(btrim(coalesce(p_query,'')),'');digits text;lim int:=coalesce(p_limit,50);off int:=coalesce(p_offset,0);result jsonb;begin
 if not public.is_admin() then raise exception 'غير مسموح';end if;
 if lim<1 or lim>200 or off<0 then raise exception 'حدود الصفحة غير صالحة';end if;
 if length(coalesce(q,''))>120 then raise exception 'نص البحث طويل';end if;
 digits:=regexp_replace(coalesce(q,''),'[^0-9]','','g');
 with base as(
  select m.id,m.name,m.phone,m.status,m.team_id,t.name team from public.marketer_memberships m left join public.sales_teams t on t.id=m.team_id
  where m.status in('approved','suspended') and(p_team is null or m.team_id=p_team)
   and(q is null or m.name ilike naturecare_private.club_like(q) or t.name ilike naturecare_private.club_like(q)
    or(length(digits)>=3 and regexp_replace(coalesce(m.phone,''),'[^0-9]','','g') like '%'||digits||'%'))),
 page as(select b.*,count(*) over() total from base b order by b.name,b.id offset off limit lim)
 select jsonb_build_object('total',coalesce((select max(total) from page),(select count(*) from base)),'offset',off,'limit',lim,
  'rows',coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'phone',p.phone,'status',p.status,'team_id',p.team_id,'team',p.team,
   'available',coalesce((select sum(remaining) from naturecare_private.marketer_point_lots l where l.member_id=p.id and l.reversed_at is null and(l.expires_at is null or l.expires_at>now())),0),
   'debt',coalesce((select points from naturecare_private.marketer_point_debts d where d.member_id=p.id),0),
   'tier',lv->'tier','level_points',(lv->>'level_points')::bigint,
   'active_vouchers',(select count(*) from naturecare_private.marketer_goal_vouchers v where v.member_id=p.id and v.state='active' and v.expires_at>now()),
   'last_activity',(select max(x) from(values
     ((select max(earned_at) from naturecare_private.marketer_point_lots l where l.member_id=p.id)),
     ((select max(created_at) from naturecare_private.marketer_reward_claims c where c.member_id=p.id)),
     ((select max(greatest(v.issued_at,v.used_at,v.cancelled_at)) from naturecare_private.marketer_goal_vouchers v where v.member_id=p.id)),
     ((select max(created_at) from naturecare_private.marketer_point_adjustments a where a.member_id=p.id))) s(x)))
   order by p.name,p.id),'[]'::jsonb)) into result
 from page p cross join lateral(select naturecare_private.club_member_level(p.id) lv) l;
 return result;
end $$;

-- One marketer's club ledger: summary, vouchers and the full history, newest first.
create function public.admin_club_member(p_marketer uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare m record;begin
 if not public.is_admin() then raise exception 'غير مسموح';end if;
 select x.id,x.name,x.phone,x.status,x.team_id,t.name team into m from public.marketer_memberships x left join public.sales_teams t on t.id=x.team_id where x.id=p_marketer;
 if m.id is null then raise exception 'المسوّقة غير موجودة';end if;
 return jsonb_build_object('member',jsonb_build_object('id',m.id,'name',m.name,'phone',m.phone,'status',m.status,'team_id',m.team_id,'team',m.team),
  'summary',naturecare_private.club_member_summary(p_marketer),
  'vouchers',coalesce((select jsonb_agg(naturecare_private.club_voucher_admin(v) order by v.issued_at desc,v.id)
    from naturecare_private.marketer_goal_vouchers v where v.member_id=p_marketer),'[]'::jsonb),
  'history',coalesce((select jsonb_agg(to_jsonb(h) order by h.at desc,h.kind,h.ref) from(
   with lots as(select l.*,o.order_no,
     coalesce((select sum(i.qty::bigint*c.club_bonus_points) from public.order_items i join public.order_item_capital c on c.item_id=i.id where i.order_id=l.order_id),0) bonus,
     (select string_agg(distinct x->>'title','، ') from public.order_items i join public.order_item_capital c on c.item_id=i.id cross join jsonb_array_elements(c.club_campaigns) x where i.order_id=l.order_id) campaigns
    from naturecare_private.marketer_point_lots l left join public.orders o on o.id=l.order_id where l.member_id=p_marketer and l.source='order')
   select earned_at at,'earned' kind,greatest(earned-least(bonus,earned),0) points,null::numeric amount,'نقاط طلب #'||order_no title,null::text reason,order_id ref,order_no from lots
   union all select earned_at,'campaign',least(bonus,earned),null,'حملة نقاط · '||coalesce(campaigns,'')||' · طلب #'||order_no,null,order_id,order_no from lots where bonus>0
   union all select reversed_at,'reversed',-earned,null,'عكس نقاط طلب #'||order_no,'مرتجع',order_id,order_no from lots where reversed_at is not null
   union all select l.expires_at,'expired',-l.remaining,null,case when l.source='order' then 'انتهاء نقاط طلب #'||o.order_no else 'انتهاء نقاط مضافة' end,null,l.order_id,o.order_no
    from naturecare_private.marketer_point_lots l left join public.orders o on o.id=l.order_id
    where l.member_id=p_marketer and l.reversed_at is null and l.remaining>0 and l.expires_at<=now()
   union all select created_at,'adjustment',points,null,case when points>0 then 'إضافة نقاط من الإدارة' else 'خصم نقاط من الإدارة' end,reason,id,null
    from naturecare_private.marketer_point_adjustments where member_id=p_marketer
   union all select created_at,'redeemed',-cost,null,reward_name,note,id,null from naturecare_private.marketer_reward_claims where member_id=p_marketer
   union all select decided_at,'released',cost,null,'تحرير حجز '||reward_name,note,id,null from naturecare_private.marketer_reward_claims where member_id=p_marketer and state='rejected' and decided_at is not null
   union all select issued_at,'voucher_issued',null,case when kind='fixed' then value end,'قسيمة '||code||' · '||title,reason,id,null from naturecare_private.marketer_goal_vouchers where member_id=p_marketer
   union all select used_at,'voucher_used',null,amount,'استخدام قسيمة '||code,null,id,order_no from naturecare_private.marketer_goal_vouchers where member_id=p_marketer and state='used'
   union all select cancelled_at,'voucher_cancelled',null,null,'إلغاء قسيمة '||code,cancel_reason,id,null from naturecare_private.marketer_goal_vouchers where member_id=p_marketer and state='cancelled'
   union all select expires_at,'voucher_expired',null,null,'انتهاء قسيمة '||code,null,id,null from naturecare_private.marketer_goal_vouchers where member_id=p_marketer and state='active' and expires_at<=now()
   union all select o.created_at,'voucher_extended',null,null,'تمديد قسيمة '||v.code||' حتى '||naturecare_private.club_damascus_date((o.detail->>'to')::timestamptz),o.reason,v.id,null
    from naturecare_private.club_admin_operations o join naturecare_private.marketer_goal_vouchers v on v.id=o.target where o.kind='voucher_extend' and v.member_id=p_marketer
   order by 1 desc limit 500) h),'[]'::jsonb));
end $$;

-- Vouchers list with filters, page and metrics (metrics follow the search and source, not the status filter).
-- One scope and one metrics function serve this list and admin_marketer_programme().voucher_metrics, so the console's
-- overview and its vouchers page always agree.
create function naturecare_private.club_voucher_status(v naturecare_private.marketer_goal_vouchers) returns text language sql stable set search_path='' as $$
 select case when v.state='used' then 'used' when v.state='cancelled' then 'cancelled' when v.expires_at<=now() then 'expired' else 'active' end
$$;
create function naturecare_private.club_voucher_scope(p_query text,p_source text) returns setof naturecare_private.marketer_goal_vouchers
language sql stable security definer set search_path='' as $$
 select v.* from naturecare_private.marketer_goal_vouchers v join public.marketer_memberships m on m.id=v.member_id
 cross join lateral(select nullif(btrim(coalesce(p_query,'')),'') q) x
 cross join lateral(select regexp_replace(coalesce(x.q,''),'[^0-9]','','g') digits) d
 where(p_source is null or v.source=p_source)
  and(x.q is null or v.code ilike naturecare_private.club_like(x.q) or m.name ilike naturecare_private.club_like(x.q) or v.title ilike naturecare_private.club_like(x.q)
   or(length(d.digits)>=3 and regexp_replace(coalesce(m.phone,''),'[^0-9]','','g') like '%'||d.digits||'%'))
$$;
create function naturecare_private.club_voucher_metrics(p_query text,p_source text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('issued',count(*),'active',count(*) filter(where status='active'),'used',count(*) filter(where status='used'),
  'expired',count(*) filter(where status='expired'),'cancelled',count(*) filter(where status='cancelled'),
  'credited',coalesce(sum(amount) filter(where status='used'),0),
  'outstanding_fixed',coalesce(sum(value) filter(where status='active' and kind='fixed'),0),
  'manual',count(*) filter(where source='manual'),'goal',count(*) filter(where source='goal'))
 from(select v.amount,v.value,v.kind,v.source,naturecare_private.club_voucher_status(v) status from naturecare_private.club_voucher_scope(p_query,p_source) v) s
$$;
create function public.admin_club_vouchers(p_query text default null,p_status text default null,p_source text default null,p_offset int default 0,p_limit int default 50) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare q text:=nullif(btrim(coalesce(p_query,'')),'');lim int:=coalesce(p_limit,50);off int:=coalesce(p_offset,0);result jsonb;begin
 if not public.is_admin() then raise exception 'غير مسموح';end if;
 if lim<1 or lim>200 or off<0 then raise exception 'حدود الصفحة غير صالحة';end if;
 if p_status is not null and p_status not in('active','used','expired','cancelled') then raise exception 'حالة القسيمة غير صالحة';end if;
 if p_source is not null and p_source not in('goal','manual') then raise exception 'مصدر القسيمة غير صالح';end if;
 if length(coalesce(q,''))>120 then raise exception 'نص البحث طويل';end if;
 with filtered as(select v.id,v.issued_at from naturecare_private.club_voucher_scope(q,p_source) v
   where p_status is null or naturecare_private.club_voucher_status(v)=p_status),
 page as(select * from filtered order by issued_at desc,id offset off limit lim)
 select jsonb_build_object('total',(select count(*) from filtered),'offset',off,'limit',lim,
  'metrics',naturecare_private.club_voucher_metrics(q,p_source),
  'rows',coalesce((select jsonb_agg(naturecare_private.club_voucher_admin(v) order by v.issued_at desc,v.id)
    from naturecare_private.marketer_goal_vouchers v join page p on p.id=v.id),'[]'::jsonb)) into result;
 return result;
end $$;

-- Admin programme: honest period numbers for the club overview, full claim stage counts, the club start, and goal
-- voucher metrics from the same function as admin_club_vouchers(source=>'goal'). Everything else is unchanged.
alter function public.admin_marketer_programme() rename to admin_marketer_programme_before_admin_controls;
revoke all on function public.admin_marketer_programme_before_admin_controls() from public,anon,authenticated;
create function public.admin_marketer_programme() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare doc jsonb;started timestamptz;now_at timestamptz:=now();begin
 if not public.is_admin() then raise exception 'غير مسموح';end if;
 doc:=public.admin_marketer_programme_before_admin_controls();
 select least((select min(earned_at) from naturecare_private.marketer_point_lots),(select min(created_at) from naturecare_private.marketer_reward_claims)) into started;
 return doc||jsonb_build_object(
  'metrics',coalesce(doc->'metrics','{}'::jsonb)||jsonb_build_object(
   'club_started_at',started,
   -- Fulfilled claims by fulfilment time (decided_at): [now-30d, now) and [now-60d, now-30d). The previous window is
   -- null, not 0, when it starts before the club had any activity.
   'redeemed_30d',coalesce((select sum(cost) from naturecare_private.marketer_reward_claims where state='fulfilled'
     and decided_at>=now_at-interval '30 days' and decided_at<now_at),0),
   'redeemed_prev_30d',case when started is null or started>now_at-interval '60 days' then null else coalesce((select sum(cost) from naturecare_private.marketer_reward_claims
     where state='fulfilled' and decided_at>=now_at-interval '60 days' and decided_at<now_at-interval '30 days'),0) end,
   'claims_by_stage',(select jsonb_object_agg(k,coalesce((select count(*) from naturecare_private.marketer_reward_fulfilment f where f.stage=k),0))
     from unnest(array['pending','preparing','with_captain','fulfilled','rejected']) k)),
  'voucher_metrics',naturecare_private.club_voucher_metrics(null,'goal'));
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- Store offers: reorder, duplicate, archive. Plain edits keep going through the table (RLS, audited).
create function public.admin_club_reorder_rewards(p_ids uuid[]) returns jsonb
language plpgsql security definer set search_path='' as $$
declare n int:=cardinality(coalesce(p_ids,'{}'::uuid[]));begin
 if not public.is_admin() then raise exception 'غير مسموح';end if;
 if n=0 or n>500 then raise exception 'رتّبي عرضاً واحداً على الأقل';end if;
 if (select count(distinct x) from unnest(p_ids) x where x is not null)<>n then raise exception 'قائمة الترتيب فيها تكرار أو عنصر فارغ';end if;
 perform 1 from public.marketer_rewards for update;
 if (select count(*) from public.marketer_rewards where id=any(p_ids))<>n then raise exception 'بعض العروض غير موجودة';end if;
 -- The listed offers take the first places in the given order; the rest follow in their current order.
 with listed as(select x id,o from unnest(p_ids) with ordinality u(x,o)),
 rest as(select id,n+row_number() over(order by sort_order,points,id) o from public.marketer_rewards where not(id=any(p_ids))),
 places as(select * from listed union all select * from rest)
 update public.marketer_rewards r set sort_order=p.o*10 from places p where p.id=r.id and r.sort_order is distinct from p.o*10;
 return coalesce((select jsonb_agg(jsonb_build_object('id',id,'sort_order',sort_order) order by sort_order,id) from public.marketer_rewards),'[]'::jsonb);
end $$;

create function public.admin_club_duplicate_reward(p_id uuid,p_operation uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.current_business_auth_id();prior jsonb;r public.marketer_rewards;dup public.marketer_rewards;result jsonb;begin
 if not public.is_admin() then raise exception 'غير مسموح';end if;
 prior:=naturecare_private.club_admin_replay(p_operation,'duplicate_reward');
 if prior is not null then return prior;end if;
 perform 1 from public.marketer_rewards for update;
 select * into r from public.marketer_rewards where id=p_id;
 if r.id is null then raise exception 'العرض غير موجود';end if;
 update public.marketer_rewards set sort_order=sort_order+1 where sort_order>r.sort_order;
 dup:=r;dup.id:=gen_random_uuid();dup.name:=left(r.name,111)||' (نسخة)';dup.active:=false;dup.archived_at:=null;dup.sort_order:=r.sort_order+1;
 insert into public.marketer_rewards select dup.*;
 result:=jsonb_build_object('reward',(select to_jsonb(x) from public.marketer_rewards x where x.id=dup.id));
 insert into naturecare_private.club_admin_operations(id,actor,kind,target,detail,result) values(p_operation,actor,'duplicate_reward',dup.id,jsonb_build_object('source',p_id),result);
 return result;
end $$;

create function public.admin_club_archive_reward(p_id uuid,p_archived boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r public.marketer_rewards;begin
 if not public.is_admin() then raise exception 'غير مسموح';end if;
 if p_archived is null then raise exception 'إجراء غير صالح';end if;
 update public.marketer_rewards set archived_at=case when p_archived then coalesce(archived_at,now()) end,active=case when p_archived then false else active end
  where id=p_id returning * into r;
 if r.id is null then raise exception 'العرض غير موجود';end if;
 if p_archived then
  update naturecare_private.marketer_club_preferences set target_reward=null where target_reward=p_id;
 end if;
 return jsonb_build_object('reward',to_jsonb(r));
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- Restore: the journal and adjustments are kept with the private points ledger (scripts/backup/operations.py).
create function naturecare_private.club_admin_restore_repair() returns void language plpgsql security definer set search_path='' as $$
begin
 update naturecare_private.club_admin_operations o set member_id=null where member_id is not null and not exists(select 1 from public.marketer_memberships m where m.id=o.member_id);
end $$;
alter function naturecare_private.club_restore_repair() rename to club_restore_repair_before_admin_controls;
create function naturecare_private.club_restore_repair() returns void language plpgsql security definer set search_path='' as $$
begin
 perform naturecare_private.club_restore_repair_before_admin_controls();
 perform naturecare_private.club_admin_restore_repair();
end $$;

-- ---------------------------------------------------------------------------------------------------------------
do $$declare t text;begin
 foreach t in array array['club_admin_operations','marketer_point_adjustments'] loop
  execute format('alter table naturecare_private.%I enable row level security',t);
  execute format('revoke all on naturecare_private.%I from public,anon,authenticated',t);
  execute format('create trigger commerce_audit after insert or update on naturecare_private.%I for each row execute function naturecare_private.audit_commerce_change()',t);
 end loop;
end $$;

do $$declare r record;begin
 for r in select oid::regprocedure as signature from pg_proc where pronamespace='naturecare_private'::regnamespace and proname like 'club_%' loop
  execute format('revoke all on function %s from public,anon,authenticated',r.signature);
 end loop;
end $$;
revoke all on function naturecare_private.goal_voucher_public(naturecare_private.marketer_goal_vouchers) from public,anon,authenticated;
revoke all on function public.admin_marketer_programme() from public,anon;
grant execute on function public.admin_marketer_programme() to authenticated;
revoke all on function public.marketer_programme(),public.marketer_redeem_goal_voucher(uuid,uuid),
 public.admin_club_issue_vouchers(uuid[],text,numeric,numeric,numeric,timestamptz,text,text,uuid,uuid),
 public.admin_club_voucher_action(uuid,text,timestamptz,text,uuid),public.admin_club_adjust_points(uuid,integer,text,timestamptz,uuid),
 public.admin_club_members(text,uuid,int,int),public.admin_club_member(uuid),public.admin_club_vouchers(text,text,text,int,int),
 public.admin_club_reorder_rewards(uuid[]),public.admin_club_duplicate_reward(uuid,uuid),public.admin_club_archive_reward(uuid,boolean) from public,anon;
grant execute on function public.marketer_programme(),public.marketer_redeem_goal_voucher(uuid,uuid),
 public.admin_club_issue_vouchers(uuid[],text,numeric,numeric,numeric,timestamptz,text,text,uuid,uuid),
 public.admin_club_voucher_action(uuid,text,timestamptz,text,uuid),public.admin_club_adjust_points(uuid,integer,text,timestamptz,uuid),
 public.admin_club_members(text,uuid,int,int),public.admin_club_member(uuid),public.admin_club_vouchers(text,text,text,int,int),
 public.admin_club_reorder_rewards(uuid[]),public.admin_club_duplicate_reward(uuid,uuid),public.admin_club_archive_reward(uuid,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
