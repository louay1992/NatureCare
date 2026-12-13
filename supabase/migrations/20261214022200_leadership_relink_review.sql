-- «طلبات المشرفات والتعيينات»: a relink is decided on the parties the administration reviewed (review NC355-73).
--
-- The decision used to pin the replacement assignment at submit time and compare it with itself, so a change of its
-- manager, deputy or code holder between the review and the click went through unseen. The console now sends the
-- replacement parties it showed (relink_parties: manager, deputy, holder); they are compared with the replacement under
-- the same locks the decision takes, before anything is repinned. A change refuses the decision: the application stays
-- pending with nothing relinked, and the console reloads the line for a fresh comparison and confirmation. The same
-- decision sent again after it was taken (a lost reply) is answered as before. The dual role already follows the line
-- the application is relinked to (review NC355-74 is the console's); the queue now reads it as true or false.

alter function public.admin_supervisor_application_decide(uuid, uuid, boolean, jsonb)
  rename to admin_supervisor_application_decide_before_review;
alter function public.admin_supervisor_application_decide_before_review(uuid, uuid, boolean, jsonb) set schema naturecare_private;
revoke all on function naturecare_private.admin_supervisor_application_decide_before_review(uuid, uuid, boolean, jsonb)
  from public, anon, authenticated;

create function public.admin_supervisor_application_decide(p_id uuid, p_key uuid, p_approve boolean, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare app naturecare_private.supervisor_applications; a naturecare_private.leader_assignments;
  relink uuid := nullif(coalesce(p_data, '{}'::jsonb) ->> 'relink_assignment_id', '')::uuid; reviewed jsonb := p_data -> 'relink_parties';
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if p_approve is true and relink is not null and p_key is not null then
    -- The locks in the order the decision takes them: the application, the leadership lock, then the assignment.
    select * into app from naturecare_private.supervisor_applications where id = p_id for update;
    if app.id is not null and app.status = 'pending' then
      if jsonb_typeof(reviewed) is distinct from 'object' then
        raise exception 'أكّدي الربط على أطراف التعيين البديل كما عُرضت'; end if;
      perform pg_advisory_xact_lock(61374, 1);
      select * into a from naturecare_private.leader_assignments where id = relink for share;
      if a.id is not null and a.active and not naturecare_private.same_parties(reviewed, naturecare_private.assignment_parties(a)) then
        raise exception 'تغيّرت أطراف التعيين البديل منذ عرضها؛ راجعيها من جديد ثم أكّدي الربط';
      end if;
    end if;
  end if;
  return naturecare_private.admin_supervisor_application_decide_before_review(p_id, p_key, p_approve, p_data);
end $$;

revoke all on function public.admin_supervisor_application_decide(uuid, uuid, boolean, jsonb) from public, anon;
grant execute on function public.admin_supervisor_application_decide(uuid, uuid, boolean, jsonb) to authenticated;

-- The queue answers «دور مزدوج» with true or false: on a line without a deputy it used to read null.
create or replace function public.admin_supervisor_applications(p_status text default 'pending')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'user_id', s.user_id, 'name', s.name, 'phone', s.phone,
    'province', (select p.name from public.delivery_provinces p where p.id = s.province_id), 'status', s.status, 'reason', s.reason,
    'created_at', s.created_at, 'decided_at', s.decided_at, 'team_name', s.team_name, 'team_code', s.team_code, 'team_id', s.team_id,
    'pinned', s.pinned, 'current', naturecare_private.assignment_parties(a),
    'assignment_changed', not naturecare_private.same_parties(s.pinned, naturecare_private.assignment_parties(a)),
    'dual_role', s.user_id is not distinct from a.manager_auth_id or s.user_id is not distinct from a.deputy_auth_id,
    'history', s.history) order by s.created_at)
    from naturecare_private.supervisor_applications s join naturecare_private.leader_assignments a on a.id = s.assignment_id
    where p_status is null or s.status = p_status), '[]'::jsonb);
end $$;
