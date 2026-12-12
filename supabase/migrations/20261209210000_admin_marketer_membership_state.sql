-- Membership suspension is reversible. Keep the existing identity, orders and financial rights;
-- decided_at is the details sheet's optimistic token, and the audit trigger preserves each decision.
create function public.admin_set_marketer_membership_active(
 p_member uuid,p_active boolean,p_expected_team uuid,p_expected_decided_at timestamptz
) returns void language plpgsql security definer set search_path='' as $$
declare m public.marketer_memberships; actor uuid; desired text;
begin
 if not coalesce(naturecare_private.console_full_admin(),false) then raise exception 'يلزم حساب الإدارة الكامل'; end if;
 actor:=public.current_business_auth_id();
 if actor is null or p_active is null or p_expected_team is null then raise exception 'تعذّر التحقق من الحساب أو قرار العضوية'; end if;
 desired:=case when p_active then 'approved' else 'suspended' end;
 select * into m from public.marketer_memberships where id=p_member for update;
 if not found or m.team_id is distinct from p_expected_team then
  raise exception 'تغيّر الفريق أو لم تعد العضوية متاحة. حدّث التفاصيل ثم حاول مجددًا.';
 end if;
 if m.status not in ('approved','suspended') then raise exception 'يمكن تغيير تفعيل العضويات المعتمدة أو الموقوفة فقط'; end if;
 if p_active then
  if m.auth_user_id is null or m.marketer_id is null then raise exception 'يتطلب إعادة التفعيل حساب مسوّقة مرتبطًا'; end if;
  -- Existing profile/phone edits take these rows in different orders. Keep eligibility stable
  -- through this decision, but ask for a retry instead of waiting in a lock cycle with an edit.
  begin
   perform 1 from public.sales_teams where id=m.team_id and active for share nowait;
   if not found then raise exception 'يتطلب إعادة التفعيل فريقًا فعالًا'; end if;
   perform 1 from public.marketers where id=m.marketer_id and active for share nowait;
   if not found then raise exception 'سجل المسوّقة موقوف. راجع الإدارة قبل إعادة تفعيل العضوية.'; end if;
  exception when lock_not_available then
   raise exception 'هناك تحديث جارٍ على الحساب أو الفريق. حدّث التفاصيل ثم حاول مجددًا.';
  end;
 end if;
 -- A lost response can be retried, but an older opposite decision cannot undo a later transition.
 if m.status=desired then return; end if;
 if m.decided_at is distinct from p_expected_decided_at then
  raise exception 'تغيّرت حالة العضوية. حدّث التفاصيل ثم حاول مجددًا.';
 end if;
 update public.marketer_memberships set status=desired,decided_by=actor,
  decided_at=greatest(clock_timestamp(),m.decided_at+interval '1 microsecond') where id=m.id;
end $$;
revoke all on function public.admin_set_marketer_membership_active(uuid,boolean,uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.admin_set_marketer_membership_active(uuid,boolean,uuid,timestamptz) to authenticated;

-- The submit paths check membership before pricing without locking it. Lock again at their shared
-- insertion boundary: an in-flight order either commits before suspension, or waits and is refused.
-- Updates/settlements of existing orders retain their historical membership and remain unaffected.
create function naturecare_private.guard_active_order_membership() returns trigger
language plpgsql security definer set search_path='' as $$
declare m public.marketer_memberships;
begin
 select * into m from public.marketer_memberships where id=new.membership_id for share;
 if not found or m.status<>'approved' then raise exception 'يتطلب إنشاء الطلب عضوية فعالة'; end if;
 return new;
end $$;
revoke all on function naturecare_private.guard_active_order_membership() from public,anon,authenticated;
create trigger nc_active_order_membership before insert on public.orders
 for each row when(new.membership_id is not null) execute function naturecare_private.guard_active_order_membership();

-- Wallet purchases keep the buyer in their private record instead of orders.membership_id.
-- This only guards new marketer purchases; leaders and historical settlement are unaffected.
create function naturecare_private.guard_active_personal_membership() returns trigger
language plpgsql security definer set search_path='' as $$
declare m public.marketer_memberships;
begin
 select * into m from public.marketer_memberships where auth_user_id=new.buyer_id for share;
 if not found or m.status<>'approved' then raise exception 'يتطلب إنشاء الطلب عضوية فعالة'; end if;
 return new;
end $$;
revoke all on function naturecare_private.guard_active_personal_membership() from public,anon,authenticated;
create trigger nc_active_personal_membership before insert on naturecare_private.personal_orders
 for each row when(new.buyer_role='marketer') execute function naturecare_private.guard_active_personal_membership();

notify pgrst,'reload schema';
