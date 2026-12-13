-- Company goals only. Preserve the existing admin role checks, grants and
-- historical windows. This projection never adds membership rows, recipients
-- of manual vouchers, campaign participants or team-challenge contestants.
begin;
set local lock_timeout = '5s';

-- A second team does not give its supervisor another entry. Team targeting
-- uses her current primary team, just as the personal sales metric does.
create function naturecare_private.company_goal_audience(p_team uuid)
returns table(role text,member_id uuid,supervisor_auth_id uuid,team_id uuid,name text)
language sql stable set search_path = '' as $$
  select 'marketer',m.id,null::uuid,m.team_id,m.name
  from public.marketer_memberships m
  where m.status='approved' and (p_team is null or p_team=m.team_id)
  union all
  select 'supervisor',null::uuid,s.user_id,t.id,s.name
  from naturecare_private.staff_accounts s
  cross join lateral naturecare_private.my_primary_team(s.user_id) t
  where s.role='supervisor' and t.id is not null and (p_team is null or p_team=t.id)
    and naturecare_private.supervisor_storefront_enabled(s.user_id)
$$;
revoke all on function naturecare_private.company_goal_audience(uuid) from public, anon, authenticated, service_role;

-- The simulation uses one ranking, cap and prize budget for both roles.
-- Percentage vouchers use the same eligible order base as their redemption.
CREATE OR REPLACE FUNCTION public.admin_goal_simulation(p_goal jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 with scored as materialized (
   select a.*,case when a.role='supervisor'
     then naturecare_private.supervisor_goal_metric_progress(g,a.supervisor_auth_id)
     else naturecare_private.goal_metric_progress(g,a.member_id) end as p
   from naturecare_private.company_goal_audience(g.team_id) a
 ), flat as (
   select role,member_id,supervisor_auth_id,team_id,name,
     coalesce((p->>'progress')::bigint,0) progress,coalesce((p->>'eligible')::boolean,false) eligible
   from scored
 ), ranked as (
   select f.*,f.progress>=g.target and f.eligible as reached,
     row_number() over(order by (f.progress>=g.target and f.eligible) desc,f.progress desc,
       coalesce(f.member_id,f.supervisor_auth_id),f.role) as place
   from flat f
 ), winners as (
   select r.*,case g.voucher_kind when 'fixed' then g.voucher_value
     when 'percent' then least(g.voucher_cap,round(coalesce(
       case when r.role='supervisor' then
         (select max(naturecare_private.supervisor_goal_voucher_base(o.id)) from public.orders o
          where o.seller_auth_id=r.supervisor_auth_id and o.origin_team_id=r.team_id
            and naturecare_private.supervisor_owns_sale(o,r.supervisor_auth_id)
            and o.status='delivered' and o.delivered_at>=g.starts_at and o.delivered_at<g.ends_at)
       else
         (select max(naturecare_private.goal_voucher_order_base(o.id)) from public.orders o
          where o.membership_id=r.member_id and o.status='delivered'
            and o.delivered_at>=g.starts_at and o.delivered_at<g.ends_at)
       end,0)*g.voucher_value/100,2))
     else 0 end as voucher
   from ranked r where r.reached and (g.max_winners is null or r.place<=g.max_winners)
 ),
 buckets as(select case when reached then 'reached' when progress>=g.target then 'near' when progress=0 then 'none'
   when progress*4<g.target then 'quarter' when progress*2<g.target then 'half' when progress*4<g.target*3 then 'three' else 'near' end as key,count(*) n from ranked group by 1)
 select jsonb_build_object(
  'window',jsonb_build_object('from',g.starts_at,'to',g.ends_at,'days',round(extract(epoch from span)/86400.0,1)),
  'audience',(select count(*) from flat),
  'marketers',(select count(*) from flat where role='marketer'),
  'supervisors',(select count(*) from flat where role='supervisor'),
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
  'leaders',coalesce((select jsonb_agg(jsonb_build_object('name',name,'role',role,'progress',progress,'reached',reached) order by place)
    from ranked where place<=5 and progress>0),'[]'::jsonb)) into result;
 return result;
end $function$;


-- In the progress report, passing the target and actually holding a winner
-- slot are separate facts. As in goal_winner_available, an award plus a
-- voucher counts once. Keep existing winners in the count even if their
-- account no longer appears in today's audience.
CREATE OR REPLACE FUNCTION public.admin_marketer_programme_before_vouchers()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare doc jsonb; results jsonb; winner_counts jsonb;
begin
 if not public.is_admin() then raise exception 'غير مسموح';end if;
 doc:=public.admin_marketer_programme_before_club();
 with goals as materialized (
   select g.* from public.marketer_sales_goals g
   where g.active and g.starts_at<=now() and g.ends_at>now()-interval '14 days'
 ), participants as materialized (
   select * from naturecare_private.company_goal_audience(null)
 ), winners as (
   select a.goal_id,a.member_id,a.supervisor_auth_id
     from naturecare_private.marketer_club_goal_awards a join goals g on g.id=a.goal_id
   union
   select v.goal_id,v.member_id,v.supervisor_auth_id
     from naturecare_private.marketer_goal_vouchers v join goals g on g.id=v.goal_id
 ), totals as (
   select g.id,count(w.goal_id) n from goals g left join winners w on w.goal_id=g.id group by g.id
 )
 select coalesce((select jsonb_object_agg(id,n) from totals),'{}'::jsonb),
   coalesce((select jsonb_agg(jsonb_build_object(
     'goal_id',g.id,'title',g.title,'target',g.target,'member_id',p.member_id,'role',p.role,
     'supervisor_auth_id',p.supervisor_auth_id,'marketer',p.name,'team_id',p.team_id,
     'claim_id',a.claim_id,'prize_stage',f.stage,
     'voucher_status',case when v.id is not null then naturecare_private.club_voucher_status(v) end)
     ||case when p.role='supervisor' then naturecare_private.supervisor_goal_metric_progress(g,p.supervisor_auth_id)
            else naturecare_private.goal_metric_progress(g,p.member_id) end
     order by g.starts_at desc,g.id,p.name,p.role,coalesce(p.member_id,p.supervisor_auth_id))
     from goals g join participants p on (g.team_id is null or g.team_id=p.team_id)
       and (p.role='marketer' or g.ends_at>(select activated_at from naturecare_private.supervisor_goal_rollout))
     left join naturecare_private.marketer_club_goal_awards a on a.goal_id=g.id
       and (a.member_id=p.member_id or a.supervisor_auth_id=p.supervisor_auth_id)
     left join naturecare_private.marketer_reward_fulfilment f on f.claim_id=a.claim_id
     left join naturecare_private.marketer_goal_vouchers v on v.goal_id=g.id
       and (v.member_id=p.member_id or v.supervisor_auth_id=p.supervisor_auth_id)
   ),'[]'::jsonb) into winner_counts,results;

 return doc||jsonb_build_object('club_schema',1,
 'tiers',(select jsonb_agg(t order by t.id) from public.marketer_club_tiers t),'campaigns',coalesce((select jsonb_agg(c order by c.starts_at desc) from public.marketer_point_campaigns c),'[]'),'collections',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name) from public.product_collections),'[]'),
 'claims',coalesce((select jsonb_agg(to_jsonb(c)||to_jsonb(f)||jsonb_build_object(
    'marketer',coalesce(m.name,naturecare_private.person_name(c.leader_auth_id)),
    'leader',c.leader_auth_id is not null,'supervisor_auth_id',c.leader_auth_id,
    'role',case when c.leader_auth_id is not null then 'supervisor' else 'marketer' end,
    'goal_id',g.id,'goal_title',g.title,'product',p.name,'captain',cap.name) order by c.created_at desc)
   from (select * from naturecare_private.marketer_reward_claims order by created_at desc limit 200) c
   join naturecare_private.marketer_reward_fulfilment f on f.claim_id=c.id
   left join public.marketer_memberships m on m.id=c.member_id
   left join naturecare_private.marketer_club_goal_awards a on a.claim_id=c.id
   left join public.marketer_sales_goals g on g.id=a.goal_id
   left join public.products p on p.id=f.product_id left join public.captains cap on cap.id=f.captain_id),'[]'),
 'goal_results',results,'goal_winner_counts',winner_counts,
 'metrics',jsonb_build_object('earned',coalesce((select sum(earned) from naturecare_private.marketer_point_lots where reversed_at is null),0),'available',coalesce((select sum(remaining) from naturecare_private.marketer_point_lots where reversed_at is null and(expires_at is null or expires_at>now())),0),'reserved',coalesce((select sum(cost) from naturecare_private.marketer_reward_claims where state='pending'),0),'redeemed',coalesce((select sum(cost) from naturecare_private.marketer_reward_claims where state='fulfilled'),0),'cost',coalesce((select sum(case when c.kind='cash' then f.cash else f.company_cost end) from naturecare_private.marketer_reward_claims c join naturecare_private.marketer_reward_fulfilment f on f.claim_id=c.id where c.state='fulfilled'),0),'late',coalesce((select count(*) from naturecare_private.marketer_reward_claims where state='pending' and created_at<now()-interval '3 days'),0)));end $function$;


-- Keep the existing summary payload small. The full voucher-management
-- screen, including contact details, remains a separate admin API.
CREATE OR REPLACE FUNCTION public.admin_marketer_programme_before_admin_controls()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare doc jsonb;begin
 if not public.is_admin() then raise exception 'غير مسموح';end if;
 doc:=public.admin_marketer_programme_before_vouchers();
 return doc||jsonb_build_object('voucher_schema',1,
  'vouchers',coalesce((select jsonb_agg(naturecare_private.goal_voucher_public(v)||jsonb_build_object(
    'member_id',v.member_id,'supervisor_auth_id',v.supervisor_auth_id,
    'role',case when v.supervisor_auth_id is not null then 'supervisor' else 'marketer' end,
    'marketer',coalesce(m.name,naturecare_private.person_name(v.supervisor_auth_id))) order by v.issued_at desc,v.id)
    from (select * from naturecare_private.marketer_goal_vouchers order by issued_at desc limit 300) v
    left join public.marketer_memberships m on m.id=v.member_id),'[]'::jsonb),
  'voucher_metrics',jsonb_build_object(
   'issued',(select count(*) from naturecare_private.marketer_goal_vouchers),
   'active',(select count(*) from naturecare_private.marketer_goal_vouchers where state='active' and expires_at>now()),
   'used',(select count(*) from naturecare_private.marketer_goal_vouchers where state='used'),
   'expired',(select count(*) from naturecare_private.marketer_goal_vouchers where state='active' and expires_at<=now()),
   'credited',coalesce((select sum(amount) from naturecare_private.marketer_goal_vouchers where state='used'),0)));
end $function$;

commit;
