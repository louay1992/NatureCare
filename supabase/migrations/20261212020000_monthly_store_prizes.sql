begin;
set local lock_timeout='5s';
alter table naturecare_private.monthly_activities add column reward_kind text not null default 'points', add column reward_value numeric not null default 1, add column reward_terms jsonb not null default '{}';
alter table naturecare_private.reward_vouchers add column wheel_draw_id uuid unique references naturecare_private.reward_wheel_draws(id), add column monthly_entry_id uuid unique references naturecare_private.monthly_activity_members(id), add column store_claim_id uuid unique references naturecare_private.marketer_reward_claims(id);
update naturecare_private.reward_vouchers set wheel_draw_id=id;
do $$declare k record;begin
 for k in select conname from pg_constraint where conrelid='naturecare_private.reward_vouchers'::regclass and confrelid='naturecare_private.reward_wheel_draws'::regclass and conkey=array[1]::smallint[] loop execute format('alter table naturecare_private.reward_vouchers drop constraint %I',k.conname);end loop;
end $$;
alter table naturecare_private.reward_vouchers add constraint reward_voucher_source check(num_nonnulls(wheel_draw_id,monthly_entry_id,store_claim_id)=1);
create function naturecare_private.reward_expand_patch(p_function regprocedure,p_from text,p_to text) returns void language plpgsql set search_path='' as $$declare d text:=pg_get_functiondef(p_function);begin if position(p_from in d)=0 then raise exception 'Reward expansion anchor missing: %',p_function;end if; execute replace(d,p_from,p_to);end $$;
select naturecare_private.reward_expand_patch('naturecare_private.reward_wheel_fulfill(uuid,uuid,text,numeric,integer)',
 'reward_vouchers(id,member_id,kind,title,value,terms,expires_at)', 'reward_vouchers(id,member_id,kind,title,value,terms,expires_at,wheel_draw_id)');
select naturecare_private.reward_expand_patch('naturecare_private.reward_wheel_fulfill(uuid,uuid,text,numeric,integer)',
 '(p.terms->>''valid_days'')::integer)) on conflict', '(p.terms->>''valid_days'')::integer),d.id) on conflict');
create function naturecare_private.expanded_reward_terms(k text,v numeric,t jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$begin
 if k is null or v is null or v<=0 or v>9999999999.99 or v<>round(v,2) then raise exception 'قيمة الجائزة غير صالحة';end if;
 if k='points' then if v<>trunc(v) or v>1000000 then raise exception 'عدد النقاط غير صالح';end if;return '{}';end if;
 if k='cash' then return '{}';end if;
 if k not in('delivery_min','gift_min','product_delivery','invoice_percent','product_amount','product_credit') then raise exception 'نوع الجائزة غير صالح';end if;
 return naturecare_private.reward_terms(k,v,t);
end $$;
create function naturecare_private.monthly_reward_validate() returns trigger language plpgsql security definer set search_path='' as $$begin
 new.reward_terms:=naturecare_private.expanded_reward_terms(new.reward_kind,case when new.reward_kind='points' then new.reward_points else new.reward_value end,new.reward_terms);return new;
end $$;
create trigger monthly_reward_validate before insert or update of reward_kind,reward_value,reward_terms,reward_points on naturecare_private.monthly_activities for each row execute function naturecare_private.monthly_reward_validate();
alter function public.admin_monthly_activity_save(jsonb) rename to admin_monthly_activity_save_before_prizes;
alter function public.admin_monthly_activity_save_before_prizes(jsonb) set schema naturecare_private;
revoke all on function naturecare_private.admin_monthly_activity_save_before_prizes(jsonb) from public,anon,authenticated,service_role;
create function public.admin_monthly_activity_save(p_config jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare c uuid;k text:=coalesce(p_config->>'reward_kind','points');v numeric;terms jsonb;cfg jsonb;a naturecare_private.monthly_activities;
begin
 perform naturecare_private.monthly_activity_owner();
 if exists(select 1 from naturecare_private.monthly_activity_saves where operation_id=nullif(p_config->>'operation','')::uuid and config=p_config) then return naturecare_private.admin_monthly_activity_save_before_prizes(p_config);end if;
 v:=case when k='points' then (p_config->>'reward_points')::numeric else (p_config->>'reward_value')::numeric end;
 terms:=naturecare_private.expanded_reward_terms(k,v,coalesce(p_config->'reward_terms','{}'));
 cfg:=p_config||jsonb_build_object('reward_kind',k,'reward_value',v,'reward_terms',terms,'reward_points',case when k='points' then v else 1 end,'reward_days',coalesce((p_config->>'reward_days')::integer,30));
 c:=naturecare_private.admin_monthly_activity_save_before_prizes(cfg);
 select * into a from naturecare_private.monthly_activities where id=c for update;
 if a.state='draft' then update naturecare_private.monthly_activities set reward_kind=k,reward_value=v,reward_terms=terms where id=c;
 elsif (a.reward_kind,a.reward_value,a.reward_terms) is distinct from (k,v,terms) then raise exception 'لا يمكن تعديل جائزة حملة منشورة';end if;
 return c;
end $$;
revoke all on function public.admin_monthly_activity_save(jsonb) from public,anon,service_role;
grant execute on function public.admin_monthly_activity_save(jsonb) to authenticated;
create function naturecare_private.monthly_reward_issue(a naturecare_private.monthly_activities,e naturecare_private.monthly_activity_members) returns void language plpgsql security definer set search_path='' as $$
declare u uuid;key text:='monthly-reward:'||e.id;begin
 if e.member_id is distinct from naturecare_private.member_id() or e.campaign_id<>a.id then raise exception 'استحقاق غير صالح';end if;
 if a.reward_kind='cash' then
  select auth_user_id into strict u from public.marketer_memberships where id=e.member_id and status='approved';
  if not naturecare_private.ledger_add(u,'marketer','admin_reward',a.reward_value,null,e.id,'جائزة النشاط الشهري · '||a.reward_label,null,key) then
   if not exists(select 1 from naturecare_private.ledger_entries where dedupe_key=key and user_id=u and ref_id=e.id and amount=a.reward_value and kind='admin_reward') then raise exception 'تعذر مطابقة قيد جائزة النشاط';end if;
  end if;
 else
  insert into naturecare_private.reward_vouchers(id,member_id,kind,title,value,terms,expires_at,monthly_entry_id)
  values(e.id,e.member_id,a.reward_kind,a.reward_label,a.reward_value,a.reward_terms,clock_timestamp()+make_interval(days=>(a.reward_terms->>'valid_days')::integer),e.id);
 end if;
 insert into naturecare_private.marketer_notices(member_id,kind,title,body) values(e.member_id,'points','جائزة النشاط الشهري',case when a.reward_kind='cash' then 'أُضيفت الجائزة إلى رصيدك المالي.' else 'جائزتك متاحة في Plus ← قسائمي، وفق شروطها وصلاحيتها.' end);
end $$;
create or replace function public.marketer_monthly_activity(
  p_action text default 'view',p_campaign uuid default null,p_step integer default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  member uuid := naturecare_private.member_id();
  campaign naturecare_private.monthly_activities;
  entry naturecare_private.monthly_activity_members;
  current_task naturecare_private.monthly_activity_steps;
  next_task naturecare_private.monthly_activity_steps;
  evaluated jsonb := '[]'::jsonb;
  next_face jsonb;
  task_face jsonb;
  message_text text;
  output_status text;
  completion uuid;
  completed integer := 0;
  total_steps integer;
  opened_count integer;
  current_position integer;
  state_steps jsonb;
  reward jsonb;
  record_at timestamptz;
  cutoff timestamptz;
  live boolean;
  adjust_id uuid;
  point_expiry timestamptz;
  point_reason constant text := 'مكافأة النشاط الشهري';
  current_campaign uuid;
  historical record;
  historical_result jsonb;
  evidence_ids uuid[];
begin
  if member is null then raise exception 'يلزم حساب مسوّقة معتمد لدخول النشاط الشهري' using errcode = '42501'; end if;
  if p_action is null or p_action not in ('view','start','reveal','claim')
    or (p_action <> 'view' and p_campaign is null)
    or (p_action = 'reveal' and (p_step is null or p_step not between 2 and 8))
    or (p_action <> 'reveal' and p_step is not null) then
    raise exception 'إجراء النشاط الشهري غير صالح' using errcode = '22023';
  end if;
  select id into current_campaign from naturecare_private.monthly_activities
    where state = 'active' and starts_at <= clock_timestamp() and clock_timestamp() < ends_at;
  if p_campaign is null then
    -- Completed older entries stay reachable while their claim window is open, even while a new month is live.
    -- Only already-opened final steps can yield a claimable entry. Bound that historical work per Plus refresh.
    for historical in
      select a campaign,e entry from naturecare_private.monthly_activity_members e
      join naturecare_private.monthly_activities a on a.id = e.campaign_id
      join naturecare_private.monthly_activity_open_steps o on o.entry_id = e.id
      where e.member_id = member and e.claimed_at is null and a.id is distinct from current_campaign
        and a.claim_until >= clock_timestamp()
        and o.position = (select max(s.position) from naturecare_private.monthly_activity_steps s where s.campaign_id = a.id)
      order by a.claim_until,e.started_at,e.id limit 8
    loop
      historical_result := naturecare_private.monthly_activity_evaluate(
        historical.campaign,historical.entry,clock_timestamp()
      );
      if jsonb_array_length(historical_result) > 0 and not exists(
        select 1 from jsonb_array_elements(historical_result) x where not (x->>'complete')::boolean
      ) then
        p_campaign := (historical.campaign).id;
        exit;
      end if;
    end loop;
    p_campaign := coalesce(p_campaign,current_campaign);
    if p_campaign is null then
      select e.campaign_id into p_campaign from naturecare_private.monthly_activity_members e
      join naturecare_private.monthly_activities a on a.id = e.campaign_id
      where e.member_id = member and (e.claimed_at is not null or a.claim_until >= clock_timestamp())
      order by e.started_at desc,e.id desc limit 1;
    end if;
  end if;

  if p_action = 'start' then
    select * into campaign from naturecare_private.monthly_activities where id = p_campaign for update;
  elsif p_action in ('reveal','claim') then
    select * into campaign from naturecare_private.monthly_activities where id = p_campaign for share;
  else
    select * into campaign from naturecare_private.monthly_activities where id = p_campaign;
  end if;
  if campaign.id is not null then
    if p_action = 'view' then
      select * into entry from naturecare_private.monthly_activity_members
      where campaign_id = campaign.id and member_id = member;
    else
      select * into entry from naturecare_private.monthly_activity_members
      where campaign_id = campaign.id and member_id = member for update;
    end if;
  end if;
  record_at := clock_timestamp();
  live := campaign.state = 'active' and record_at >= campaign.starts_at and record_at < campaign.ends_at;
  if campaign.id is null or not coalesce(live or entry.id is not null,false) then
    return jsonb_build_object('status','none','campaign',null,'steps','[]'::jsonb,'task',null,
      'next',null,'completion_id',null,'completed_count',0,'reward',null,'message',null,
      'current_campaign_id',current_campaign);
  end if;
  cutoff := least(campaign.ends_at,coalesce(campaign.closed_at,campaign.ends_at));
  select count(*) into total_steps from naturecare_private.monthly_activity_steps where campaign_id = campaign.id;

  if entry.id is null then
    if p_action = 'start' and live then
      if (select count(*) from naturecare_private.monthly_activity_members where campaign_id = campaign.id) >= campaign.capacity then
        output_status := 'full'; message_text := 'اكتمل عدد المشاركات المتاح لهذا النشاط.';
      else
        insert into naturecare_private.monthly_activity_members(campaign_id,member_id,started_at)
        values(campaign.id,member,record_at) returning * into entry;
        insert into naturecare_private.monthly_activity_open_steps(entry_id,campaign_id,position,opened_at)
        values(entry.id,campaign.id,1,record_at);
      end if;
    elsif p_action <> 'view' then
      message_text := 'ابدئي النشاط الشهري قبل متابعة المهمات.';
    end if;
    if entry.id is null and output_status is null then
      if (select count(*) from naturecare_private.monthly_activity_members where campaign_id = campaign.id) >= campaign.capacity then
        output_status := 'full'; message_text := 'اكتمل عدد المشاركات المتاح لهذا النشاط.';
      else
        output_status := 'ready';
      end if;
    end if;
  end if;

  if entry.id is not null and entry.claimed_at is null then
    -- Evaluate mutations against the exact set of paid order rows that this transaction pinned. A delivery
    -- committed after the lock statement may qualify next time, but cannot enter an unprotected payout snapshot.
    if p_action in ('reveal','claim') then
      select coalesce(array_agg(locked.id),'{}'::uuid[]) into evidence_ids from (
        select o.id from public.orders o
        where o.membership_id = member and o.order_source = 'marketer_app' and o.status = 'delivered'
          and o.cod_state in ('not_due','settled') and o.delivered_at >= entry.started_at and o.delivered_at < cutoff
        order by o.id for share of o
      ) locked;
      record_at := clock_timestamp();
      live := campaign.state = 'active' and record_at >= campaign.starts_at and record_at < campaign.ends_at;
    end if;
    evaluated := naturecare_private.monthly_activity_evaluate(campaign,entry,record_at,evidence_ids);
    opened_count := jsonb_array_length(evaluated);
    select min((x->>'position')::integer) into current_position
    from jsonb_array_elements(evaluated) x where not (x->>'complete')::boolean;

    if p_action = 'reveal' and live then
      if p_step <= opened_count then
        -- Retrying the acknowledged gesture simply returns the server's current phase.
        null;
      elsif p_step = opened_count+1 and p_step <= total_steps and current_position is null then
        insert into naturecare_private.monthly_activity_open_steps(entry_id,campaign_id,position,opened_at)
        values(entry.id,campaign.id,p_step,record_at);
        evaluated := naturecare_private.monthly_activity_evaluate(campaign,entry,record_at,evidence_ids);
        opened_count := jsonb_array_length(evaluated);
        current_position := p_step;
      else
        message_text := 'أكملي المهمة الحالية قبل كشف التالية.';
      end if;
    elsif p_action = 'reveal' and not live then
      message_text := 'توقّف الكشف بانتهاء فترة النشاط.';
    end if;

    completed := coalesce(current_position-1,opened_count);
    if p_action = 'claim' and record_at <= campaign.claim_until and completed = total_steps then
      point_expiry := record_at + make_interval(days => campaign.reward_days);
      perform pg_advisory_xact_lock(61374,hashtext(member::text));
      if clock_timestamp() > campaign.claim_until then
        message_text := 'انتهت مهلة استلام الجائزة.';
      else
        if campaign.reward_kind='points' then
        insert into naturecare_private.marketer_point_adjustments(member_id,points,reason,expires_at,operation_id)
        values(member,campaign.reward_points,point_reason,point_expiry,entry.id) returning id into adjust_id;
        insert into naturecare_private.marketer_point_lots(order_id,member_id,source,earned,remaining,earned_at,expires_at)
        values(adjust_id,member,'adjustment',campaign.reward_points,campaign.reward_points,record_at,point_expiry);
        perform naturecare_private.marketer_settle_debt(member);
        insert into naturecare_private.marketer_notices(member_id,kind,title,body)
        values(member,'points','مكافأة النشاط الشهري','أُضيفت نقاط النشاط إلى كشف نقاطكِ.');
        else perform naturecare_private.monthly_reward_issue(campaign,entry);end if;
        update naturecare_private.monthly_activity_members set claimed_at = record_at,claim_proof = evaluated
        where id = entry.id returning * into entry;
      end if;
    elsif p_action = 'claim' then
      message_text := case when record_at > campaign.claim_until then 'انتهت مهلة استلام الجائزة.'
        else 'تُتاح الجائزة بعد اعتماد جميع المهمات.' end;
    end if;

    if current_position is null then
      select (evaluated->(opened_count-1)->>'completion_id')::uuid into completion;
      current_position := opened_count;
    end if;
    if entry.claimed_at is null then
      if completed = total_steps and record_at <= campaign.claim_until and message_text is distinct from 'انتهت مهلة استلام الجائزة.' then
        output_status := 'reward';
      elsif not live then
        output_status := 'expired';
      elsif completed = opened_count and opened_count < total_steps then
        output_status := 'scratch';
        select * into next_task from naturecare_private.monthly_activity_steps s
        where s.campaign_id = campaign.id and s.position = opened_count+1;
        next_face := naturecare_private.monthly_activity_step_json(next_task);
      else
        output_status := 'active';
      end if;
      select * into current_task from naturecare_private.monthly_activity_steps s
      where s.campaign_id = campaign.id and s.position = current_position;
      if current_task.position is not null then
        task_face := naturecare_private.monthly_activity_step_json(current_task,
          (evaluated->(current_position-1)->>'confirmed')::numeric,
          (evaluated->(current_position-1)->>'pending')::numeric);
      end if;
    end if;
  end if;

  if entry.claimed_at is not null then
    output_status := 'claimed'; completed := total_steps; current_position := null; completion := null;
  end if;
  if output_status in ('reward','claimed') then
    reward := jsonb_build_object('points',campaign.reward_points,'label',campaign.reward_label,
      'id',entry.id,'claimed_at',entry.claimed_at,'kind',campaign.reward_kind,'value',case when campaign.reward_kind='points' then campaign.reward_points else campaign.reward_value end,'terms',campaign.reward_terms);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('position',s.position,'state',case
    when s.position <= completed then 'done'
    when s.position = coalesce(current_position,1) and output_status not in ('claimed','expired') then 'current'
    else 'locked' end,'opened',o.id is not null,'title',case when o.id is not null then s.title end)
    order by s.position),'[]'::jsonb) into state_steps
  from naturecare_private.monthly_activity_steps s
  left join naturecare_private.monthly_activity_open_steps o on o.entry_id = entry.id
    and o.campaign_id = s.campaign_id and o.position = s.position
  where s.campaign_id = campaign.id;

  return jsonb_build_object('status',output_status,'campaign',jsonb_build_object(
    'id',campaign.id,'title',campaign.title,'description',campaign.description,'starts_at',campaign.starts_at,
    'ends_at',campaign.ends_at,'claim_until',campaign.claim_until,'step_count',total_steps,
    'reward_points',campaign.reward_points,'reward_label',campaign.reward_label,'reward_kind',campaign.reward_kind,'reward_value',campaign.reward_value,'reward_terms',campaign.reward_terms
  ),'steps',state_steps,'task',task_face,'next',next_face,'completion_id',completion,
  'completed_count',completed,'reward',reward,'message',message_text,'current_campaign_id',current_campaign);
end $$;

select naturecare_private.reward_expand_patch('public.admin_monthly_activities()',
 '''reward_points'',a.reward_points,', '''reward_kind'',a.reward_kind,''reward_value'',a.reward_value,''reward_terms'',a.reward_terms,''reward_points'',a.reward_points,');
select naturecare_private.reward_expand_patch('naturecare_private.reward_voucher_json(naturecare_private.reward_vouchers)',
 '''id'',v.id,', '''source'',case when v.monthly_entry_id is not null then ''monthly'' when v.store_claim_id is not null then ''store'' else ''wheel'' end,''id'',v.id,');
alter table public.marketer_rewards add column voucher_kind text,add column voucher_value numeric,add column voucher_terms jsonb not null default '{}';
alter table naturecare_private.marketer_reward_claims add column reward_spec jsonb;
do $$declare k record;begin for k in select conname from pg_constraint where conrelid='public.marketer_rewards'::regclass and contype='c' and pg_get_constraintdef(oid) like '%kind = ANY%' loop execute format('alter table public.marketer_rewards drop constraint %I',k.conname);end loop;end $$;
alter table public.marketer_rewards add constraint marketer_reward_expanded_kind check(kind in('cash','product','gift','voucher'));
create function naturecare_private.store_voucher_validate() returns trigger language plpgsql security definer set search_path='' as $$begin
 if new.kind='voucher' then
  if new.voucher_kind not in('delivery_min','gift_min','product_delivery','invoice_percent','product_amount','product_credit') or new.voucher_kind is null then raise exception 'اختاري نوع القسيمة';end if;
  new.voucher_terms:=naturecare_private.expanded_reward_terms(new.voucher_kind,new.voucher_value,new.voucher_terms);
 else new.voucher_kind:=null;new.voucher_value:=null;new.voucher_terms:='{}';end if;return new;
end $$;
create trigger store_voucher_validate before insert or update on public.marketer_rewards for each row execute function naturecare_private.store_voucher_validate();
create function naturecare_private.store_voucher_snapshot() returns trigger language plpgsql security definer set search_path='' as $$declare r public.marketer_rewards;begin
 select * into r from public.marketer_rewards where id=new.reward_id;
 if r.kind='voucher' then new.reward_spec:=jsonb_build_object('kind',r.voucher_kind,'value',r.voucher_value,'terms',r.voucher_terms);end if;return new;
end $$;
create trigger store_voucher_snapshot before insert on naturecare_private.marketer_reward_claims for each row execute function naturecare_private.store_voucher_snapshot();
create function naturecare_private.store_voucher_issue() returns trigger language plpgsql security definer set search_path='' as $$begin
 if new.kind='voucher' and old.state='pending' and new.state='fulfilled' then
  if new.reward_spec is null then raise exception 'بيانات القسيمة غير مكتملة';end if;
  insert into naturecare_private.reward_vouchers(id,member_id,kind,title,value,terms,expires_at,store_claim_id)
  values(new.id,new.member_id,new.reward_spec->>'kind',new.reward_name,(new.reward_spec->>'value')::numeric,new.reward_spec->'terms',clock_timestamp()+make_interval(days=>(new.reward_spec->'terms'->>'valid_days')::integer),new.id);
  insert into naturecare_private.marketer_notices(member_id,kind,title,body) values(new.member_id,'points','قسيمتك جاهزة','تم اعتماد استبدال النقاط. القسيمة متاحة في Plus ← قسائمي.');
 end if;return null;
end $$;
create trigger store_voucher_issue after update of state on naturecare_private.marketer_reward_claims for each row execute function naturecare_private.store_voucher_issue();
select naturecare_private.reward_expand_patch('naturecare_private.marketer_club_redeem_before_delivery(uuid,uuid,integer,jsonb)',
 'r.kind<>''cash''', 'r.kind not in(''cash'',''voucher'')');
-- Voucher terms are an explicit optimistic snapshot in the recipient-aware entry point.
select naturecare_private.reward_expand_patch('naturecare_private.marketer_club_redeem_before_delivery(uuid,uuid,integer,jsonb)',
 'if r.kind not in', 'if r.kind=''voucher'' and (p_recipient->''expected_voucher'') is distinct from jsonb_build_object(''kind'',r.voucher_kind,''value'',r.voucher_value,''terms'',r.voucher_terms) then raise exception ''تغيّرت شروط القسيمة؛ راجعيها مجدداً'';end if; if r.kind not in');
-- Old direct clients cannot redeem a voucher without reviewing its conditions.
select naturecare_private.reward_expand_patch('public.marketer_redeem(uuid,uuid,integer)',
 'begin', 'begin if exists(select 1 from public.marketer_rewards where id=p_reward and kind=''voucher'') then raise exception ''راجعي شروط القسيمة من متجر النقاط قبل الاستبدال'';end if;');
do $$declare p record;begin for p in select oid::regprocedure f from pg_proc where pronamespace='naturecare_private'::regnamespace and proname in('expanded_reward_terms','monthly_reward_validate','monthly_reward_issue','store_voucher_validate','store_voucher_snapshot','store_voucher_issue') loop execute format('revoke all on function %s from public,anon,authenticated,service_role',p.f);end loop;end $$;
drop function naturecare_private.reward_expand_patch(regprocedure,text,text);
notify pgrst,'reload schema';
commit;
