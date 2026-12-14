-- Existing admin-only endpoints keep their filters, pagination, audit and
-- replay keys. A supervisor's name is joined from staff, never by borrowing
-- her team's marketer. The salesperson endpoint omits both internal IDs.
begin;
set local lock_timeout = '5s';

create or replace function naturecare_private.club_voucher_admin(v naturecare_private.marketer_goal_vouchers)
returns jsonb language sql stable security definer set search_path = '' as $$
  select naturecare_private.goal_voucher_public(v)||jsonb_build_object(
    'member_id',v.member_id,'supervisor_auth_id',v.supervisor_auth_id,
    'role',case when v.supervisor_auth_id is null then 'marketer' else 'supervisor' end,
    'issued_by',v.issued_by,'cancelled_by',v.cancelled_by,
    'marketer',coalesce(m.name,a.name),'phone',coalesce(m.phone,a.phone),
    'team_id',t.id,'team',t.name,'goal',g.title)
  from (select 1) x left join public.marketer_memberships m on m.id=v.member_id
    left join naturecare_private.staff_accounts a on a.user_id=v.supervisor_auth_id
    left join public.marketer_sales_goals g on g.id=v.goal_id
    left join public.sales_teams t on t.id=case when v.member_id is not null then m.team_id else g.team_id end
$$;

create or replace function naturecare_private.club_voucher_scope(p_query text,p_source text)
returns setof naturecare_private.marketer_goal_vouchers language sql stable security definer set search_path = '' as $$
  select v.* from naturecare_private.marketer_goal_vouchers v
  left join public.marketer_memberships m on m.id=v.member_id
  left join naturecare_private.staff_accounts a on a.user_id=v.supervisor_auth_id
  cross join lateral(select nullif(btrim(coalesce(p_query,'')),'') q) x
  cross join lateral(select case when regexp_replace(coalesce(x.q,''),'[0-9[:space:]+().-]','','g')=''
    then regexp_replace(coalesce(x.q,''),'[^0-9]','','g') else '' end digits) d
  where (p_source is null or v.source=p_source)
    and (x.q is null or v.code ilike naturecare_private.club_like(x.q)
      or coalesce(m.name,a.name) ilike naturecare_private.club_like(x.q)
      or v.title ilike naturecare_private.club_like(x.q)
      or (length(d.digits)>=3 and regexp_replace(coalesce(m.phone,a.phone,''),'[^0-9]','','g') like '%'||d.digits||'%'))
$$;

create or replace function public.admin_club_voucher_action(p_voucher uuid,p_action text,p_expires_at timestamptz,
  p_reason text,p_operation uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid:=public.current_business_auth_id(); prior jsonb; v naturecare_private.marketer_goal_vouchers;
  owner uuid; why text:=nullif(btrim(p_reason),''); kind text; result jsonb; previous timestamptz;
  heading text; msg text;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if p_action is null or p_action not in ('cancel','extend') then raise exception 'إجراء غير صالح'; end if;
  kind:='voucher_'||p_action;
  prior:=naturecare_private.club_admin_replay(p_operation,kind);
  if prior is not null then return prior; end if;
  select coalesce(member_id,supervisor_auth_id) into owner from naturecare_private.marketer_goal_vouchers where id=p_voucher;
  if owner is null then raise exception 'القسيمة غير موجودة'; end if;
  perform pg_advisory_xact_lock(61374,hashtext(owner::text));
  select * into v from naturecare_private.marketer_goal_vouchers where id=p_voucher for update;
  if not found or coalesce(v.member_id,v.supervisor_auth_id) is distinct from owner then raise exception 'القسيمة غير موجودة'; end if;
  if v.state='used' then raise exception 'استُخدمت القسيمة؛ لا يمكن تعديلها'; end if;
  if v.state='cancelled' then raise exception 'القسيمة ملغاة من قبل'; end if;
  if why is not null and length(why) not between 3 and 300 then raise exception 'السبب بين 3 و300 حرف'; end if;
  previous:=v.expires_at;
  if p_action='cancel' then
    if why is null then raise exception 'اكتبي سبب الإلغاء'; end if;
    update naturecare_private.marketer_goal_vouchers set state='cancelled',cancelled_at=now(),
      cancelled_by=actor,cancel_reason=why where id=v.id returning * into v;
    heading:='أُلغيت قسيمة';
    msg:='أُلغيت القسيمة '||v.code||' («'||v.title||'»): '||why||'.';
  else
    if p_expires_at is null or p_expires_at<=now()+interval '1 hour' or p_expires_at<=v.expires_at
       or p_expires_at>now()+interval '730 days' then
      raise exception 'اختاري تاريخاً بعد الصلاحية الحالية وبعد ساعة من الآن، وخلال سنتين';
    end if;
    update naturecare_private.marketer_goal_vouchers set expires_at=p_expires_at where id=v.id returning * into v;
    heading:='مُدّدت صلاحية قسيمتك';
    msg:='القسيمة '||v.code||' («'||v.title||'») صالحة الآن حتى '||naturecare_private.club_damascus_date(v.expires_at)||'.';
  end if;
  if v.supervisor_auth_id is not null then
    perform naturecare_private.leader_notify(v.supervisor_auth_id,'points',heading,msg,
      null,v.id,null,'goal-voucher-operation:'||p_operation);
  else
    insert into naturecare_private.marketer_notices(member_id,kind,title,body) values(v.member_id,'points',heading,msg);
  end if;
  result:=jsonb_build_object('voucher',naturecare_private.club_voucher_admin(v));
  insert into naturecare_private.club_admin_operations(id,actor,kind,member_id,target,reason,detail,result)
  values(p_operation,actor,kind,v.member_id,v.id,why,
    jsonb_build_object('from',previous,'to',v.expires_at)
      ||case when v.supervisor_auth_id is null then '{}'::jsonb
             else jsonb_build_object('supervisor_auth_id',v.supervisor_auth_id) end,result);
  return result;
end $$;
commit;
