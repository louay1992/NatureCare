-- Supervisor app, the console's side (owner's brief section 4; docs/supervisor-app-plan.ar.md 4.1, 4.2, 4.4 and
-- decision 25).
--  1. «طلبات المشرفات والتعيينات» is its own console section (leadership) with its own read and write grants: supervisor
--     applications, the supervisors' escalations and the leadership assignments with their codes. «فرق قيد المراجعة»
--     (additional team requests) belongs to the teams section. The RPCs of 20261214000100 already check is_admin(), which
--     honours a section grant through console_rpc_access, so they are registered here and left unchanged.
--  2. The teams directory counts active marketers (approved memberships only; pending, suspended and rejected never count)
--     against the capacity in commerce_settings, warns at its threshold, and filters full and nearly full teams.
--  3. «N فرق»: each leader row of the users directory carries the number of active teams she leads in that role.
--  4. Escalations (decision 25): a supervisor adds a note to an item of her inbox that is not her decision (a pending
--     price change, which the marketer decides, or a late order, which the captain and the administration handle). It
--     reaches the administration in «يحتاج تصرفك» and changes nobody's decision; the administration answers with a note
--     that she reads on the same item. One open escalation per item.
--  5. One summary for the console's «يحتاج تصرفك» and the section's tabs.

-- 1. The section and its RPCs.
create or replace function naturecare_private.console_sections() returns text[]
language sql immutable set search_path='' as $$
 select array['home','orders','catalogue','teams','leadership','coverage','stock','invoices','transfers','shipping','peer-stock',
 'finance','financial-statements','custody-reconciliation','captain-requests','incentives','peer-cash','pickups','followups','decisions',
 'rounds','versions','rewards','profitability','goals','my-goals','points','investments','ad-funding','diagnostics','activity','settings','staff','training']
$$;

insert into naturecare_private.console_rpc_access(rpc, section, write_required) values
  ('admin_supervisor_applications', 'leadership', false), ('admin_leader_assignments', 'leadership', false),
  ('admin_supervisor_escalations', 'leadership', false), ('admin_leadership_summary', 'leadership', false),
  ('admin_leadership_code_check', 'leadership', false),
  ('admin_supervisor_application_decide', 'leadership', true), ('admin_leader_assignment_save', 'leadership', true),
  ('admin_leader_assignment_stop', 'leadership', true), ('admin_supervisor_escalation_close', 'leadership', true),
  ('admin_team_requests', 'teams', false), ('admin_leadership_summary', 'teams', false), ('admin_leadership_code_check', 'teams', false),
  ('admin_team_request_decide', 'teams', true)
on conflict (rpc, section) do nothing;

-- 2. The teams directory with the capacity. Same signature and rows as 20261129230000, plus capacity, warn, full and
-- near on every row, the statuses «full» and «near», and the counts of full teams and of team requests waiting.
create or replace function public.admin_team_directory(p_filters jsonb default '{}'::jsonb, p_limit integer default 50, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare f jsonb := coalesce(p_filters, '{}'::jsonb);
  pat text := naturecare_private.like_pattern(f ->> 'search');
  num bigint := case when btrim(coalesce(f ->> 'search', '')) ~ '^[0-9]{1,18}$' then btrim(f ->> 'search')::bigint end;
  sup text := f ->> 'supervisor'; mgr text := f ->> 'manager'; dep text := f ->> 'deputy';
  st text := coalesce(nullif(f ->> 'status', ''), 'all');
  lim integer := least(greatest(coalesce(p_limit, 50), 1), 100); off integer := greatest(coalesce(p_offset, 0), 0);
  cap integer; warn integer; total bigint; rows jsonb; v text;
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  if st not in ('all', 'active', 'inactive', 'full', 'near') then raise exception 'حالة غير معروفة'; end if;
  foreach v in array array[sup, mgr, dep] loop
    if nullif(v, '') is not null and v <> 'none' and v !~ '^[0-9a-f-]{36}$' then raise exception 'فلتر غير صالح'; end if;
  end loop;
  select s.team_capacity, s.team_capacity_warn into cap, warn from public.commerce_settings s where s.id;
  cap := coalesce(cap, 100); warn := coalesce(warn, 95);
  with counted as (
    select t.id, t.team_no, t.name, t.join_code, t.active, t.default_margin, t.supervisor_auth_id, t.manager_id, t.deputy_id,
      (select count(*) from public.marketer_memberships m where m.team_id = t.id and m.status = 'approved') approved
    from public.sales_teams t
    where (pat is null or lower(t.name) like pat or lower(t.join_code) like pat or t.team_no = num)
      and naturecare_private.leader_matches(t.supervisor_auth_id, sup) and naturecare_private.leader_matches(t.manager_id, mgr)
      and naturecare_private.leader_matches(t.deputy_id, dep)
  ), picked as (
    select c.* from counted c
    where case st when 'all' then true when 'active' then c.active when 'inactive' then not c.active
      when 'full' then c.active and c.approved >= cap else c.active and c.approved >= warn and c.approved < cap end
  )
  select (select count(*) from picked), coalesce((select jsonb_agg(r order by r.team_no) from (
    select p.id, p.team_no, p.name, p.join_code code, p.active, p.default_margin margin,
      p.supervisor_auth_id supervisor_id, case when p.supervisor_auth_id is null then null else naturecare_private.person_name(p.supervisor_auth_id) end supervisor,
      p.manager_id, case when p.manager_id is null then null else naturecare_private.person_name(p.manager_id) end manager,
      p.deputy_id, case when p.deputy_id is null then null else naturecare_private.person_name(p.deputy_id) end deputy,
      p.approved marketers,
      (select count(*) from public.marketer_memberships m where m.team_id = p.id and m.status = 'pending') pending,
      cap capacity, warn, p.approved >= cap full, p.approved >= warn and p.approved < cap near
    from picked p order by p.team_no limit lim offset off) r), '[]'::jsonb)
  into total, rows;
  return jsonb_build_object('total', total, 'offset', off, 'limit', lim, 'rows', rows,
    'summary', jsonb_build_object('teams', (select count(*) from public.sales_teams), 'active', (select count(*) from public.sales_teams where active),
      'approved', (select count(*) from public.marketer_memberships where status = 'approved'),
      'pending', (select count(*) from public.marketer_memberships where status = 'pending'),
      'capacity', cap, 'warn', warn,
      'full', (select count(*) from public.sales_teams t where t.active
        and (select count(*) from public.marketer_memberships m where m.team_id = t.id and m.status = 'approved') >= cap),
      'near', (select count(*) from public.sales_teams t where t.active
        and (select count(*) from public.marketer_memberships m where m.team_id = t.id and m.status = 'approved') between warn and cap - 1),
      'team_requests', (select count(*) from naturecare_private.team_requests q where q.status = 'pending')));
end $$;

-- 3. «N فرق» on the leader rows of the users directory.
alter function public.admin_user_directory(text, text, integer, integer) rename to admin_user_directory_before_team_count;
alter function public.admin_user_directory_before_team_count(text, text, integer, integer) set schema naturecare_private;
revoke all on function naturecare_private.admin_user_directory_before_team_count(text, text, integer, integer) from public, anon, authenticated;
create function public.admin_user_directory(p_role text, p_search text default null, p_limit integer default 50, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare base jsonb := naturecare_private.admin_user_directory_before_team_count(p_role, p_search, p_limit, p_offset);
begin
  if p_role not in ('supervisor', 'manager', 'deputy') then return base; end if;
  return jsonb_set(base, '{rows}', coalesce((select jsonb_agg(x.r || jsonb_build_object('team_count',
      (select count(*) from naturecare_private.leader_teams((x.r ->> 'id')::uuid, p_role) t where t.active)) order by x.o)
    from jsonb_array_elements(base -> 'rows') with ordinality x(r, o)), '[]'::jsonb));
end $$;
revoke all on function public.admin_user_directory(text, text, integer, integer) from public, anon;
grant execute on function public.admin_user_directory(text, text, integer, integer) to authenticated;

-- 4. Escalations.
create table naturecare_private.supervisor_escalations (
  id uuid primary key,
  supervisor_auth_id uuid not null references auth.users(id),
  team_id uuid not null references public.sales_teams(id),
  kind text not null check (kind in ('pricing', 'late_order')),
  ref_id uuid not null,
  order_id uuid references public.orders(id) on delete cascade,
  note text not null check (length(btrim(note)) between 3 and 300),
  created_at timestamptz not null default clock_timestamp(),
  closed_at timestamptz,
  closed_by uuid references auth.users(id),
  close_note text check (close_note is null or length(btrim(close_note)) between 3 and 300),
  check ((closed_at is null) = (close_note is null))
);
create unique index supervisor_escalations_one_open on naturecare_private.supervisor_escalations(kind, ref_id) where closed_at is null;
create index supervisor_escalations_item on naturecare_private.supervisor_escalations(kind, ref_id, created_at desc);
create index supervisor_escalations_waiting on naturecare_private.supervisor_escalations(created_at) where closed_at is null;
alter table naturecare_private.supervisor_escalations enable row level security;
revoke all on naturecare_private.supervisor_escalations from public, anon, authenticated;

create or replace function naturecare_private.escalation_json(e naturecare_private.supervisor_escalations) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', e.id, 'kind', e.kind, 'ref_id', e.ref_id, 'order_id', e.order_id, 'team_id', e.team_id,
    'note', e.note, 'created_at', e.created_at, 'closed_at', e.closed_at, 'close_note', e.close_note)
$$;

-- The item as the supervisor's inbox lists it (20261214000400), or null when it no longer waits there.
create or replace function naturecare_private.escalation_item(p_team uuid, p_kind text, p_ref uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case p_kind
    when 'pricing' then (select jsonb_build_object('order_id', q.order_id, 'order_no', o.order_no, 'name', m.name)
      from naturecare_private.order_edit_requests q join public.marketer_memberships m on m.id = q.membership_id and m.team_id = p_team
        join public.orders o on o.id = q.order_id where q.id = p_ref and q.status = 'pending')
    when 'late_order' then (select jsonb_build_object('order_id', o.id, 'order_no', o.order_no, 'name', m.name)
      from public.orders o join public.marketer_memberships m on m.id = o.membership_id
      where o.id = p_ref and o.origin_team_id = p_team and o.seller_role = 'marketer'
        and o.status in ('new', 'assigned', 'no_answer', 'closed', 'other') and o.created_at < clock_timestamp() - interval '48 hours')
  end
$$;

create or replace function public.supervisor_escalate(p_request uuid, p_team uuid, p_kind text, p_ref uuid, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.my_team(p_team); me uuid := t.supervisor_auth_id;
  e naturecare_private.supervisor_escalations; item jsonb; v_note text := regexp_replace(btrim(coalesce(p_note, '')), '\s+', ' ', 'g');
begin
  if p_request is null or p_ref is null then raise exception 'طلب غير صالح'; end if;
  select * into e from naturecare_private.supervisor_escalations where id = p_request;
  if e.id is not null then
    -- The same escalation sent again (a lost reply) returns what is known.
    if e.supervisor_auth_id = me and e.kind = p_kind and e.ref_id = p_ref then return naturecare_private.escalation_json(e); end if;
    raise exception 'طلب غير صالح';
  end if;
  if p_kind in ('join_request', 'deputy_waiting') then raise exception 'هذا البند قرارُكِ أنتِ، فلا يُصعَّد'; end if;
  if p_kind = 'team_request' then raise exception 'الفريق الإضافي بانتظار الإدارة نفسها؛ تابعيه فقط'; end if;
  if p_kind is null or p_kind not in ('pricing', 'late_order') then raise exception 'نوع البند غير معروف'; end if;
  if length(v_note) not between 3 and 300 then raise exception 'اكتبي ملاحظة التصعيد (3 إلى 300 حرف)'; end if;
  item := naturecare_private.escalation_item(t.id, p_kind, p_ref);
  if item is null then raise exception 'البند لم يعد ينتظر؛ حدّثي القائمة'; end if;
  begin
    insert into naturecare_private.supervisor_escalations(id, supervisor_auth_id, team_id, kind, ref_id, order_id, note)
    values (p_request, me, t.id, p_kind, p_ref, (item ->> 'order_id')::uuid, v_note) returning * into e;
  exception when unique_violation then
    raise exception 'سبق تصعيد هذا البند وهو بانتظار ردّ الإدارة';
  end;
  perform public.notify('admin', null, 'supervisor_escalation', 'info',
    'تصعيد من المشرفة ' || naturecare_private.person_name(me),
    'فريق «' || t.name || '» · ' || case p_kind when 'pricing' then 'تعديل سعر معلّق' else 'طلب متأخر' end
      || ' #' || (item ->> 'order_no') || ': ' || v_note, (item ->> 'order_id')::uuid);
  return naturecare_private.escalation_json(e);
end $$;

-- Her inbox items that can be escalated carry the latest escalation of the item, open or answered.
alter function public.supervisor_home(uuid, integer) rename to supervisor_home_before_escalation;
alter function public.supervisor_home_before_escalation(uuid, integer) set schema naturecare_private;
revoke all on function naturecare_private.supervisor_home_before_escalation(uuid, integer) from public, anon, authenticated;
create function public.supervisor_home(p_team uuid, p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare base jsonb := naturecare_private.supervisor_home_before_escalation(p_team, p_days);
begin
  return jsonb_set(base, '{inbox}', coalesce((select jsonb_agg(case when x.item ->> 'kind' in ('pricing', 'late_order')
      then x.item || jsonb_build_object('escalation', (select naturecare_private.escalation_json(e) from naturecare_private.supervisor_escalations e
        where e.kind = x.item ->> 'kind' and e.team_id = p_team
          and e.ref_id = (case x.item ->> 'kind' when 'pricing' then x.item ->> 'id' else x.item ->> 'order_id' end)::uuid
        order by e.created_at desc limit 1))
      else x.item end order by x.o) from jsonb_array_elements(base -> 'inbox') with ordinality x(item, o)), '[]'::jsonb));
end $$;
revoke all on function public.supervisor_home(uuid, integer) from public, anon;
grant execute on function public.supervisor_home(uuid, integer) to authenticated;

create or replace function public.admin_supervisor_escalations(p_status text default 'open')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare st text := coalesce(nullif(p_status, ''), 'open');
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if st not in ('open', 'closed', 'all') then raise exception 'حالة غير معروفة'; end if;
  return coalesce((select jsonb_agg(x.item order by x.waiting desc, x.opened, x.closed desc) from (
    select naturecare_private.escalation_json(e) || jsonb_build_object(
        'supervisor', naturecare_private.person_name(e.supervisor_auth_id), 'supervisor_phone', naturecare_private.login_phone(e.supervisor_auth_id),
        'team', t.name, 'team_code', t.join_code, 'order_no', o.order_no, 'order_status', o.status,
        'marketer', (select m.name from public.marketer_memberships m where m.id = o.membership_id),
        'request_status', case when e.kind = 'pricing' then (select q.status from naturecare_private.order_edit_requests q where q.id = e.ref_id) end,
        'still_waiting', naturecare_private.escalation_item(e.team_id, e.kind, e.ref_id) is not null,
        'age_hours', round(extract(epoch from clock_timestamp() - e.created_at) / 3600)) item,
      e.closed_at is null waiting, case when e.closed_at is null then e.created_at end opened, e.closed_at closed
    from naturecare_private.supervisor_escalations e join public.sales_teams t on t.id = e.team_id
      left join public.orders o on o.id = e.order_id
    where st = 'all' or (e.closed_at is null) = (st = 'open')
    order by e.closed_at is null desc, e.closed_at desc nulls first, e.created_at limit 200) x), '[]'::jsonb);
end $$;

create or replace function public.admin_supervisor_escalation_close(p_id uuid, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare e naturecare_private.supervisor_escalations; v_note text := regexp_replace(btrim(coalesce(p_note, '')), '\s+', ' ', 'g');
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if length(v_note) not between 3 and 300 then raise exception 'اكتبي ردّ الإدارة (3 إلى 300 حرف)'; end if;
  select * into e from naturecare_private.supervisor_escalations where id = p_id for update;
  if e.id is null then raise exception 'التصعيد غير موجود'; end if;
  if e.closed_at is not null then
    -- The same reply sent again (a lost reply) returns what is known; another reply is refused.
    if e.close_note = v_note then return naturecare_private.escalation_json(e); end if;
    raise exception 'سبق الرد على هذا التصعيد';
  end if;
  update naturecare_private.supervisor_escalations set closed_at = clock_timestamp(), closed_by = public.current_business_auth_id(),
    close_note = v_note where id = e.id returning * into e;
  perform naturecare_private.leader_notify(e.supervisor_auth_id, 'escalation_reply', 'ردّت الإدارة على تصعيدكِ', v_note,
    e.team_id, e.id, e.order_id, 'escalation_reply:' || e.id);
  return naturecare_private.escalation_json(e);
end $$;

-- 5. Codes typed in the console, checked before saving, with a free code to suggest: a team code (six digits) at the
-- approval of an application or of an additional team, or an assignment code (eight characters starting with a letter).
create or replace function public.admin_leadership_code_check(p_kind text, p_code text, p_ref uuid default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v text := naturecare_private.code_norm(p_code); problem text;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if p_kind = 'team' then
    problem := naturecare_private.team_code_problem(v, null, p_ref);
    return jsonb_build_object('code', v, 'ok', problem is null, 'problem', problem,
      'suggestion', case when problem is not null then naturecare_private.free_team_code() end);
  elsif p_kind = 'assignment' then
    problem := case when v !~ '^[A-Z][A-Z0-9]{7}$' then 'كود التعيين 8 خانات تبدأ بحرف لاتيني'
      when naturecare_private.code_taken(v, null, p_ref) then 'كود التعيين مستخدم؛ اختاري كوداً آخر' end;
    return jsonb_build_object('code', v, 'ok', problem is null, 'problem', problem,
      'suggestion', case when problem is not null then naturecare_private.free_assignment_code() end);
  end if;
  raise exception 'نوع الكود غير معروف';
end $$;

-- 6. What waits for the administration in this section, for «يحتاج تصرفك» and the section's tabs.
create or replace function public.admin_leadership_summary()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare cap integer; warn integer; lo numeric; hi numeric;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  select s.team_capacity, s.team_capacity_warn, s.supervisor_min, s.supervisor_max into cap, warn, lo, hi from public.commerce_settings s where s.id;
  cap := coalesce(cap, 100); warn := coalesce(warn, 95);
  return jsonb_build_object('margin_min', lo, 'margin_max', hi,
    'applications', (select count(*) from naturecare_private.supervisor_applications s where s.status = 'pending'),
    'applications_changed', (select count(*) from naturecare_private.supervisor_applications s
      join naturecare_private.leader_assignments a on a.id = s.assignment_id
      where s.status = 'pending' and not naturecare_private.same_parties(s.pinned, naturecare_private.assignment_parties(a))),
    'team_requests', (select count(*) from naturecare_private.team_requests q where q.status = 'pending'),
    'escalations', (select count(*) from naturecare_private.supervisor_escalations e where e.closed_at is null),
    'oldest_escalation', (select min(e.created_at) from naturecare_private.supervisor_escalations e where e.closed_at is null),
    'assignments', (select count(*) from naturecare_private.leader_assignments a where a.active),
    'capacity', cap, 'warn', warn,
    'full_teams', (select count(*) from public.sales_teams t where t.active
      and (select count(*) from public.marketer_memberships m where m.team_id = t.id and m.status = 'approved') >= cap),
    'near_teams', (select count(*) from public.sales_teams t where t.active
      and (select count(*) from public.marketer_memberships m where m.team_id = t.id and m.status = 'approved') between warn and cap - 1));
end $$;

revoke all on function naturecare_private.escalation_json(naturecare_private.supervisor_escalations),
  naturecare_private.escalation_item(uuid, text, uuid) from public, anon, authenticated;
revoke all on function public.supervisor_escalate(uuid, uuid, text, uuid, text), public.admin_supervisor_escalations(text),
  public.admin_supervisor_escalation_close(uuid, text), public.admin_leadership_code_check(text, text, uuid),
  public.admin_leadership_summary() from public, anon;
grant execute on function public.supervisor_escalate(uuid, uuid, text, uuid, text), public.admin_supervisor_escalations(text),
  public.admin_supervisor_escalation_close(uuid, text), public.admin_leadership_code_check(text, text, uuid),
  public.admin_leadership_summary() to authenticated;
