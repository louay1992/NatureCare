begin;
-- Aggregate within one campaign. Count used turns and earned unused turns. A return can suspend an unspent grant.
-- Stable order within a tie affects paging only, never the place or score.
create function naturecare_private.wheel_leaderboard(
  c naturecare_private.reward_wheel_campaigns, viewer uuid, page_start integer
) returns jsonb language sql stable set search_path='' as $$
with scores as materialized (
  select g.member_id,g.used,g.granted_at,
    case when g.used=g.granted then g.used
      else greatest(g.used,least(g.granted,naturecare_private.wheel_earned(c,
        naturecare_private.wheel_progress(c,g.member_id)))) end as granted
  from naturecare_private.reward_wheel_grants g
  where g.campaign_id=c.id and g.used>0
), ranked as materialized (
  select g.member_id, g.granted, g.used,
    rank() over(order by g.granted desc) as place,
    row_number() over(order by g.granted desc,g.granted_at,g.member_id) as pos
  from scores g
), selected as (
  select * from ranked where pos<=3 or member_id=viewer or pos between page_start+1 and page_start+20
), shown as materialized (
  select r.pos,r.member_id=viewer as mine,jsonb_build_object(
    'rank',r.place,'grade',100*r.granted,'opportunities',r.granted,'spins',r.used,
    'mine',coalesce(r.member_id=viewer,false),
    'name',case when coalesce(pref.show_first_name,true) and m.status='approved'
      then substring(regexp_replace(m.name,'^[[:space:] ]+','','g') from '^([A-Za-zء-غف-يٱپچژگکھیً-ْىةـ]+)(?:[[:space:] ]|$)') end,
    'paid',a.paid,'awards',a.awards) as entry
  from selected r
  left join public.marketer_memberships m on m.id=r.member_id
  left join naturecare_private.wheel_visibility pref on pref.member_id=r.member_id
  cross join lateral (
    select coalesce(sum(n),0) paid,
      coalesce(jsonb_agg(jsonb_build_object('label',label,'count',n) order by label),'[]'::jsonb) awards
    from (
      select d.label,count(*) n from naturecare_private.reward_wheel_draws d
      where d.campaign_id=c.id and d.member_id=r.member_id and not d.choice_pending and
        case d.kind
          when 'cash' then exists(select 1 from naturecare_private.ledger_entries e
            where e.dedupe_key='reward-wheel:'||d.id and e.ref_id=d.id and e.kind='admin_reward'
              and e.role='marketer' and e.amount=d.value)
          when 'points' then exists(select 1 from naturecare_private.marketer_point_adjustments x
            join naturecare_private.marketer_point_lots l on l.order_id=x.id and l.source='adjustment'
              and l.member_id=x.member_id and l.earned=x.points
            where x.operation_id=d.id and x.member_id=d.member_id and x.points=d.value)
          else exists(select 1 from naturecare_private.reward_vouchers v
            where v.id=d.id and v.member_id=d.member_id and v.used_at is not null and
            (exists(select 1 from public.orders o where o.id=v.order_id and o.status='delivered')
             or exists(select 1 from naturecare_private.marketer_reward_claims rc
               where rc.id=v.claim_id and rc.member_id=v.member_id and rc.state='fulfilled' and rc.wheel_voucher_id=v.id)))
        end
      group by d.label
    ) per_prize
  ) a
)
select jsonb_build_object(
  'ended',now()>=c.ends_at,'total',(select count(*) from ranked),'offset',page_start,'limit',20,'eligible_from',c.eligible_from,
  'podium',coalesce((select jsonb_agg(entry order by pos) from shown where pos<=3),'[]'::jsonb),
  'rows',coalesce((select jsonb_agg(entry order by pos) from shown where pos between page_start+1 and page_start+20),'[]'::jsonb),
  'me',(select entry from shown where mine),
  'share_first_name',case when viewer is not null then naturecare_private.wheel_name_visible(viewer) end)
$$;
revoke all on function naturecare_private.wheel_leaderboard(naturecare_private.reward_wheel_campaigns,uuid,integer)
  from public,anon,authenticated,service_role;

create function public.marketer_wheel_leaderboard(p_campaign uuid,p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare me uuid:=naturecare_private.reward_wheel_staff(); c naturecare_private.reward_wheel_campaigns;
begin
  select * into c from naturecare_private.reward_wheel_campaigns
    where id=p_campaign and state='active' and now()>=eligible_from and now()<expires_at;
  if not found then raise exception 'سجل هذه الحملة غير متاح حالياً'; end if;
  return naturecare_private.wheel_leaderboard(c,me,least(2147483627,greatest(0,p_offset)));
end $$;

create function public.admin_wheel_leaderboard(p_campaign uuid,p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c naturecare_private.reward_wheel_campaigns;
begin
  if not coalesce(public.is_admin(),false) then raise exception 'غير مسموح' using errcode='42501'; end if;
  select * into c from naturecare_private.reward_wheel_campaigns where id=p_campaign and activated_at is not null;
  if not found then raise exception 'لا يوجد سجل لهذه الحملة'; end if;
  return naturecare_private.wheel_leaderboard(c,null,least(2147483627,greatest(0,p_offset)));
end $$;
revoke all on function public.marketer_wheel_leaderboard(uuid,integer),public.admin_wheel_leaderboard(uuid,integer)
  from public,anon,authenticated,service_role;
grant execute on function public.marketer_wheel_leaderboard(uuid,integer),public.admin_wheel_leaderboard(uuid,integer) to authenticated;
commit;
