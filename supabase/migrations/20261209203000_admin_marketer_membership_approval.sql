-- Share the membership transition between a team's supervisor and the full administration console.
create function naturecare_private.decide_marketer_membership(
 p_member uuid,p_approve boolean,p_admin boolean,p_expected_team uuid
) returns void language plpgsql security definer set search_path='' as $$
declare m public.marketer_memberships; actor uuid; mid uuid;
begin
 if p_admin then
  if not coalesce(naturecare_private.console_full_admin(),false) then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  actor:=public.current_business_auth_id();
  if actor is null or p_expected_team is null then raise exception 'تعذّر التحقق من الحساب أو الفريق'; end if;
 else
  actor:=naturecare_private.sales_actor();
 end if;

 if not public.subscription_is_current() or not public.owner_runtime_available() then
  raise exception 'غير مسموح';
 end if;
 select mm.* into m from public.marketer_memberships mm join public.sales_teams t on t.id=mm.team_id
 where mm.id=p_member and t.active
 and ((p_admin and mm.team_id=p_expected_team and mm.auth_user_id is not null)
     or (not p_admin and t.supervisor_auth_id=actor))
 for update of mm for share of t;
 if not found then
  if p_admin then raise exception 'تعذّر تفعيل العضوية. تحقّق من الحساب والفريق ثم حدّث التفاصيل.'; end if;
  raise exception 'غير مسموح';
 end if;
 -- A retry after a successful approval must keep the original decider and marketer record.
 if p_admin and m.status='approved' then return; end if;
 if m.status<>'pending' then raise exception 'تمت معالجة الطلب سابقًا'; end if;
 if p_approve is null then raise exception 'اختر القرار'; end if;
 if p_approve then
  insert into public.marketers(name,phone,governorate)
  select m.name,m.phone,p.name from public.delivery_provinces p where p.id=m.province_id
  returning id into mid;
 end if;
 update public.marketer_memberships set status=case when p_approve then 'approved' else 'rejected' end,
 marketer_id=mid,decided_by=actor,decided_at=now() where id=m.id;
end $$;
revoke all on function naturecare_private.decide_marketer_membership(uuid,boolean,boolean,uuid) from public,anon,authenticated;

create or replace function public.commerce_decide_member(p_member uuid,p_approve boolean) returns void
language sql security definer set search_path='' as $$
 select naturecare_private.decide_marketer_membership(p_member,p_approve,false,null);
$$;

create function public.admin_approve_marketer_membership(p_member uuid,p_expected_team uuid) returns void
language sql security definer set search_path='' as $$
 select naturecare_private.decide_marketer_membership(p_member,true,true,p_expected_team);
$$;
revoke all on function public.admin_approve_marketer_membership(uuid,uuid) from public,anon,authenticated;
grant execute on function public.admin_approve_marketer_membership(uuid,uuid) to authenticated;
notify pgrst,'reload schema';
