-- «نائبة المشرفة», the rest of the flow (brief §6, tests/supervisor-deputy-flow.test.cjs):
-- * removal keeps the supervisor's reason on every term it closes (close_note), and each party gets its own notice: the
--   deputy hears that her orders until now keep their share; the supervisor hears what she ended and why;
-- * the promotion preview and the new rate-change preview estimate on the gross supervision (supervisor + deputy shares),
--   not on the supervisor's net, which is already after the deputy's share; the rate preview says the new rate applies to
--   orders created after it takes effect and the orders before keep the current rate;
-- * when a promotion or a rate change takes effect, both parties are told once (deputy_effect_tick, every 5 minutes).

alter table naturecare_private.team_deputy_terms
  add column if not exists close_note text check (close_note is null or char_length(close_note) between 1 and 300),
  add column if not exists effect_notified_at timestamptz;
-- Terms already in force before this runs are not announced again.
update naturecare_private.team_deputy_terms set effect_notified_at = effective_at
where effect_notified_at is null and effective_at <= clock_timestamp();

create or replace function naturecare_private.deputy_term_json(t naturecare_private.team_deputy_terms) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', t.id, 'team_id', t.team_id, 'team', (select s.name from public.sales_teams s where s.id = t.team_id),
    'member_id', t.member_id, 'name', (select m.name from public.marketer_memberships m where m.id = t.member_id),
    'kind', t.kind, 'rate', t.rate, 'effective_at', t.effective_at, 'ended_at', t.ended_at, 'cancelled_at', t.cancelled_at,
    'close_reason', t.close_reason, 'close_note', t.close_note, 'created_at', t.created_at,
    'state', case when t.cancelled_at is not null then 'cancelled' when t.ended_at is not null then 'ended'
      when t.effective_at > clock_timestamp() then 'pending' else 'active' end)
$$;

-- One notice to the deputy and another to the supervisor, under one event key.
create or replace function naturecare_private.deputy_notify_each(t naturecare_private.team_deputy_terms, p_event text, p_title text,
  p_deputy_body text, p_supervisor_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare sup uuid := (select s.supervisor_auth_id from public.sales_teams s where s.id = t.team_id);
begin
  insert into naturecare_private.marketer_notices(member_id, kind, title, body)
  values (t.member_id, 'system', left(p_title, 160), left(p_deputy_body, 600));
  perform naturecare_private.leader_notify(sup, 'team_deputy', left(p_title, 160), left(p_supervisor_body, 600), t.team_id, t.id, null,
    'team-deputy:' || t.id || ':' || p_event);
end $$;

create or replace function naturecare_private.end_team_deputy(p_team uuid, p_member uuid, p_reason text, p_actor uuid, p_note text)
returns int language plpgsql security definer set search_path = '' as $$
declare n int; last naturecare_private.team_deputy_terms; note text := nullif(left(btrim(coalesce(p_note, '')), 300), '');
  until_text text := to_char(clock_timestamp() at time zone 'Asia/Damascus', 'YYYY-MM-DD HH24:MI'); who text; team_name text;
begin
  update naturecare_private.team_deputy_terms set cancelled_at = clock_timestamp(), closed_by = p_actor, close_reason = p_reason,
    close_note = note
  where team_id = p_team and (p_member is null or member_id = p_member) and cancelled_at is null and ended_at is null
    and effective_at > clock_timestamp();
  update naturecare_private.team_deputy_terms set ended_at = clock_timestamp(), closed_by = p_actor, close_reason = p_reason,
    close_note = note
  where team_id = p_team and (p_member is null or member_id = p_member) and cancelled_at is null and ended_at is null;
  get diagnostics n = row_count;
  select * into last from naturecare_private.team_deputy_terms where team_id = p_team and (p_member is null or member_id = p_member)
    and close_reason = p_reason order by coalesce(ended_at, cancelled_at) desc limit 1;
  if last.id is not null then
    select m.name into who from public.marketer_memberships m where m.id = last.member_id;
    select s.name into team_name from public.sales_teams s where s.id = p_team;
    perform naturecare_private.deputy_notify_each(last, 'ended:' || clock_timestamp()::text, 'انتهاء منصب نائبة المشرفة',
      'تبقى لكِ أرباح الطلبات التي أُنشئت حتى ' || until_text || '، وتُضاف عند تسليمها.',
      'انتهى منصب ' || who || ' نائبةً لفريق ' || team_name
      || case p_reason when 'removed' then ' بقراركِ' when 'transferred' then ' بنقلها من الفريق' when 'suspended' then ' بإيقافها' else '' end
      || '. الطلبات التي أُنشئت حتى ' || until_text || ' تحتفظ بحصة النائبة.' || coalesce(' السبب: ' || note, ''));
  end if;
  return n;
end $$;

create or replace function naturecare_private.end_team_deputy(p_team uuid, p_member uuid, p_reason text, p_actor uuid)
returns int language sql security definer set search_path = '' as $$
  select naturecare_private.end_team_deputy(p_team, p_member, p_reason, p_actor, null)
$$;

create or replace function public.supervisor_deputy_remove(p_team uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.sales_teams;
begin
  t := naturecare_private.my_team(p_team);
  if char_length(btrim(coalesce(p_reason, ''))) > 300 then raise exception 'السبب أطول من 300 حرف'; end if;
  perform pg_advisory_xact_lock(61375, hashtext(t.id::text));
  if not exists (select 1 from naturecare_private.team_deputy_terms where team_id = t.id and cancelled_at is null and ended_at is null) then
    raise exception 'لا نائبة في الفريق';
  end if;
  perform naturecare_private.end_team_deputy(t.id, null, 'removed', naturecare_private.sales_actor(), p_reason);
  return public.supervisor_deputy_state(t.id);
end $$;

-- The gross supervision of a team's delivered orders in the last 30 days: what any rate is a share of.
create or replace function naturecare_private.team_supervision_30_days(t public.sales_teams) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(e.amount), 0) from naturecare_private.ledger_entries e join public.orders o on o.id = e.order_id
  where o.origin_team_id = t.id and o.seller_role = 'marketer' and e.kind = 'order_profit'
    and ((e.role = 'supervisor' and e.user_id = t.supervisor_auth_id) or e.role = 'team_deputy')
    and e.created_at > clock_timestamp() - interval '30 days'
$$;

create or replace function public.supervisor_deputy_preview(p_member uuid, p_rate numeric)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.marketer_memberships; t public.sales_teams; recent numeric; at timestamptz := clock_timestamp() + interval '24 hours';
begin
  select * into m from public.marketer_memberships where id = p_member;
  t := naturecare_private.my_team(m.team_id);
  perform naturecare_private.deputy_rate_ok(p_rate);
  if m.status <> 'approved' or m.auth_user_id is null then raise exception 'رفّعي مسوّقة مفعّلة من فريقكِ'; end if;
  recent := naturecare_private.team_supervision_30_days(t);
  return jsonb_build_object('member_id', m.id, 'name', m.name, 'team_id', t.id, 'team', t.name, 'rate', p_rate, 'effective_at', at,
    'per_1000', round(1000 * p_rate / 100, 2), 'last_30_days', recent, 'last_30_days_share', round(recent * p_rate / 100, 2),
    'message', 'من كل طلب لفريق ' || t.name || ' يُنشأ بعد ' || to_char(at at time zone 'Asia/Damascus', 'YYYY-MM-DD HH24:MI')
      || ': ' || p_rate || '% من حصتكِ تذهب إلى ' || m.name);
end $$;

create or replace function public.supervisor_deputy_rate_preview(p_team uuid, p_rate numeric)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.my_team(p_team); cur naturecare_private.team_deputy_terms; recent numeric;
  at timestamptz := clock_timestamp() + interval '24 hours';
begin
  perform naturecare_private.deputy_rate_ok(p_rate);
  cur := naturecare_private.team_deputy_at(t.id, clock_timestamp());
  if cur.id is null then raise exception 'لا نائبة سارية في الفريق'; end if;
  if cur.rate = p_rate then raise exception 'هذه هي النسبة السارية'; end if;
  recent := naturecare_private.team_supervision_30_days(t);
  return jsonb_build_object('team_id', t.id, 'team', t.name, 'member_id', cur.member_id,
    'name', (select m.name from public.marketer_memberships m where m.id = cur.member_id),
    'rate', p_rate, 'current_rate', cur.rate, 'effective_at', at, 'per_1000', round(1000 * p_rate / 100, 2),
    'last_30_days', recent, 'last_30_days_share', round(recent * p_rate / 100, 2), 'last_30_days_current_share', round(recent * cur.rate / 100, 2),
    'message', 'النسبة الجديدة ' || p_rate || '% تسري من ' || to_char(at at time zone 'Asia/Damascus', 'YYYY-MM-DD HH24:MI')
      || ' على الطلبات التي تُنشأ بعده. الطلبات قبله تبقى على ' || cur.rate || '%.');
end $$;

-- A promotion or a rate change has taken effect: both parties are told once.
create or replace function naturecare_private.deputy_effect_tick() returns integer
language plpgsql security definer set search_path = '' as $$
declare t naturecare_private.team_deputy_terms; n integer := 0; who text; team_name text; since text;
begin
  for t in select * from naturecare_private.team_deputy_terms where effect_notified_at is null and cancelled_at is null
      and ended_at is null and effective_at <= clock_timestamp() order by effective_at for update skip locked loop
    select m.name into who from public.marketer_memberships m where m.id = t.member_id;
    select s.name into team_name from public.sales_teams s where s.id = t.team_id;
    since := to_char(t.effective_at at time zone 'Asia/Damascus', 'YYYY-MM-DD HH24:MI');
    perform naturecare_private.deputy_notify_each(t, 'effective',
      case when t.kind = 'promote' then 'سرى منصب نائبة المشرفة' else 'سرت النسبة الجديدة للنائبة' end,
      case when t.kind = 'promote' then 'أصبحتِ نائبة مشرفة ' || team_name || ': ' || t.rate || '% من حصة الإشراف على الطلبات التي أُنشئت من ' || since || '.'
        else 'نسبتكِ الآن ' || t.rate || '% من حصة الإشراف على طلبات ' || team_name || ' التي أُنشئت من ' || since || '.' end,
      case when t.kind = 'promote' then who || ' نائبتكِ الآن في ' || team_name || ': ' || t.rate || '% من حصتكِ على الطلبات التي أُنشئت من ' || since || '.'
        else 'سرت نسبة ' || who || ' الجديدة ' || t.rate || '% على طلبات ' || team_name || ' التي أُنشئت من ' || since || '.' end);
    update naturecare_private.team_deputy_terms set effect_notified_at = clock_timestamp() where id = t.id;
    n := n + 1;
  end loop;
  return n;
end $$;

do $$ begin
  if to_regprocedure('cron.schedule(text,text,text)') is not null then
    perform cron.schedule('naturecare-deputy-effect', '*/5 * * * *', 'select naturecare_private.deputy_effect_tick()');
  end if;
end $$;

revoke all on function naturecare_private.deputy_notify_each(naturecare_private.team_deputy_terms, text, text, text, text),
  naturecare_private.end_team_deputy(uuid, uuid, text, uuid, text), naturecare_private.end_team_deputy(uuid, uuid, text, uuid),
  naturecare_private.team_supervision_30_days(public.sales_teams), naturecare_private.deputy_effect_tick() from public, anon, authenticated;
revoke all on function public.supervisor_deputy_remove(uuid, text), public.supervisor_deputy_preview(uuid, numeric),
  public.supervisor_deputy_rate_preview(uuid, numeric) from public, anon;
grant execute on function public.supervisor_deputy_remove(uuid, text), public.supervisor_deputy_preview(uuid, numeric),
  public.supervisor_deputy_rate_preview(uuid, numeric) to authenticated;
notify pgrst, 'reload schema';
