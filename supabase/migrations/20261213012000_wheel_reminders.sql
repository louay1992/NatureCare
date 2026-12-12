-- Notifications use the same inbox as the wheel. A reminder must never grant or reserve a turn.
begin;
create table naturecare_private.wheel_reminders (
  member_id uuid not null references public.marketer_memberships(id) on delete cascade,
  subject_id uuid not null,
  reason text not null check(reason in ('near','ready','expiry','choice','stock')),
  step integer not null,
  local_day date not null,
  primary key(member_id,subject_id,reason,step),
  unique(member_id,local_day)
);
alter table naturecare_private.wheel_reminders enable row level security;
revoke all on naturecare_private.wheel_reminders from public,anon,authenticated,service_role;

-- A separate helper allows deterministic local tests at the Damascus date boundary.
create function naturecare_private.wheel_reminder_tick(at_time timestamptz default clock_timestamp())
returns integer language plpgsql security definer set search_path='' as $$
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
      select distinct o.membership_id as mid from public.orders o where c.id is not null
        and o.order_source='marketer_app' and o.status='delivered' and o.cod_state in ('not_due','settled')
        and o.created_at>=c.eligible_from and o.created_at<c.ends_at
        and o.delivered_at>=c.eligible_from and o.delivered_at<c.ends_at
      union select member_id from naturecare_private.reward_wheel_grants where campaign_id=c.id
      union select member_id from naturecare_private.reward_wheel_draws where choice_pending
      union select member_id from naturecare_private.reward_vouchers
        where used_at is null and expires_at>at_time and expires_at<=at_time+interval '36 hours' and terms->'wheel_stock'='true'
    )
    select u.id,coalesce(g.granted,0) granted,coalesce(g.used,0) used,
      (select d.id from naturecare_private.reward_wheel_draws d where d.member_id=u.id and d.choice_pending and d.created_at<=at_time-interval '2 hours') choice_id,
      (select v.id from naturecare_private.reward_vouchers v where v.member_id=u.id and v.used_at is null
        and v.order_id is null and v.claim_id is null and v.terms->'wheel_stock'='true' and v.expires_at>at_time
        and v.expires_at<=at_time+interval '36 hours' order by v.expires_at,v.id limit 1) stock_id
    from candidates a join public.marketer_memberships u on u.id=a.mid and u.status='approved'
    left join naturecare_private.reward_wheel_grants g on g.campaign_id=c.id and g.member_id=u.id
    where not exists(select 1 from naturecare_private.wheel_reminders r where r.member_id=u.id and r.local_day=local_now::date)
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
    insert into naturecare_private.wheel_reminders(member_id,subject_id,reason,step,local_day)
      values(m.id,topic,reason_code,step_no,local_now::date) on conflict do nothing;
    if found then
      insert into naturecare_private.marketer_notices(member_id,kind,title,body) values(m.id,'points',headline,msg);
      total:=total+1;
    end if;
  end loop;
  return total;
end $$;
revoke all on function naturecare_private.wheel_reminder_tick(timestamptz) from public,anon,authenticated,service_role;
do $$
begin
  if to_regprocedure('cron.schedule(text,text,text)') is not null then
    perform cron.schedule('naturecare-wheel-reminders','15 * * * *','select naturecare_private.wheel_reminder_tick()');
  end if;
end $$;
commit;
