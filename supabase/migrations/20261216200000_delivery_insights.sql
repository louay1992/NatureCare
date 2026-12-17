-- All-day cohorts use Damascus dates, never the truncated monitoring list.
create table naturecare_private.day_reward_rules(
 effective date primary key, enabled boolean not null, tiers jsonb not null, changed_by uuid not null,
 changed_at timestamptz not null default clock_timestamp()
);
create table naturecare_private.day_rewards(
 captain uuid references public.captains, day date, amount numeric not null check(amount>0),
 detail jsonb not null, approved_by uuid not null, approved_at timestamptz not null default clock_timestamp(),
 paid_at timestamptz, paid_by uuid, reference text unique, primary key(captain,day)
);
revoke all on naturecare_private.day_rewards,naturecare_private.day_reward_rules from public,anon,authenticated;
-- Serialise even backdated incentive plans against the same captain's review.
create function naturecare_private.guard_day_rewards() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(new.captain_id::text,407));
 if exists(select from naturecare_private.day_rewards r where r.captain=new.captain_id
    and new.starts_at<(r.day+1)::timestamp at time zone 'Asia/Damascus' and new.ends_at>r.day::timestamp at time zone 'Asia/Damascus')
   then raise exception 'اختر بداية دورة بعد يوم حافز معتمد'; end if;
 return new;
end $$;
revoke all on function naturecare_private.guard_day_rewards() from public,anon,authenticated;
create trigger guard_day_rewards before insert or update of starts_at,ends_at,captain_id on naturecare_private.captain_incentive_cycles
 for each row execute function naturecare_private.guard_day_rewards();

create function naturecare_private.delivery_facts(f date,t date,a uuid)
returns table(oid uuid,day date,area uuid,seller uuid,cap uuid,fast boolean,fee numeric,opened boolean,confirmed boolean,
 minutes numeric,price_issue boolean,item_issue boolean,rescued boolean,eligible boolean,same_day boolean,on_time boolean,reason text)
language sql stable security definer set search_path='' as $$
 with base as (
  select x.id, (x.created at time zone 'Asia/Damascus')::date d, o.area_id,x.seller,o.captain_id,x.ever_fast,x.base_fee,
   x.first_opened is not null or h.seen is true seen,x.approval='confirmed' ok,
   case when x.approval='confirmed' then extract(epoch from (x.decision_at-x.created))/60 end mins,
   h.price,h.items,(h.items or h.price) and o.status='delivered' and x.approval='confirmed' saved,
   o.status='delivered' and (o.delivered_at at time zone 'Asia/Damascus')::date=(x.created at time zone 'Asia/Damascus')::date same_day,
   o.status='delivered' and x.applied and o.delivered_at<=x.due punctual,
   case when x.receipt in ('missing','different') and x.reviewed is null then 'receipt'
    when x.approval in ('dispute','unknown') then 'dispute'
    when x.readiness='later' or (x.ready_at at time zone 'Asia/Damascus')::date>(x.created at time zone 'Asia/Damascus')::date then 'postponed'
    when x.required and x.approval='pending' and x.decision_at is null then 'unconfirmed'
    when o.status in ('returned','cancelled','no_answer','closed') then o.status::text
    when exists(select from public.order_supply_claims where order_id=o.id and status='open') then 'stock'
    when x.ever_fast and x.phase in ('review','late') then 'expired'
    when x.ever_fast and not x.applied then 'fallback'
    when o.status<>'delivered' then 'open'
    when (o.delivered_at at time zone 'Asia/Damascus')::date<>(x.created at time zone 'Asia/Damascus')::date then 'late'
    else 'success' end why
  from naturecare_private.express_contract x join public.orders o on o.id=x.id
  left join lateral (select bool_or(event in ('opened','confirmed','dispute','unknown')) seen,
    bool_or(event='dispute' and detail ? 'agreed') price,
    bool_or(event='dispute' and jsonb_array_length(detail->'issues')>0) items
    from naturecare_private.express_events where sale=x.id) h on true
  where x.created>=f::timestamp at time zone 'Asia/Damascus' and x.created<(t+1)::timestamp at time zone 'Asia/Damascus'
    and (a is null or o.area_id=a)
 )
 select id,d,area_id,seller,captain_id,ever_fast,base_fee,seen,ok,mins,price,items,saved,
   why in ('success','open','late','expired','fallback'),same_day,punctual,why from base
$$;

-- One cohort scan for all captains, even on a large network.
create function naturecare_private.day_scores(d date,only_captain uuid default null)
returns table(captain uuid,score jsonb) language sql stable security definer set search_path='' as $$
 with cohort as (
 select cap,count(*) filter(where eligible and not fast) n,
 count(*) filter(where eligible and not fast and same_day) delivered,
 coalesce(sum(fee) filter(where eligible and not fast and same_day),0) fees,
 jsonb_agg(oid order by oid) filter(where eligible and not fast) orders
 from naturecare_private.delivery_facts(d,d,null)
 where cap is not null and (only_captain is null or cap=only_captain) group by cap
 ), plan as (select * from naturecare_private.day_reward_rules where effective<=d order by effective desc limit 1),
 fractions as (select *,coalesce(100.0*delivered/nullif(n,0),0) ratio,
 exists(select from naturecare_private.captain_incentive_cycles where captain_id=cap and starts_at<(d+1)::timestamp at time zone 'Asia/Damascus'
   and ends_at>d::timestamp at time zone 'Asia/Damascus') overlap_cycle from cohort),
 calc as (select s.*,coalesce((select max((v->>'rate')::numeric) from plan p,jsonb_array_elements(p.tiers) v
  where p.enabled and not s.overlap_cycle and (v->>'min')::numeric<=s.ratio),0) rate from fractions s)
 select cap,to_jsonb(calc)||jsonb_build_object('amount',round(fees*rate/100,2)) from calc
$$;

create function public.express_report(p_action text default 'read',p_data jsonb default '{}')
 returns jsonb language plpgsql security definer set search_path='' as $$
declare today date:=(now() at time zone 'Asia/Damascus')::date;
 f date:=coalesce((p_data->>'from')::date,today-6); t date:=coalesce((p_data->>'to')::date,today);
 d date:=coalesce((p_data->>'day')::date,today-1); a uuid:=(p_data->>'area')::uuid; c uuid:=(p_data->>'captain')::uuid;
 tiers jsonb:=p_data->'tiers'; v jsonb; last_min numeric:=0; last_rate numeric:=0; score jsonb;
 ref text:=btrim(p_data->>'reference'); sums jsonb; rewards jsonb;
begin
 if naturecare_private.console_full_admin() is not true then raise exception 'يلزم حساب الإدارة الكامل'; end if;
 if not isfinite(f) or not isfinite(d) or f>t or t>today or d>today then raise exception 'راجع التاريخ'; end if;
 if p_action='plan' then
   if jsonb_typeof(tiers) is distinct from 'array' or jsonb_array_length(tiers) not between 1 and 8 then raise exception 'راجع الشرائح'; end if;
   for v in select value from jsonb_array_elements(tiers) loop
     if jsonb_typeof(v->'min') is distinct from 'number' or jsonb_typeof(v->'rate') is distinct from 'number'
       or (v->>'min')::numeric<=last_min or (v->>'rate')::numeric<last_rate
       or (v->>'min')::numeric>100 or (v->>'rate')::numeric>100 then raise exception 'رتّب الشرائح تصاعدياً حتى ١٠٠٪'; end if;
     last_min:=(v->>'min')::numeric; last_rate:=(v->>'rate')::numeric;
   end loop;
   insert into naturecare_private.day_reward_rules(effective,enabled,tiers,changed_by) values(today+1,p_data->'enabled'='true',tiers,auth.uid())
    on conflict(effective) do update set enabled=excluded.enabled,tiers=excluded.tiers,changed_by=auth.uid(),changed_at=clock_timestamp();
   insert into naturecare_private.express_events(event,detail) values('day_plan',jsonb_build_object('tiers',tiers,'effective',today+1,'enabled',p_data->'enabled'));
 elsif p_action in ('approve','paid') then
   if d>=today or c is null then raise exception 'تنتظر المكافأة إغلاق اليوم'; end if;
   perform pg_advisory_xact_lock(hashtextextended(c::text,407));
   select ds.score into strict score from naturecare_private.day_scores(d,c) ds;
   if score->'amount' is distinct from p_data->'amount' or (score->>'amount')::numeric<=0 then raise exception 'راجع الاستحقاق المحدث'; end if;
   if p_action='approve' then
     insert into naturecare_private.day_rewards(captain,day,amount,detail,approved_by) values(c,d,(score->>'amount')::numeric,score,auth.uid());
   else
     if coalesce(length(ref),0) not between 4 and 100 then raise exception 'أدخل مرجع دفع فريداً'; end if;
     update naturecare_private.day_rewards set paid_at=clock_timestamp(),paid_by=auth.uid(),reference=ref
      where captain=c and day=d and paid_at is null and detail=score;
     if not found then raise exception 'تغيّر الاستحقاق أو سُجّل الصرف مسبقاً'; end if;
   end if;
   perform public.notify('captain',c,'status','info',case when p_action='approve' then 'اعتُمد حافز اليوم نفسه' else 'سُجّل صرف حافز اليوم نفسه' end,
      d::text||' · '||public.fmt_money((score->>'amount')::numeric),null);
 elsif p_action<>'read' then raise exception 'إجراء غير متاح'; end if;
 with facts as materialized (select * from naturecare_private.delivery_facts(f,t,a)),
 groups as (
  select area,cap,seller,grouping(area,cap,seller) grp,count(*) n,count(*) filter(where opened) opened,
   count(*) filter(where confirmed) confirmed,round(avg(minutes),1) minutes,count(*) filter(where price_issue) prices,
   count(*) filter(where item_issue) products,count(*) filter(where rescued) rescued,
   count(*) filter(where fast) demand,count(*) filter(where eligible) eligible,count(*) filter(where same_day and eligible) same_day,
   count(*) filter(where fast and eligible) fast_count,count(*) filter(where on_time and eligible) on_time
  from facts group by grouping sets((),(area),(area,cap),(area,seller))
 )
 select jsonb_build_object('rows',(select jsonb_agg(to_jsonb(g)||jsonb_build_object('name',case when g.seller is not null then naturecare_private.person_name(g.seller) else k.name end) order by g.grp desc,g.n desc)
  from groups g left join public.captains k on k.id=g.cap),
  'reasons',(select jsonb_agg(to_jsonb(h)) from (select area,reason,count(*) n from facts where reason<>'success' group by area,reason order by 3 desc) h)) into sums;
 select jsonb_agg(jsonb_build_object('captain',c1.id,'name',c1.name,'approved',r.approved_at,'paid',r.paid_at,
   'reference',r.reference,'score',coalesce(r.detail,ds.score)-'orders') order by c1.name) into rewards
 from public.captains c1 left join naturecare_private.day_rewards r on r.captain=c1.id and r.day=d
 left join naturecare_private.day_scores(d) ds on ds.captain=c1.id
 where r.day is not null or ds.captain is not null;
 return sums||jsonb_build_object('from',f,'to',t,'day',d,'today',today,'rewards',rewards,
  'plan',(select to_jsonb(p)-'changed_by' from naturecare_private.day_reward_rules p order by effective desc limit 1));
end $$;
revoke all on function naturecare_private.delivery_facts(date,date,uuid),naturecare_private.day_scores(date,uuid) from public,anon,authenticated;
revoke all on function public.express_report(text,jsonb) from public,anon;
grant execute on function public.express_report(text,jsonb) to authenticated;
