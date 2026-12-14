-- One leaderboard with the same first-name opt-out, verified paid prizes and
-- paging for both roles. No staff, wheel or member identifier leaves the server.

begin;
set local lock_timeout = '5s';

create or replace function naturecare_private.wheel_leaderboard(c naturecare_private.reward_wheel_campaigns, viewer uuid, page_start integer) returns jsonb
language sql stable set search_path = '' as $$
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
    'name',case when coalesce(w.show_first_name,pref.show_first_name,true)
      and (m.status='approved' or (s.user_id is not null and naturecare_private.supervisor_storefront_enabled(s.user_id)))
      then substring(regexp_replace(coalesce(m.name,s.name),'^[[:space:] ]+','','g') from '^([A-Za-zء-غف-يٱپچژگکھیً-ْىةـ]+)(?:[[:space:] ]|$)') end,
    'paid',a.paid,'awards',a.awards) as entry
  from selected r
  left join public.marketer_memberships m on m.id=r.member_id
  left join naturecare_private.wheel_visibility pref on pref.member_id=r.member_id
  left join naturecare_private.supervisor_wheel_accounts w on w.wheel_id=r.member_id
  left join naturecare_private.staff_accounts s on s.user_id=w.user_id and s.role='supervisor'
  cross join lateral (
    select coalesce(sum(n),0) paid,
      coalesce(jsonb_agg(jsonb_build_object('label',label,'count',n) order by label),'[]'::jsonb) awards
    from (
      select d.label,count(*) n from naturecare_private.reward_wheel_draws d
      where d.campaign_id=c.id and d.member_id=r.member_id and not d.choice_pending and
        case d.kind
          when 'cash' then exists(select 1 from naturecare_private.ledger_entries e
            where e.dedupe_key='reward-wheel:'||d.id and e.ref_id=d.id and e.kind='admin_reward'
              and ((e.role='marketer' and w.user_id is null) or (e.role='supervisor' and e.user_id=w.user_id))
              and e.amount=d.value)
          when 'points' then exists(select 1 from naturecare_private.marketer_point_adjustments x
            join naturecare_private.marketer_point_lots l on l.order_id=x.id and l.source='adjustment'
              and l.member_id=x.member_id and l.earned=x.points
            where x.operation_id=d.id and x.member_id=d.member_id and x.points=d.value)
            or exists(select 1 from naturecare_private.supervisor_bonus_lots b where b.user_id=w.user_id
              and b.kind='wheel' and b.ref_id=d.id::text and b.points=d.value)
          else exists(select 1 from naturecare_private.reward_vouchers v
            where v.id=d.id and (v.member_id=d.member_id or v.supervisor_auth_id=w.user_id) and v.used_at is not null and
            (exists(select 1 from public.orders o where o.id=v.order_id and o.status='delivered')
             or exists(select 1 from naturecare_private.marketer_reward_claims rc
               where rc.id=v.claim_id and rc.member_id is not distinct from v.member_id
                 and rc.leader_auth_id is not distinct from v.supervisor_auth_id and rc.state='fulfilled' and rc.wheel_voucher_id=v.id)))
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

-- One reminder per local day and per milestone. Never reserve a turn on a reminder.
create table naturecare_private.supervisor_wheel_reminders (
  user_id uuid not null references naturecare_private.supervisor_wheel_accounts(user_id) on delete cascade,
  subject_id uuid not null,
  reason text not null check(reason in ('near','ready','expiry','choice','stock')),
  step integer not null,
  local_day date not null,
  primary key(user_id,subject_id,reason,step),
  unique(user_id,local_day)
);
alter table naturecare_private.supervisor_wheel_reminders enable row level security;
revoke all on naturecare_private.supervisor_wheel_reminders from public, anon, authenticated, service_role;

create or replace function naturecare_private.wheel_reminder_tick(at_time timestamp with time zone default clock_timestamp()) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  local_now timestamp:=at_time at time zone 'Asia/Damascus';
  c naturecare_private.reward_wheel_campaigns;
  m record; progress numeric; earned int; capacity int; step_no int;
  topic uuid; reason_code text; headline text; msg text; total int:=0;
begin
  if extract(hour from local_now) not between 10 and 19 or
     not pg_try_advisory_xact_lock(hashtextextended('naturecare:wheel:reminders',0)) then return 0; end if;
  select * into c from naturecare_private.reward_wheel_campaigns
    where state='active' and eligible_from<=at_time and expires_at>at_time and bloom is not null;
  for m in
    with candidates as (
      select distinct coalesce(o.membership_id,w.wheel_id) as mid from public.orders o
      left join naturecare_private.supervisor_wheel_accounts w on o.seller_auth_id=w.user_id
        and o.membership_id is null and o.seller_role='supervisor'
      where c.id is not null
        and o.order_source='marketer_app' and o.status='delivered' and o.cod_state in ('not_due','settled')
        and o.created_at>=c.eligible_from and o.created_at<c.ends_at
        and o.delivered_at>=c.eligible_from and o.delivered_at<c.ends_at
      union select member_id from naturecare_private.reward_wheel_grants where campaign_id=c.id
      union select member_id from naturecare_private.reward_wheel_draws where choice_pending
      union select coalesce(v.member_id,w.wheel_id) from naturecare_private.reward_vouchers v
        left join naturecare_private.supervisor_wheel_accounts w on w.user_id=v.supervisor_auth_id
        where v.used_at is null and v.expires_at>at_time and v.expires_at<=at_time+interval '36 hours' and v.terms->'wheel_stock'='true'
    )
    select a.mid id,w.user_id,coalesce(g.granted,0) granted,coalesce(g.used,0) used,
      (select d.id from naturecare_private.reward_wheel_draws d where d.member_id=a.mid and d.choice_pending and d.created_at<=at_time-interval '2 hours') choice_id,
      (select v.id from naturecare_private.reward_vouchers v where (v.member_id=u.id or v.supervisor_auth_id=w.user_id) and v.used_at is null
        and v.order_id is null and v.claim_id is null and v.terms->'wheel_stock'='true' and v.expires_at>at_time
        and v.expires_at<=at_time+interval '36 hours' order by v.expires_at,v.id limit 1) stock_id
    from candidates a left join public.marketer_memberships u on u.id=a.mid and u.status='approved'
    left join naturecare_private.supervisor_wheel_accounts w on w.wheel_id=a.mid
    left join naturecare_private.reward_wheel_grants g on g.campaign_id=c.id and g.member_id=a.mid
    where (u.id is not null or (w.user_id is not null and naturecare_private.supervisor_storefront_enabled(w.user_id)))
      and not exists(select 1 from naturecare_private.wheel_reminders r where r.member_id=u.id and r.local_day=local_now::date)
      and not exists(select 1 from naturecare_private.supervisor_wheel_reminders r where r.user_id=w.user_id and r.local_day=local_now::date)
  loop
    topic:=c.id; step_no:=0; reason_code:=null;
    if m.stock_id is not null then
      topic:=m.stock_id; reason_code:='stock'; headline:='منتج القرص قرب تنتهي مدّته';
      msg:='راجعي مخزون القرص في قسائمكِ لتختاري البيع أو الإهداء أو الاستلام قبل انتهاء المهلة.';
    elsif m.choice_id is not null then
      topic:=m.choice_id; reason_code:='choice'; headline:='بقي تختاري هديتكِ';
      msg:='ربحتِ فرصة اختيار هدية. افتحي قرص الجوائز في مكافآتي لتأكيد هديتكِ.';
    elsif c.id is not null and not exists(select 1 from naturecare_private.reward_wheel_draws d where d.member_id=m.id and d.choice_pending) then
      progress:=naturecare_private.wheel_progress(c,m.id);
      earned:=naturecare_private.wheel_earned(c,progress);
      capacity:=naturecare_private.wheel_capacity(c,m.granted);
      step_no:=least(earned,capacity);
      if step_no>m.used and c.expires_at<=at_time+interval '36 hours' then
        reason_code:='expiry'; headline:='مهلة التدوير قاربت على الانتهاء';
        msg:=format('افتحي قرص الجوائز قبل %s بتوقيت دمشق. الأولوية لأسبقية فتح القرص.',to_char(c.expires_at at time zone 'Asia/Damascus','DD/MM HH24:MI'));
      elsif step_no>m.used and step_no>m.granted then
        reason_code:='ready'; headline:='اكتمل شرط التدوير';
        msg:='افتحي قرص الجوائز لحجز فرصتكِ حسب الكمية المتبقية. الحجز بأسبقية الفتح.';
      elsif at_time<c.ends_at and step_no=m.used and earned<capacity and earned<(c.bloom->>'max_spins')::int
        and progress>earned*c.threshold and
        (progress-earned*c.threshold>=c.threshold*0.75 or
          (c.condition in ('product','orders') and (earned+1)*c.threshold-progress=1)) then
        step_no:=earned+1; reason_code:='near'; headline:='اقتربتِ من دورة جديدة';
        msg:=case when c.condition='orders' and (earned+1)*c.threshold-progress=1
          then 'باقي طلب واحد مسلّم ومسوّى لتكملي شرط الدورة التالية.' else 'راجعي تقدّمكِ والمتبقي لفرصتكِ التالية في قرص الجوائز.' end;
      end if;
    end if;
    if reason_code is null then continue; end if;
    if m.user_id is null then
      insert into naturecare_private.wheel_reminders(member_id,subject_id,reason,step,local_day)
        values(m.id,topic,reason_code,step_no,local_now::date) on conflict do nothing;
      if not found then continue; end if;
      insert into naturecare_private.marketer_notices(member_id,kind,title,body) values(m.id,'points',headline,msg);
    else
      insert into naturecare_private.supervisor_wheel_reminders(user_id,subject_id,reason,step,local_day)
        values(m.user_id,topic,reason_code,step_no,local_now::date) on conflict do nothing;
      if not found then continue; end if;
      perform naturecare_private.leader_notify(m.user_id,'points',headline,msg,null,topic,null,
        'wheel-reminder:'||m.user_id||':'||topic||':'||reason_code||':'||step_no);
    end if;
    total:=total+1;
  end loop;
  return total;
end $$;

commit;
