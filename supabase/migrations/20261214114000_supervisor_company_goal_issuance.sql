-- All claim and voucher paths lock the same goal before counting its
-- distinct winners. Occupying one seat never consumes a second seat when
-- that same winner later collects the goal's other award.
begin;
set local lock_timeout = '5s';

-- The original query compared member_id with <>. Once member_id can be
-- null, both identities must be checked explicitly before any state is read.
create or replace function public.marketer_redeem_goal_voucher(p_voucher uuid,p_order uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  member uuid:=naturecare_private.member_id(); actor uuid:=public.current_business_auth_id();
  supervisor uuid; v naturecare_private.marketer_goal_vouchers; g public.marketer_sales_goals;
  qualified boolean; o public.orders; credit numeric; base numeric; msg text; role_name text:='marketer';
begin
  if member is null then
    supervisor:=naturecare_private.supervisor_storefront_user();
    role_name:='supervisor';
  end if;
  if actor is null or (member is null and supervisor is distinct from actor) or p_voucher is null then
    raise exception 'يتطلب عضوية فعالة';
  end if;
  select * into v from naturecare_private.marketer_goal_vouchers
    where id=p_voucher and (member_id=member or supervisor_auth_id=supervisor);
  if not found then raise exception 'القسيمة غير موجودة'; end if;
  -- Lock the original qualification evidence before the wallet. A return
  -- finishing first must be reflected in the progress checked at redemption.
  if v.state='active' and v.goal_id is not null then
    select * into g from public.marketer_sales_goals where id=v.goal_id for share;
    qualified:=naturecare_private.goal_prize_qualified(g,member,supervisor);
  end if;
  -- Follow order operations' lock order. Never lock a different seller's
  -- order. A competing claim on the same eligible order must finish first.
  if p_order is not null then
    select * into o from public.orders s where s.id=p_order and
      (s.membership_id=member or (supervisor is not null and s.seller_auth_id=supervisor
        and s.origin_team_id=(naturecare_private.my_primary_team(supervisor)).id
        and naturecare_private.supervisor_owns_sale(s,supervisor))) for share;
  end if;
  perform pg_advisory_xact_lock(61372,hashtext(actor::text));
  perform pg_advisory_xact_lock(61374,hashtext(coalesce(member,supervisor)::text));
  select * into v from naturecare_private.marketer_goal_vouchers
    where id=p_voucher and (member_id=member or supervisor_auth_id=supervisor) for update;
  if not found then raise exception 'القسيمة غير موجودة'; end if;
  if v.state='used' then
    if v.order_id is not distinct from p_order then return public.marketer_programme(); end if;
    raise exception 'استُخدمت هذه القسيمة من قبل';
  end if;
  if v.state='cancelled' then raise exception 'أُلغيت هذه القسيمة'; end if;
  if v.expires_at<=clock_timestamp() then raise exception 'انتهت صلاحية القسيمة'; end if;
  -- An issued voucher is already a seat. The shared cap check preserves
  -- this prior winner even when another participant has filled the pool.
  if v.goal_id is not null then
    if qualified is not true then
      raise exception 'تغيّر استحقاق القسيمة بعد المرتجعات؛ راجعي الإدارة';
    end if;
    if naturecare_private.goal_winner_available(v.goal_id,member,supervisor) is not true then
      raise exception 'اكتمل عدد الفائزات في هذا الهدف';
    end if;
  end if;
  if v.kind='fixed' then
    if p_order is not null then raise exception 'هذه القسيمة تُضاف إلى رصيدك دون طلب'; end if;
    credit:=v.value;
  else
    if p_order is null then raise exception 'اختاري الطلب الذي تُطبَّق عليه القسيمة'; end if;
    if o.id is null then raise exception 'الطلب غير متاح لهذه القسيمة'; end if;
    if o.status<>'delivered' or o.created_at<v.issued_at or o.created_at>=v.expires_at then
      raise exception 'تُطبَّق القسيمة على طلب مسلَّم أُنشئ بعد إصدارها وخلال صلاحيتها';
    end if;
    if exists(select from naturecare_private.marketer_goal_vouchers where order_id=p_order) then
      raise exception 'طُبّقت قسيمة أخرى على هذا الطلب';
    end if;
    base:=case when supervisor is not null then naturecare_private.supervisor_goal_voucher_base(p_order)
               else naturecare_private.goal_voucher_order_base(p_order) end;
    if v.min_order is not null and base<v.min_order then
      raise exception 'قيمة الطلب أقل من الحد الأدنى للقسيمة (% ل.س)',to_char(v.min_order,'FM999G999G999G990');
    end if;
    credit:=round(base*v.value/100,2);
    if v.cap is not null then credit:=least(v.cap,credit); end if;
    if credit<=0 then raise exception 'لا قيمة للقسيمة على هذا الطلب'; end if;
  end if;
  update naturecare_private.marketer_goal_vouchers set state='used',used_at=now(),
    order_id=p_order,order_no=o.order_no,amount=credit where id=v.id;
  if not naturecare_private.ledger_add(actor,role_name,'admin_reward',credit,null,v.id,
    case when v.source='goal' then 'قسيمة هدف · ' else 'قسيمة · ' end||v.title||' · '||v.code,actor,'goal-voucher:'||v.id)
  then raise exception 'تعذر مطابقة قيد القسيمة'; end if;
  -- A percent award may include fractions. Show precisely the ledger
  -- amount in the notice, without rounding it to a whole currency unit.
  msg:='أُضيف '||rtrim(rtrim(to_char(credit,'FM999,999,999,990.00'),'0'),'.')
    ||' ل.س إلى رصيدك من القسيمة '||v.code||'.';
  if supervisor is not null then
    perform naturecare_private.leader_notify(supervisor,'points','استُخدمت قسيمتك',msg,
      null,v.id,null,'goal-voucher-used:'||v.id);
  else
    insert into naturecare_private.marketer_notices(member_id,kind,title,body)
      values(member,'points','استُخدمت قسيمتك',msg);
  end if;
  return public.marketer_programme();
end $$;

create function naturecare_private.issue_company_goal_voucher(p_goal uuid,p_member uuid,p_supervisor uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare g public.marketer_sales_goals; p jsonb; v naturecare_private.marketer_goal_vouchers; msg text;
begin
  if p_goal is null or num_nonnulls(p_member,p_supervisor)<>1 then return false; end if;
  select * into g from public.marketer_sales_goals where id=p_goal for share;
  perform pg_advisory_xact_lock(61375,hashtext(p_goal::text));
  if g.id is null or g.voucher_kind is null or not g.active or now()<g.starts_at
     or now()>=g.ends_at+interval '14 days' then return false; end if;
  if exists(select from naturecare_private.marketer_goal_vouchers where goal_id=p_goal
            and (member_id=p_member or supervisor_auth_id=p_supervisor)) then return false; end if;
  if p_supervisor is not null then
    if not naturecare_private.supervisor_goal_qualified(p_goal,p_supervisor) then return false; end if;
  else
    if not exists(select from public.marketer_memberships where id=p_member and status='approved') then
      return false;
    end if;
    p:=naturecare_private.goal_metric_progress(g,p_member);
    if not coalesce((p->>'progress')::bigint>=g.target and (p->>'eligible')::boolean,false) then return false; end if;
  end if;
  if naturecare_private.goal_winner_available(p_goal,p_member,p_supervisor) is not true then return false; end if;
  insert into naturecare_private.marketer_goal_vouchers(code,goal_id,member_id,supervisor_auth_id,title,kind,value,cap,expires_at)
  values(naturecare_private.club_voucher_code(),g.id,p_member,p_supervisor,g.title,g.voucher_kind,g.voucher_value,
    g.voucher_cap,now()+make_interval(days=>g.voucher_days)) returning * into v;
  msg:='أنجزتِ «'||g.title||'». قسيمتك '||v.code||' صالحة حتى '||
    to_char(v.expires_at at time zone 'Asia/Damascus','DD/MM/YYYY')||'. تجدينها في أهدافي.';
  if p_supervisor is not null then
    perform naturecare_private.leader_notify(p_supervisor,'points','حصلتِ على قسيمة',msg,
      null,v.id,null,'goal-voucher-issued:'||v.id);
  else
    insert into naturecare_private.marketer_notices(member_id,kind,title,body)
      values(p_member,'points','حصلتِ على قسيمة',msg);
  end if;
  return true;
end $$;

create or replace function naturecare_private.goal_voucher_issue(p_goal uuid,p_member uuid)
returns boolean language sql security definer set search_path = '' as $$
  select naturecare_private.issue_company_goal_voucher(p_goal,p_member,null)
$$;

-- Refresh catches goals published after qualifying deliveries. It considers
-- the same issuance window as the delivery trigger, never a team's challenge.
create function naturecare_private.supervisor_goal_voucher_sweep(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare team uuid; goal uuid;
begin
  if p_user is null or p_user is distinct from naturecare_private.supervisor_storefront_user() then
    raise exception 'غير مسموح';
  end if;
  team:=(naturecare_private.my_primary_team(p_user)).id;
  for goal in select g.id from public.marketer_sales_goals g where g.active and g.voucher_kind is not null
    and g.starts_at<=now() and g.ends_at>now()-interval '14 days' and (g.team_id is null or g.team_id=team)
    and g.ends_at>(select activated_at from naturecare_private.supervisor_goal_rollout)
    and not exists(select from naturecare_private.marketer_goal_vouchers v where v.goal_id=g.id and v.supervisor_auth_id=p_user)
    order by g.id loop
    perform naturecare_private.issue_company_goal_voucher(goal,null,p_user);
  end loop;
end $$;

create function naturecare_private.supervisor_goal_vouchers_on_delivery() returns trigger
language plpgsql security definer set search_path = '' as $$
declare goal uuid; stamp timestamptz:=coalesce(new.delivered_at,now());
begin
  if not naturecare_private.supervisor_owns_sale(new,new.seller_auth_id)
     or not naturecare_private.supervisor_storefront_enabled(new.seller_auth_id)
     or new.origin_team_id is distinct from (naturecare_private.my_primary_team(new.seller_auth_id)).id
     then return null; end if;
  for goal in select g.id from public.marketer_sales_goals g where g.active and g.voucher_kind is not null
    and g.starts_at<=stamp and g.ends_at>stamp and (g.team_id is null or g.team_id=new.origin_team_id)
    order by g.id loop
    perform naturecare_private.issue_company_goal_voucher(goal,null,new.seller_auth_id);
  end loop;
  return null;
end $$;
revoke all on function naturecare_private.issue_company_goal_voucher(uuid,uuid,uuid),
  naturecare_private.supervisor_goal_voucher_sweep(uuid),
  naturecare_private.supervisor_goal_vouchers_on_delivery() from public, anon, authenticated, service_role;
create trigger supervisor_company_goal_delivery after update of status on public.orders
  for each row when (new.status='delivered' and old.status is distinct from new.status and new.seller_role='supervisor')
  execute function naturecare_private.supervisor_goal_vouchers_on_delivery();
commit;
