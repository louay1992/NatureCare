-- Expose the supervisor's own leader inbox through the storefront's existing
-- contract. The original, full notices stay in the restricted leadership space.
create function naturecare_private.supervisor_notice_visible(n naturecare_private.leader_notices, me uuid)
returns boolean language sql stable set search_path = '' as $$
  select n.user_id=me and (n.team_id is null or exists(select from public.sales_teams t
    where t.id=n.team_id and t.active and t.supervisor_auth_id=me))
$$;

create function naturecare_private.supervisor_notice_page(me uuid, before_at timestamptz, before_id uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',n.id,'created_at',n.created_at,'read_at',n.read_at,
    'title',case when n.sensitive then 'إشعار من الفريق' else n.title end,
    'body',case when n.sensitive then 'افتحي «فريقي» لعرض التفاصيل.' else n.body end,
    'kind',case when n.sensitive then 'system' when o.id is not null then 'order'
      when n.kind in ('pickup','product') then n.kind
      when n.kind in ('club_reward','club_expiry','club_tier','points') then 'points' else 'system' end,
    'order_id',o.id,
    -- Only a current application on this same team may open a member from an old alert.
    'team_route', case when n.kind='join_request' then 'requests'
      when n.kind in ('team_code_changed','team_request_decision','team_deputy','member_transferred') or n.sensitive then 'account' end,
    'team_id',case when n.kind in ('join_request','team_code_changed','team_request_decision','team_deputy','member_transferred') then n.team_id end,
    'applicant_id',case when n.kind='join_request' and not n.sensitive and exists(
      select 1 from public.marketer_memberships m where m.id=n.ref_id and m.team_id=n.team_id and m.status='pending'
    ) then n.ref_id end,
    'pickup_id',case when not n.sensitive and n.kind='pickup' then n.ref_id end,
    'product_id',case when not n.sensitive and n.kind='product' then n.ref_id end,
    'province_id',case when not n.sensitive and n.kind='product' then n.province_id end
  ) order by n.created_at desc,n.id desc),'[]'::jsonb)
  from (select * from naturecare_private.leader_notices l where l.user_id=me
    and naturecare_private.supervisor_notice_visible(l,me)
    and (before_at is null or (l.created_at,l.id)<(before_at,before_id))
    order by l.created_at desc,l.id desc limit 100) n
    left join public.orders o on not n.sensitive and n.kind='order' and o.id=n.order_id
      and naturecare_private.supervisor_owns_sale(o,me)
$$;
revoke all on function naturecare_private.supervisor_notice_visible(naturecare_private.leader_notices,uuid),
  naturecare_private.supervisor_notice_page(uuid,timestamptz,uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.marketer_activity()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare member uuid := naturecare_private.member_id(); me uuid;
begin
  if member is null then
    me := naturecare_private.supervisor_storefront_user();
    if me is null then raise exception 'يتطلب عضوية فعالة'; end if;
    return jsonb_build_object(
      'notices',naturecare_private.supervisor_notice_page(me,null,null),
      'unread',(select count(*) from naturecare_private.leader_notices n
        where n.user_id=me and n.read_at is null and naturecare_private.supervisor_notice_visible(n,me)),
      'followups',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'order_id',f.order_id,'opened_at',f.opened_at)
        order by f.opened_at desc) from naturecare_private.marketer_followups f
        join public.orders o on o.id=f.order_id and o.seller_auth_id=me
        where f.closed_at is null and naturecare_private.supervisor_owns_sale(o,me)),'[]'::jsonb));
  end if;
  return jsonb_build_object(
    'notices',coalesce((select jsonb_agg(to_jsonb(n) - 'member_id' order by n.created_at desc,n.id desc)
      from (select * from naturecare_private.marketer_notices where member_id=member
        order by created_at desc,id desc limit 100) n),'[]'::jsonb),
    'unread',(select count(*) from naturecare_private.marketer_notices where member_id=member and read_at is null),
    'followups',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'order_id',f.order_id,'opened_at',f.opened_at)
        order by f.opened_at desc) from naturecare_private.marketer_followups f
      join public.orders o on o.id=f.order_id and o.membership_id=member where f.closed_at is null),'[]'::jsonb));
end $$;

CREATE OR REPLACE FUNCTION public.marketer_notice_history(p_before timestamp with time zone, p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare member uuid := naturecare_private.member_id(); me uuid;
begin
  if member is null then
    me := naturecare_private.supervisor_storefront_user();
    if me is null then raise exception 'يتطلب عضوية فعالة'; end if;
    if p_before is null or p_id is null then raise exception 'مؤشر الإشعارات غير صالح'; end if;
    return naturecare_private.supervisor_notice_page(me,p_before,p_id);
  end if;
  if p_before is null or p_id is null then raise exception 'مؤشر الإشعارات غير صالح'; end if;
  return coalesce((select jsonb_agg(to_jsonb(n) - 'member_id' order by n.created_at desc,n.id desc)
    from (select * from naturecare_private.marketer_notices
      where member_id=member and (created_at,id)<(p_before,p_id)
      order by created_at desc,id desc limit 100) n),'[]'::jsonb);
end $$;

CREATE OR REPLACE FUNCTION public.marketer_read_notice(p_notice uuid DEFAULT NULL::uuid, p_until timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare member uuid := naturecare_private.member_id(); me uuid;
begin
  if member is null then
    me := naturecare_private.supervisor_storefront_user();
    if me is null then raise exception 'يتطلب عضوية فعالة'; end if;
    update naturecare_private.leader_notices n set read_at=clock_timestamp()
      where n.user_id=me and n.read_at is null and naturecare_private.supervisor_notice_visible(n,me)
        and (p_notice is null or n.id=p_notice)
        and (p_notice is not null or p_until is null or n.created_at<=p_until);
    return;
  end if;
  update naturecare_private.marketer_notices set read_at = now()
    where member_id = member and read_at is null and (p_notice is null or id = p_notice)
      and (p_notice is not null or p_until is null or created_at <= p_until);
end $$;

CREATE OR REPLACE FUNCTION naturecare_private.marketer_log_pickup()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare member uuid; label text;
begin
  if tg_op='UPDATE' then
    if row(new.status,new.stage,new.captain_id) is not distinct from row(old.status,old.stage,old.captain_id) then return null; end if;
  end if;
  select id into member from public.marketer_memberships where auth_user_id=new.user_id and status='approved';
  label := case when new.status='paid' then 'تم صرف الطلب' when new.status='rejected' then 'أُغلق طلب القبض'
    when new.stage='in_progress' then 'الكابتن في الطريق' when new.stage='no_answer' then 'لم يتم الرد'
    when new.stage='closed' then 'تعذّر الوصول' when new.stage='other' then 'أضاف الكابتن ملاحظة'
    when new.captain_id is not null then 'أُسند للكابتن' else 'بانتظار الإسناد' end;
  if member is null then
    if naturecare_private.supervisor_storefront_enabled(new.user_id) then
      perform naturecare_private.leader_notify(new.user_id,'pickup','طلب قبض '||new.request_no,label,null,new.id,null,null);
    end if;
    return null;
  end if;
  insert into naturecare_private.marketer_notices(member_id,kind,pickup_id,title,body)
    values(member,'pickup',new.id,'طلب قبض '||new.request_no,label);
  return null;
end $$;

-- Join requests have no order to attach. Include no applicant information in
-- either the notification centre or the lock-screen message.
create function naturecare_private.supervisor_membership_notice() returns trigger
language plpgsql security definer set search_path = '' as $$
declare supervisor uuid;
begin
  if new.status<>'pending' or (tg_op='UPDATE' and old.status='pending' and old.team_id=new.team_id) then return null; end if;
  select t.supervisor_auth_id into supervisor from public.sales_teams t where t.id=new.team_id and t.active;
  if naturecare_private.supervisor_storefront_enabled(supervisor) then
    perform naturecare_private.leader_notify(supervisor,'join_request','طلب انضمام جديد',
      'راجعي طلب الانضمام في «فريقي».',new.team_id,new.id,null,null);
  end if;
  return null;
end $$;
revoke all on function naturecare_private.supervisor_membership_notice() from public, anon, authenticated;
create trigger supervisor_membership_notice after insert or update of status,team_id on public.marketer_memberships
  for each row execute function naturecare_private.supervisor_membership_notice();
