-- NatureCare Plus. Page identities BEFORE running either seller's progress
-- function. Each request computes at most 25 metrics, even on the last page.
-- There is no change to eligibility, award issuance or the price of a reward.
insert into naturecare_private.console_rpc_access(rpc,section,write_required)
values ('admin_club_goal_page','points',false);

create function public.admin_club_goal_page(p_offset integer) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  page_size constant integer := 25;
  result jsonb;
begin
  if not (public.is_admin() and public.console_can_access('points')) then
    raise exception 'غير مسموح' using errcode='42501';
  end if;
  if p_offset is null or p_offset<0 or p_offset % page_size<>0 then
    raise exception 'حدود الصفحة غير صالحة' using errcode='22023';
  end if;

  -- One audience snapshot. Count team scopes and the company separately,
  -- including approved members without a team only in the company scope.
  with goals as materialized (
    select g.id,g.starts_at,g.team_id,
      g.ends_at>(select activated_at from naturecare_private.supervisor_goal_rollout) as supervisors
    from public.marketer_sales_goals g
    where g.active and g.starts_at<=now() and g.ends_at>now()-interval '14 days'
  ), participants as materialized (
    select p.* from naturecare_private.company_goal_audience(null) p
    where exists (select 1 from goals)
  ), sizes as (
    select team_id,grouping(team_id) as company,
      count(*) filter (where role='marketer') as marketers, count(*) as everyone
    from participants group by grouping sets ((),(team_id))
  ), counts as (
    select g.*,coalesce(case when g.supervisors then s.everyone else s.marketers end,0) as n
    from goals g left join sizes s on
      (g.team_id is null and s.company=1) or (s.company=0 and s.team_id=g.team_id)
  ), spans as (
    select c.*, (sum(n) over(order by starts_at desc,id))::bigint as stop
    from counts c
  ), bounds as (
    -- If a goal has expired since the previous click, clamp to the last valid page.
    select total,least(p_offset,greatest(total-1,0)/page_size*page_size) as start_at
    from (select coalesce(max(stop),0) as total from spans) t
  ), page as materialized (
    select s.id as goal_id,p.*
    from bounds b join spans s on s.stop>b.start_at and s.stop-s.n<b.start_at+page_size
    cross join lateral (
      select a.* from participants a
      where (s.team_id is null or a.team_id=s.team_id) and (a.role='marketer' or s.supervisors)
      order by a.name,a.role,coalesce(a.member_id,a.supervisor_auth_id)
      offset greatest(b.start_at-(s.stop-s.n),0)
      limit least(s.stop,b.start_at+page_size)-greatest(s.stop-s.n,b.start_at)
    ) p
  )
  select jsonb_build_object('total',b.total,'offset',b.start_at,'limit',page_size,'rows',
    coalesce((select jsonb_agg(jsonb_build_object(
      'goal_id',g.id,'title',g.title,'target',g.target,'member_id',p.member_id,'role',p.role,
      'supervisor_auth_id',p.supervisor_auth_id,'marketer',p.name,'team_id',p.team_id,
      'claim_id',a.claim_id,'prize_stage',f.stage,
      'voucher_status',case when v.id is not null then naturecare_private.club_voucher_status(v) end)
      ||case when p.role='supervisor' then naturecare_private.supervisor_goal_metric_progress(g,p.supervisor_auth_id)
             else naturecare_private.goal_metric_progress(g,p.member_id) end
      order by g.starts_at desc,g.id,p.name,p.role,coalesce(p.member_id,p.supervisor_auth_id))
      from page p join public.marketer_sales_goals g on g.id=p.goal_id
      left join naturecare_private.marketer_club_goal_awards a on a.goal_id=g.id
        and (a.member_id=p.member_id or a.supervisor_auth_id=p.supervisor_auth_id)
      left join naturecare_private.marketer_reward_fulfilment f on f.claim_id=a.claim_id
      left join naturecare_private.marketer_goal_vouchers v on v.goal_id=g.id
        and (v.member_id=p.member_id or v.supervisor_auth_id=p.supervisor_auth_id)
    ),'[]'::jsonb)) into result from bounds b;
  return result;
end $$;
revoke all on function public.admin_club_goal_page(integer) from public,anon;
grant execute on function public.admin_club_goal_page(integer) to authenticated;

-- Keep the existing dashboard contract for the first page. Winners (including
-- former participants) are counted over the entire goal, never over one page.
CREATE OR REPLACE FUNCTION public.admin_marketer_programme_before_vouchers()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare doc jsonb; progress_page jsonb; winner_counts jsonb;
begin
 if not public.is_admin() then raise exception 'غير مسموح';end if;
 doc:=public.admin_marketer_programme_before_club();
 with goals as materialized (
   select g.* from public.marketer_sales_goals g
   where g.active and g.starts_at<=now() and g.ends_at>now()-interval '14 days'
 ), winners as (
   select a.goal_id,a.member_id,a.supervisor_auth_id
     from naturecare_private.marketer_club_goal_awards a join goals g on g.id=a.goal_id
   union
   select v.goal_id,v.member_id,v.supervisor_auth_id
     from naturecare_private.marketer_goal_vouchers v join goals g on g.id=v.goal_id
 ), totals as (
   select g.id,count(w.goal_id) n from goals g left join winners w on w.goal_id=g.id group by g.id
 )
 select coalesce((select jsonb_object_agg(id,n) from totals),'{}'::jsonb) into winner_counts;
 progress_page:=public.admin_club_goal_page(0);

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
 'goal_results',progress_page->'rows','goal_page',progress_page-'rows','goal_winner_counts',winner_counts,
 'metrics',jsonb_build_object('earned',coalesce((select sum(earned) from naturecare_private.marketer_point_lots where reversed_at is null),0),'available',coalesce((select sum(remaining) from naturecare_private.marketer_point_lots where reversed_at is null and(expires_at is null or expires_at>now())),0),'reserved',coalesce((select sum(cost) from naturecare_private.marketer_reward_claims where state='pending'),0),'redeemed',coalesce((select sum(cost) from naturecare_private.marketer_reward_claims where state='fulfilled'),0),'cost',coalesce((select sum(case when c.kind='cash' then f.cash else f.company_cost end) from naturecare_private.marketer_reward_claims c join naturecare_private.marketer_reward_fulfilment f on f.claim_id=c.id where c.state='fulfilled'),0),'late',coalesce((select count(*) from naturecare_private.marketer_reward_claims where state='pending' and created_at<now()-interval '3 days'),0)));end $function$;
revoke all on function public.admin_marketer_programme_before_vouchers() from public,anon,authenticated;
notify pgrst, 'reload schema';
