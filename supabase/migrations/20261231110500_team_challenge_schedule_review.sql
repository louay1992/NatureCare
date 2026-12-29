-- Multiple challenges can be announced by one team. Exclusivity belongs to the marketer, including
-- after a transfer. Existing published challenges and the prize ledger keep their identifiers and terms.
drop index naturecare_private.team_challenges_live;
create index team_challenges_live on naturecare_private.team_challenges(team_id)
  where state in ('open', 'reached');
create index team_challenge_members_by_member on naturecare_private.team_challenge_members(member_id, challenge_id);

-- Team challenge schedule, in addition to the v2 midpoint rule. Registration can still close before the
-- start. Check the actual time after acquiring the draft lock, never rewrite a published challenge.
create or replace function public.team_challenge_save(p_id uuid, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.challenge_actor(); c naturecare_private.team_challenges;
  v_title text := btrim(coalesce(p_data->>'title', '')); v_metric text := p_data->>'metric'; v_team uuid; v_product uuid;
  v_target numeric; v_min integer; v_prize numeric; v_join timestamptz; v_start timestamptz; v_end timestamptz;
  v_now timestamptz; v_days integer;
begin
  if p_id is null then raise exception 'معرّف التحدّي مطلوب'; end if;
  if jsonb_typeof(p_data) is distinct from 'object' then raise exception 'بيانات غير صالحة'; end if;
  perform pg_advisory_xact_lock(61377, hashtext(p_id::text));
  select * into c from naturecare_private.team_challenges where id = p_id for update;
  if c.id is not null and c.sponsor_id <> a.user_id then raise exception 'التحدّي غير موجود'; end if;
  if c.id is not null and c.state <> 'draft' then raise exception 'شروط التحدّي لا تتغير بعد إعلانه'; end if;
  begin
    v_team := coalesce((nullif(p_data->>'team_id', ''))::uuid, (select t.id from public.sales_teams t
      where t.active and t.supervisor_auth_id = a.user_id order by t.name, t.id limit 1));
    v_product := (nullif(p_data->>'product_id', ''))::uuid; v_target := (p_data->>'target')::numeric;
    v_min := coalesce((nullif(p_data->>'min_qty', ''))::integer, 1); v_prize := (p_data->>'prize')::numeric;
    v_start := (p_data->>'starts_at')::timestamptz; v_end := (p_data->>'ends_at')::timestamptz;
    -- Joining stays open until half the duration has passed, unless she closes it earlier.
    v_join := coalesce((nullif(p_data->>'join_closes_at', ''))::timestamptz, v_start + (v_end - v_start) / 2);
  exception when others then raise exception 'تحققي من الأرقام والمواعيد'; end;
  if not exists(select 1 from public.sales_teams t where t.id = v_team and t.active and t.supervisor_auth_id = a.user_id) then
    raise exception 'التحدّي تفتحه مشرفة الفريق لفريقها'; end if;
  if length(v_title) not between 1 and 80 then raise exception 'اكتبي اسماً قصيراً للتحدّي (حتى 80 حرفاً)'; end if;
  if v_metric is null or v_metric not in ('orders', 'sales_value', 'product_orders', 'product_units') then raise exception 'المقياس غير معروف'; end if;
  if v_target is null or v_target <= 0 or v_target > 1000000000 or (v_metric <> 'sales_value' and v_target <> trunc(v_target)) then
    raise exception 'اكتبي هدف التحدّي برقم صحيح أكبر من صفر'; end if;
  if v_metric in ('product_orders', 'product_units') then
    if not exists(select 1 from public.products p where p.id = v_product and p.active) then raise exception 'اختاري منتج التحدّي'; end if;
    if v_min not between 1 and 100 then raise exception 'أقل كمية في الطلب بين 1 و100'; end if;
  else
    v_product := null; v_min := 1;
  end if;
  if v_prize is null or v_prize <= 0 or v_prize <> trunc(v_prize) or v_prize > 1000000000 then
    raise exception 'اكتبي الجائزة بالليرة رقماً صحيحاً أكبر من صفر'; end if;
  if v_join is null or v_start is null or v_end is null or not isfinite(v_join) or not isfinite(v_start) or not isfinite(v_end)
    or v_start >= v_end or v_join > v_start + (v_end - v_start) / 2 then
    raise exception 'المواعيد غير صحيحة: يُغلق الانضمام قبل انقضاء نصف المدة، والنهاية بعد البداية'; end if;
  v_now := clock_timestamp();
  if v_start <= v_now then raise exception 'مضى موعد بداية الاحتساب. اختاري بداية جديدة لتحديث المواعيد.'; end if;
  if v_join <= v_now then raise exception 'موعد إغلاق الانضمام مضى. اختاري موعداً قادماً'; end if;
  select challenge_max_days into strict v_days from naturecare_private.goal_settings where id;
  if v_end - v_start > make_interval(days => v_days) then
    raise exception 'أقصى مدة للتحدّي % يوماً', v_days; end if;
  if c.id is null and (select count(*) from naturecare_private.team_challenges where sponsor_id = a.user_id and state = 'draft') >= 5 then
    raise exception 'لديك خمس مسودات. احذفي واحدة أو أعلنيها أولاً'; end if;
  insert into naturecare_private.team_challenges(id, sponsor_id, team_id, title, metric, target, product_id, min_qty, prize,
      join_closes_at, starts_at, ends_at)
    values (p_id, a.user_id, v_team, v_title, v_metric, v_target, v_product, v_min, v_prize, v_join, v_start, v_end)
    on conflict (id) do update set team_id = excluded.team_id, title = excluded.title, metric = excluded.metric,
      target = excluded.target, product_id = excluded.product_id, min_qty = excluded.min_qty, prize = excluded.prize,
      join_closes_at = excluded.join_closes_at, starts_at = excluded.starts_at, ends_at = excluded.ends_at, updated_at = now()
    returning * into c;
  return naturecare_private.challenge_json(c, a.user_id);
end $$;

-- Internal snapshot. Eligibility follows the active, approved, linked marketer account. Exclude
-- the sponsor even if she also has a membership. A transfer keeps the same membership identifier.
-- The private fingerprint distinguishes two different lists even when counts and names are identical.
create function naturecare_private.challenge_eligibility(p_team_id uuid, p_supervisor uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with pool as (
    select m.id, m.auth_user_id, m.name, exists(
      select 1 from naturecare_private.team_challenge_members j
      join naturecare_private.team_challenges c on c.id = j.challenge_id and c.state in ('open', 'reached')
      where j.member_id = m.id
    ) as busy
    from public.sales_teams t
    join public.marketer_memberships m on m.team_id = t.id and m.status = 'approved'
    join public.marketers mk on mk.id = m.marketer_id and mk.active
    join naturecare_private.staff_accounts a on a.user_id = m.auth_user_id and a.role = 'marketer'
    join auth.users u on u.id = m.auth_user_id and (u.banned_until is null or u.banned_until <= now())
    where t.id = p_team_id and t.active and t.supervisor_auth_id = p_supervisor and m.auth_user_id <> p_supervisor
      and not exists(select 1 from public.admins where auth_user_id = m.auth_user_id)
      and not exists(select 1 from public.captains where auth_user_id = m.auth_user_id)
      and not exists(select 1 from public.subscription_owners where user_id = m.auth_user_id)
  )
  select jsonb_build_object(
    'eligible', count(*) filter (where not busy),
    'blocked', coalesce(jsonb_agg(name order by name, id) filter (where busy), '[]'::jsonb),
    'fingerprint', encode(sha256(convert_to(coalesce(
      jsonb_agg(jsonb_build_array(id, auth_user_id, name, busy) order by id)::text, '[]'), 'UTF8')), 'hex')
  ) from pool
$$;
revoke all on function naturecare_private.challenge_eligibility(uuid,uuid) from public, anon, authenticated;

create function public.team_challenge_eligibility(p_team_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.challenge_actor();
begin
  if not exists(select 1 from public.sales_teams t where t.id = p_team_id and t.active and t.supervisor_auth_id = a.user_id)
    then raise exception 'هذه القائمة متاحة لمشرفة الفريق فقط'; end if;
  return naturecare_private.challenge_eligibility(p_team_id, a.user_id) - 'fingerprint';
end $$;
revoke all on function public.team_challenge_eligibility(uuid) from public, anon;
grant execute on function public.team_challenge_eligibility(uuid) to authenticated;

-- Both the review and the original publish RPC call this. A draft can expire or the policy change
-- after saving. Publish checks again after it acquires the balance lock.
create or replace function naturecare_private.challenge_blockers(c naturecare_private.team_challenges) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s naturecare_private.goal_settings; v_out jsonb := '[]'; v_stock jsonb := naturecare_private.challenge_stock(c);
  v_pool jsonb := naturecare_private.challenge_eligibility(c.team_id, c.sponsor_id);
  v_add text[]; v_now timestamptz := clock_timestamp();
begin
  select * into s from naturecare_private.goal_settings where id;
  for v_add in select array[x.code, x.message] from (values
    (1, not s.challenge_funding_enabled, 'funding_off', 'لم تفعّل الإدارة حجز جوائز التحدّيات بعد'),
    (4, c.metric = 'sales_value' and s.challenge_value_basis is null, 'policy_value', 'لم تعتمد الإدارة بعد كيف تُحسب قيمة المبيعات'),
    (5, not exists(select 1 from public.sales_teams t where t.id = c.team_id and t.active and t.supervisor_auth_id = c.sponsor_id),
      'not_supervisor', 'التحدّي تفتحه مشرفة الفريق لفريقها'),
    (6, (v_pool->>'eligible')::int = 0 and jsonb_array_length(v_pool->'blocked') = 0, 'no_marketers',
      'لا توجد مسوّقات مؤهّلات للانضمام إلى التحدّي'),
    (7, (v_pool->>'eligible')::int = 0 and jsonb_array_length(v_pool->'blocked') > 0, 'all_busy',
      'كلّ المسوّقات مشاركات في تحدّيات أخرى. يمكنكِ حفظ المسوّدة، ولم تُحجز الجائزة.'),
    (8, c.starts_at <= v_now, 'start_past', 'مضى موعد بداية الاحتساب. اختاري بداية جديدة لتحديث المواعيد.'),
    (8, c.join_closes_at <= v_now, 'join_past', 'موعد إغلاق الانضمام مضى. اختاري موعداً قادماً'),
    (9, c.ends_at - c.starts_at > make_interval(days => s.challenge_max_days), 'too_long',
      'أقصى مدة للتحدّي ' || s.challenge_max_days || ' يوماً'),
    (10, s.challenge_max_prize is not null and c.prize > s.challenge_max_prize, 'prize_cap',
      'أعلى جائزة مسموحة ' || to_char(s.challenge_max_prize, 'FM999,999,999,999') || ' ل.س'),
    (11, v_stock->>'state' = 'short', 'stock_short', 'المتاح من المنتج لا يغطي هدف التحدّي. خفّضي الهدف أو اختاري منتجاً آخر'),
    (12, v_stock->>'state' = 'unknown', 'stock_unknown', 'تعذّر التحقق من توفر المنتج لفريقك'),
    (13, naturecare_private.ledger_balance(c.sponsor_id) < c.prize, 'balance', 'رصيدك المتاح لا يكفي لحجز الجائزة')
  ) x(n, hit, code, message) where x.hit order by x.n, x.code loop
    v_out := v_out || jsonb_build_object('code', v_add[1], 'message', v_add[2]);
  end loop;
  return v_out;
end $$;

-- Fingerprint the actual editable values. A publish changes state, terms and updated_at, but not these fields:
-- a retry of the same review can still read the committed result. Epoch values avoid session timezone differences.
create function naturecare_private.challenge_draft_revision(c naturecare_private.team_challenges) returns text
language sql stable set search_path = '' as $$
  select encode(sha256(convert_to(jsonb_build_array(
    c.id, c.sponsor_id, c.team_id, c.title, c.metric, c.target, c.product_id, c.min_qty, c.prize,
    extract(epoch from c.starts_at), extract(epoch from c.join_closes_at), extract(epoch from c.ends_at)
  )::text, 'UTF8')), 'hex')
$$;
revoke all on function naturecare_private.challenge_draft_revision(naturecare_private.team_challenges) from public, anon, authenticated;

create or replace function public.team_challenge_check(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.challenge_actor(); c naturecare_private.team_challenges;
  v_balance numeric; v_blockers jsonb; v_marketers integer; v_pool jsonb;
begin
  select * into c from naturecare_private.team_challenges where id = p_id and sponsor_id = a.user_id;
  if c.id is null then raise exception 'التحدّي غير موجود'; end if;
  v_balance := naturecare_private.ledger_balance(a.user_id);
  v_blockers := case when c.state = 'draft' then naturecare_private.challenge_blockers(c) else '[]'::jsonb end;
  if exists(select 1 from public.sales_teams t where t.id = c.team_id and t.active and t.supervisor_auth_id = a.user_id) then
    v_pool := naturecare_private.challenge_eligibility(c.team_id, a.user_id);
  end if;
  v_marketers := coalesce((v_pool->>'eligible')::integer, 0);
  return jsonb_build_object('revision', naturecare_private.challenge_draft_revision(c) || '.' || coalesce(v_pool->>'fingerprint', ''),
    'eligibility', v_pool - 'fingerprint',
    'challenge', naturecare_private.challenge_json(c, a.user_id),
    'balance', jsonb_build_object('available', v_balance, 'prize', c.prize, 'after', v_balance - c.prize, 'enough', v_balance >= c.prize),
    'stock', naturecare_private.challenge_stock(c),
    -- How the prize would be shared in the two extreme cases, so the supervisor knows the rule before she announces.
    'sharing', jsonb_build_object('marketers', v_marketers, 'rule', 'by_contribution',
      'if_equal', case when v_marketers > 0 then (naturecare_private.challenge_split(c.prize, array_fill(1::numeric, array[v_marketers])))[1] end,
      'if_one', c.prize),
    'blockers', v_blockers, 'can_publish', c.state = 'draft' and v_blockers = '[]'::jsonb,
    'terms', case when c.state = 'draft' then naturecare_private.challenge_terms(c) else c.terms end,
    'rules', naturecare_private.challenge_rules());
end $$;

-- Both old and reviewed clients use the same atomic announcement. The draft key serializes
-- retries. Lock the team's memberships in a consistent order before the balance, so that a join,
-- switch or transfer cannot change the approved pool between confirmation and funding.
create function naturecare_private.challenge_publish_checked(p_id uuid, p_revision text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.challenge_actor(); c naturecare_private.team_challenges;
  v_blockers jsonb; v_pool jsonb;
begin
  perform pg_advisory_xact_lock(61377, hashtext(p_id::text));
  select * into c from naturecare_private.team_challenges where id = p_id and sponsor_id = a.user_id for update;
  if c.id is null then raise exception 'التحدّي غير موجود'; end if;
  if p_revision is not null and split_part(p_revision, '.', 1) <> naturecare_private.challenge_draft_revision(c) then
    raise exception 'تغيّرت المسوّدة بعد المراجعة. راجعي المواعيد والجائزة قبل الإعلان.';
  end if;
  -- Participants can change after a successful publication. Never require reapproval on a retry.
  if c.state in ('open', 'reached') then return naturecare_private.challenge_json(c, a.user_id); end if;
  if c.state <> 'draft' then raise exception 'انتهى هذا التحدّي'; end if;
  -- The balance is read under the ledger's own lock, so a withdrawal or a purchase cannot spend the prize meanwhile.
  perform 1 from public.marketer_memberships m where m.team_id = c.team_id and m.status = 'approved'
    order by m.id for no key update;
  perform pg_advisory_xact_lock(61372, hashtext(a.user_id::text));
  v_blockers := naturecare_private.challenge_blockers(c);
  if v_blockers <> '[]'::jsonb then raise exception '%', v_blockers->0->>'message'; end if;
  if p_revision is not null then
    v_pool := naturecare_private.challenge_eligibility(c.team_id, a.user_id);
    if p_revision is distinct from (naturecare_private.challenge_draft_revision(c) || '.' || (v_pool->>'fingerprint')) then
      raise exception 'تغيّرت قائمة المسوّقات المؤهّلات. راجعي القائمة والجائزة قبل الإعلان.';
    end if;
  end if;
  update naturecare_private.team_challenges set state = 'open', published_at = now(), updated_at = now(),
    terms = naturecare_private.challenge_terms(c)
    where id = c.id returning * into c;
  if not naturecare_private.ledger_add(a.user_id, a.role, 'challenge_hold', -c.prize, null, c.id,
    'حجز جائزة تحدّي: ' || c.title, a.user_id, 'challenge:hold:' || c.id) then raise exception 'تعذّر حجز الجائزة'; end if;
  perform naturecare_private.challenge_event(c.id, 'published', a.user_id, jsonb_build_object('held', c.prize));
  insert into naturecare_private.marketer_notices(member_id, kind, title, body)
    select m.id, 'system', 'تحدٍّ جديد من مشرفتك', '«' || c.title || '»: جائزة ' || to_char(c.prize, 'FM999,999,999,999')
      || ' ل.س تُوزَّع بحسب مساهمة كل مسوّقة. الانضمام اختياري من «أهدافي».'
    from public.marketer_memberships m where m.team_id = c.team_id and m.status = 'approved';
  return naturecare_private.challenge_json(c, a.user_id);
end $$;
revoke all on function naturecare_private.challenge_publish_checked(uuid,text) from public, anon, authenticated;

create or replace function public.team_challenge_publish(p_id uuid) returns jsonb
language sql security definer set search_path = '' as $$
  select naturecare_private.challenge_publish_checked(p_id, null)
$$;

create function public.team_challenge_publish_reviewed(p_id uuid, p_revision text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_revision is null then raise exception 'تغيّرت المسوّدة. راجعيها قبل الإعلان.'; end if;
  return naturecare_private.challenge_publish_checked(p_id, p_revision);
end $$;
revoke all on function public.team_challenge_publish_reviewed(uuid,text) from public, anon;
grant execute on function public.team_challenge_publish_reviewed(uuid,text) to authenticated;

create or replace function public.team_challenge_join(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.challenge_actor(); v_member uuid := naturecare_private.member_id();
  c naturecare_private.team_challenges; v_joined_at timestamptz;
begin
  if a.role <> 'marketer' or v_member is null then raise exception 'الانضمام للمسوّقات المعتمدات في الفريق'; end if;
  perform pg_advisory_xact_lock(61377, hashtext(p_id::text));
  -- A transfer locks the same membership row. Wait for it before reading the current team
  -- and checking for another live enrolment in a fresh statement, even for different challenges.
  perform 1 from public.marketer_memberships m
    where m.id = v_member and m.auth_user_id = a.user_id and m.status = 'approved' for no key update;
  if not found then raise exception 'الانضمام للمسوّقات المعتمدات في الفريق'; end if;
  select x.* into c from naturecare_private.team_challenges x join public.marketer_memberships m on m.team_id = x.team_id
    where x.id = p_id and m.id = v_member and x.published_at is not null for update of x;
  if c.id is null then raise exception 'التحدّي غير موجود'; end if;
  if c.sponsor_id = a.user_id then raise exception 'لا تنضمّين إلى تحدٍّ تموّلينه أنتِ'; end if;
  if not exists(select 1 from naturecare_private.team_challenge_members where challenge_id = c.id and member_id = v_member) then
    v_joined_at := clock_timestamp();
    if c.state <> 'open' or v_joined_at >= c.join_closes_at then raise exception 'انتهى وقت الانضمام إلى هذا التحدّي'; end if;
    if naturecare_private.challenge_elsewhere(v_member, c.id) then
      raise exception 'أنتِ مشاركة في تحدٍّ آخر قائم. تنضمين إلى هذا بعد إغلاق ذاك'; end if;
    insert into naturecare_private.team_challenge_members(challenge_id, member_id, user_id, joined_at)
      values (c.id, v_member, a.user_id, v_joined_at);
    perform naturecare_private.challenge_event(c.id, 'joined', a.user_id, null);
  end if;
  return naturecare_private.challenge_json(c, a.user_id);
end $$;

create or replace function public.team_challenge_leave(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.challenge_actor(); v_member uuid := naturecare_private.member_id();
  c naturecare_private.team_challenges;
begin
  perform pg_advisory_xact_lock(61377, hashtext(p_id::text));
  perform 1 from public.marketer_memberships m
    where m.id = v_member and m.auth_user_id = a.user_id and m.status = 'approved' for no key update;
  if not found then raise exception 'التحدّي غير موجود'; end if;
  select x.* into c from naturecare_private.team_challenges x
    where x.id = p_id and x.published_at is not null
      and (exists(select 1 from public.marketer_memberships m where m.id = v_member and m.team_id = x.team_id)
        or exists(select 1 from naturecare_private.team_challenge_members j where j.challenge_id = x.id and j.member_id = v_member))
    for update of x;
  if c.id is null then raise exception 'التحدّي غير موجود'; end if;
  if exists(select 1 from naturecare_private.team_challenge_members where challenge_id = c.id and member_id = v_member) then
    if c.state <> 'open' or clock_timestamp() >= c.join_closes_at then raise exception 'أُغلق الانضمام، وقائمة المشاركات ثابتة الآن'; end if;
    delete from naturecare_private.team_challenge_members where challenge_id = c.id and member_id = v_member;
    perform naturecare_private.challenge_event(c.id, 'left', a.user_id, null);
  end if;
  return naturecare_private.challenge_json(c, a.user_id);
end $$;

create or replace function public.team_challenges() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.personal_actor(); s naturecare_private.goal_settings;
  v_doc jsonb; v_member uuid := case when a.role = 'marketer' then naturecare_private.member_id() end; v_team uuid;
  c naturecare_private.team_challenges; v_list jsonb := '[]';
  v_id uuid; v_history integer := 0;
begin
  select * into s from naturecare_private.goal_settings where id;
  v_doc := jsonb_build_object('enabled', s.team_challenges_enabled);
  if not s.team_challenges_enabled then return v_doc; end if;
  select team_id into v_team from public.marketer_memberships where id = v_member;
  for v_id in select x.id from naturecare_private.team_challenges x where x.state in ('open', 'reached')
      and (x.sponsor_id = a.user_id or x.team_id = v_team
        or exists(select 1 from naturecare_private.team_challenge_members m where m.challenge_id = x.id and m.user_id = a.user_id)
        or exists(select 1 from public.sales_teams t where t.id = x.team_id and t.active and t.supervisor_auth_id = a.user_id)) order by x.id loop
    perform naturecare_private.challenge_advance(v_id);
  end loop;
  for c in select * from naturecare_private.team_challenges x
      where (x.sponsor_id = a.user_id and x.close_reason is distinct from 'draft_discarded')
        or (x.team_id = v_team and x.published_at is not null)
        or (x.published_at is not null and exists(select 1 from naturecare_private.team_challenge_members m
          where m.challenge_id = x.id and m.user_id = a.user_id))
        or (x.state in ('open', 'reached') and exists(select 1 from public.sales_teams t
          where t.id = x.team_id and t.active and t.supervisor_auth_id = a.user_id))
      order by (x.state in ('open', 'reached')) desc, (x.state = 'draft') desc, x.created_at desc, x.id loop
    -- Never truncate a live challenge or a draft behind unrelated history.
    if c.state not in ('open', 'reached', 'draft') then
      v_history := v_history + 1;
      exit when v_history > 30;
    end if;
    v_list := v_list || naturecare_private.challenge_json(c, a.user_id);
  end loop;
  v_doc := v_doc || jsonb_build_object('funding_enabled', s.challenge_funding_enabled, 'now', now(),
    'role', case when exists(select 1 from public.sales_teams t where t.active and t.supervisor_auth_id = a.user_id) then 'sponsor'
      when v_team is not null then 'member' else 'none' end,
    -- Her team now: a challenge of another team on her page is one she joined before a transfer, and stays in.
    'my_team_id', v_team,
    'switch_enabled', to_regprocedure('public.team_challenge_switch(uuid,uuid)') is not null,
    'teams', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name,
        'marketers', (select count(*) from public.marketer_memberships m where m.team_id = t.id and m.status = 'approved')) order by t.name, t.id)
      from public.sales_teams t where t.active and t.supervisor_auth_id = a.user_id), '[]'::jsonb),
    'policies', jsonb_build_object('close_policy', s.challenge_close_policy, 'value_basis', s.challenge_value_basis,
      'settle_hours', s.challenge_settle_hours, 'max_days', s.challenge_max_days, 'max_prize', s.challenge_max_prize));
  v_doc := v_doc || jsonb_build_object('challenges', v_list);
  return v_doc;
end $$;
