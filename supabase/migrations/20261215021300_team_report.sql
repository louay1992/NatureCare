-- Read-only member report. Orders stay pinned to their originating team.
-- This adds no personal-goal, customer, wallet or private message grants.
begin;
set local lock_timeout='5s';

create or replace function public.supervisor_member_performance(p_team uuid,p_member uuid,p_days integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.my_team(p_team); cutoff timestamptz := statement_timestamp();
  span interval := make_interval(days=>p_days); result jsonb;
begin
  if p_days is null or p_days not in (7,30,90) or not exists(select from public.marketer_memberships m
    where m.id=p_member and m.team_id=t.id and m.status in ('approved','suspended')) then
    raise exception 'التقرير غير متاح لهذه العضوية'; end if;
  with cohort as (
    select o.id,o.status,o.items_total,o.created_at>=cutoff-span current_period from public.orders o
    where o.origin_team_id=t.id and o.membership_id=p_member and o.seller_role='marketer'
      and o.status<>'cancelled' and o.created_at>=cutoff-span-span and o.created_at<cutoff
  ), best as (
    select p.id,p.name,sum(i.qty-i.wallet_returned_qty) qty,
      sum(i.qty) delivered,sum(i.wallet_returned_qty) returned
    from cohort c
    join naturecare_private.exchange_sale_lines i on c.id=i.order_id join public.products p on p.id=i.product_id
    where c.current_period and c.status='delivered' group by p.id,p.name
    having sum(i.qty-i.wallet_returned_qty)>0 order by qty desc,p.name,p.id limit 3
  )
  select jsonb_build_object('end_at',cutoff,'since',cutoff-span,'previous_since',cutoff-span-span,
    'count',count(*) filter(where current_period),'previous_count',count(*) filter(where not current_period),
    'delivered',count(*) filter(where current_period and status='delivered'),
    'previous_delivered',count(*) filter(where not current_period and status='delivered'),
    'value',coalesce(sum(items_total) filter(where current_period),0),
    'previous_value',coalesce(sum(items_total) filter(where not current_period),0),
    'best',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',id,'name',name,'qty',qty,'delivered',delivered,'returned',returned,
      'image',(select coalesce(pm.thumb_url,pm.url) from public.product_media pm
               where pm.product_id=best.id and pm.kind='image'
               order by (pm.role='card') desc,pm.position,pm.id limit 1))
      order by qty desc,name,id),'[]'::jsonb) from best))
  into result from cohort;
  -- Six calendar months in Damascus, including this partial month. No private goals.
  result := result || jsonb_build_object('months',(
    select jsonb_agg(jsonb_build_object('month',to_char(m,'YYYY-MM'),'value',s.value,'count',s.n) order by m)
    from generate_series(date_trunc('month',cutoff at time zone 'Asia/Damascus')-interval '5 months',
      date_trunc('month',cutoff at time zone 'Asia/Damascus'),interval '1 month') months(m)
    cross join lateral (
      select coalesce(sum(o.items_total),0) as value,count(*) as n from public.orders o
      where o.origin_team_id=t.id and o.membership_id=p_member and o.seller_role='marketer' and o.status<>'cancelled'
        and o.created_at >= (m at time zone 'Asia/Damascus')
        and o.created_at < least(cutoff,(m+interval '1 month') at time zone 'Asia/Damascus')
    ) s
  ),'challenge',(
    select jsonb_build_object('title',c.title,'metric',c.metric,'target',c.target,
      'contribution',a.contribution,'total',a.total,'ends_at',c.ends_at)
    from naturecare_private.team_challenges c
    cross join lateral (select sum(cp.contribution) total,
      sum(cp.contribution) filter(where cp.member_id=p_member) contribution from naturecare_private.challenge_people(c) cp) a
    where c.sponsor_id=public.current_business_auth_id() and c.team_id=t.id and c.state in ('open','reached')
      and a.contribution is not null
  ));
  -- Only published, individual company targets explicitly assigned to this team.
  -- Reuse the club's exact offer, exchange and return accounting. The club metric
  -- can span memberships after a transfer. Withhold such a goal rather than
  -- expose another team's activity, or silently change its qualification rules.
  result := result || jsonb_build_object('goals',(
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',g.id,'title',g.title,'metric',g.metric,'target',g.target,
      'starts_at',g.starts_at,'ends_at',g.ends_at,
      'progress',naturecare_private.goal_metric_progress(g,p_member)->'progress'
    ) order by g.ends_at,g.id),'[]'::jsonb)
    from public.marketer_sales_goals g
    where g.active and g.team_id=t.id and g.metric<>'team_orders' and g.target>0
      and g.starts_at<=cutoff and cutoff<g.ends_at
      and not exists(
        select from public.orders o where o.membership_id=p_member and o.status='delivered'
          and (o.origin_team_id is distinct from t.id or o.seller_role is distinct from 'marketer')
          and o.delivered_at<g.ends_at
          and (g.metric='repeat' or o.delivered_at>=case when g.metric='improvement'
                then g.starts_at-(g.ends_at-g.starts_at) else g.starts_at end)
      )
  ));
  return result;
end $$;

-- Filter before pagination, retain the exact timestamp string (microseconds) in
-- each continuation and disambiguate events sharing a time and order id.
create function public.supervisor_member_timeline(p_team uuid,p_member uuid,p_kind text default 'all',
  p_before timestamptz default null,p_id uuid default null,p_type text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.my_team(p_team);
  me uuid := public.current_business_auth_id(); result jsonb;
begin
  if p_kind is null or p_kind not in ('all','orders','returns','rewards')
    or num_nonnulls(p_before,p_id,p_type) not in (0,3)
    or (p_type is not null and p_type not in ('created','delivered','returned','cancelled','cash','voucher','exchange'))
    or not exists(select from public.marketer_memberships m
      where m.id=p_member and m.team_id=t.id and m.status in ('approved','suspended'))
  then raise exception 'سجلّ العمليات غير متاح'; end if;

  with owned as (
    select o.id,o.order_no,o.created_at,o.delivered_at
    from public.orders o
    where o.membership_id=p_member and o.origin_team_id=t.id and o.seller_role='marketer'
      and p_kind<>'rewards'
  ), events(id,kind,at,order_id,order_no,amount,qty,state) as (
    select o.id,'created',o.created_at,o.id,o.order_no,null::numeric,null::bigint,null::text
      from owned o where p_kind in ('all','orders')
    union all
    select o.id,'delivered',o.delivered_at,o.id,o.order_no,null,null,null
      from owned o where o.delivered_at is not null and p_kind in ('all','orders')
    union all
    -- A full return can have both a receipt and a status event. When available
    -- use the receipt once, never the administrator note or customer data.
    select e.id,e.status,e.created_at,o.id,o.order_no,null,null,null
      from owned o join public.order_events e on e.order_id=o.id
      where (p_kind in ('all','orders') and e.status='cancelled')
         or (p_kind in ('all','returns') and e.status='returned' and not exists(
           select from naturecare_private.order_returns r where r.order_id=o.id and r.all_returned))
    union all
    select r.id,'returned',r.created_at,o.id,o.order_no,r.refund,
      (select sum(i.qty) from naturecare_private.order_return_items i where i.return_id=r.id),null
      from owned o join naturecare_private.order_returns r on r.order_id=o.id where p_kind in ('all','returns')
    union all
    select x.exchange_id,'exchange',x.posted_at,o.id,o.order_no,null,x.qty,null
      from owned o join naturecare_private.exchange_receipts x on x.order_id=o.id where p_kind in ('all','returns')
    union all
    select r.id,'cash',r.created_at,null,null,r.amount,null,'paid'
      from naturecare_private.team_reward_receipts r where p_kind in ('all','rewards')
        and r.supervisor_auth_id=me and r.member_id=p_member and r.team_id=t.id
    union all
    select v.id,'voucher',v.created_at,null,null,v.amount,null,naturecare_private.supervisor_voucher_state(v)
      from naturecare_private.supervisor_vouchers v where p_kind in ('all','rewards')
        and v.supervisor_auth_id=me and v.member_id=p_member and v.team_id=t.id
  ), page as (
    select * from events e where p_before is null or (e.at,e.id,e.kind)<(p_before,p_id,p_type)
    order by e.at desc,e.id desc,e.kind desc limit 21
  )
  select jsonb_build_object('more',(select count(*)>20 from page),
    'rows',coalesce(jsonb_agg(jsonb_strip_nulls(to_jsonb(p)) order by p.at desc,p.id desc,p.kind desc),'[]'::jsonb))
  into result from (select * from page order by at desc,id desc,kind desc limit 20) p;
  return result;
end $$;

revoke all on function public.supervisor_member_timeline(uuid,uuid,text,timestamptz,uuid,text),
  public.supervisor_member_performance(uuid,uuid,integer) from public,anon,service_role;
grant execute on function public.supervisor_member_timeline(uuid,uuid,text,timestamptz,uuid,text),
  public.supervisor_member_performance(uuid,uuid,integer) to authenticated;
commit;
