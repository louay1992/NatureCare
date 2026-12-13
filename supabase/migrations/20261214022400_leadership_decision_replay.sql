-- A supervisor application's decision sent again after a lost reply answers with what was saved (review NC355-80).
--
-- The console keeps one request key per opened application. When the reply to an approval is lost and the draft is then
-- edited (another replacement line, another team name) and sent again under the same key, the server rightly keeps the
-- first decision, but it answered with the status and the team only, and the console reported the edited draft. Every
-- answer, first or repeated, now carries the decision as saved: the team's name, code and margin, the line it was
-- created on with its parties, or the reason of a rejection. The console reports that, and says so when it differs from
-- the draft it sent.

create or replace function naturecare_private.application_decision_json(app naturecare_private.supervisor_applications)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) from jsonb_each(jsonb_build_object(
    'status', app.status,
    'team_id', app.team_id,
    'team_name', case when app.status = 'approved' then app.team_name end,
    'team_code', case when app.status = 'approved' then app.team_code end,
    'margin', (select t.default_margin from public.sales_teams t where t.id = app.team_id),
    'assignment_id', case when app.status = 'approved' then app.assignment_id end,
    'line', case when app.status = 'approved' then app.pinned end,
    'reason', case when app.status = 'rejected' then app.reason end)) e(k, v)
  where v <> 'null'::jsonb
$$;
revoke all on function naturecare_private.application_decision_json(naturecare_private.supervisor_applications)
  from public, anon, authenticated;

alter function public.admin_supervisor_application_decide(uuid, uuid, boolean, jsonb) rename to admin_supervisor_application_decide_before_replay;
alter function public.admin_supervisor_application_decide_before_replay(uuid, uuid, boolean, jsonb) set schema naturecare_private;
revoke all on function naturecare_private.admin_supervisor_application_decide_before_replay(uuid, uuid, boolean, jsonb)
  from public, anon, authenticated;

create function public.admin_supervisor_application_decide(p_id uuid, p_key uuid, p_approve boolean, p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare app naturecare_private.supervisor_applications; r jsonb;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  select * into app from naturecare_private.supervisor_applications where id = p_id;
  -- The same decision sent again answers with what was saved, whatever the draft holds now.
  if app.id is not null and app.status <> 'pending' and p_key is not null and app.decision_key = p_key then
    return naturecare_private.application_decision_json(app);
  end if;
  r := naturecare_private.admin_supervisor_application_decide_before_replay(p_id, p_key, p_approve, p_data);
  select * into app from naturecare_private.supervisor_applications where id = p_id;
  return coalesce(r, '{}'::jsonb) || naturecare_private.application_decision_json(app);
end $$;
revoke all on function public.admin_supervisor_application_decide(uuid, uuid, boolean, jsonb) from public, anon;
grant execute on function public.admin_supervisor_application_decide(uuid, uuid, boolean, jsonb) to authenticated;
