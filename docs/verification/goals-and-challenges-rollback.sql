-- Forward recovery template for #665, to be reviewed and copied into a NEW
-- migration after reverting clients. Do not remove any journal entry.
-- The runner owns the transaction and timeout. A single DO also makes direct
-- rehearsal atomic. Fail closed on partial rollout or changed function bodies.
do $restore665$
begin
  lock table naturecare_private.team_challenges in access exclusive mode;
  if exists (
    select 1 from naturecare_private.team_challenges where state in ('open', 'reached')
    group by team_id having count(*) > 1
  ) then
    raise exception 'Cannot restore team_challenges_live: multiple live challenges for a team';
  end if;
  if exists (
    select 1 from (values
      ('naturecare_private.goal_voucher_restore_repair()','cf8cde2e73b0ed560b481a2b3c834aea'),
      ('public.marketer_programme()','2a9f4ec889ed1f639028db6c0c59bce4'),
      ('public.marketer_receive_goal_prize(uuid,uuid,uuid)','a723b820f58e2890ef8b6496b6f33a9e'),
      ('public.team_challenge_save(uuid,jsonb)','3d83b244eff63890236ea271ad07ef4a'),
      ('naturecare_private.challenge_eligibility(uuid,uuid)','5bb313ff57897e66cabae0a6007d27de'),
      ('public.team_challenge_eligibility(uuid)','74ac733305fbea633bbf701d021282f1'),
      ('naturecare_private.challenge_blockers(naturecare_private.team_challenges)','b5e9a96fa83cd3ee9c0a6cf043e626a1'),
      ('naturecare_private.challenge_draft_revision(naturecare_private.team_challenges)','3abfb6543897bea3244e022371faf7b5'),
      ('public.team_challenge_check(uuid)','396d1c3b70d220ebd9f731d6f9fb81b1'),
      ('naturecare_private.challenge_publish_checked(uuid,text)','f6f3d3aa02b5a7953137292280d6ca02'),
      ('public.team_challenge_publish(uuid)','958a7146cfcb3add67c981de4c9c1edc'),
      ('public.team_challenge_publish_reviewed(uuid,text)','a38c0d762fdf333d68e607a1318ebe7c'),
      ('public.team_challenge_join(uuid)','decb42aced7300eeab6ec1f473ead388'),
      ('public.team_challenge_leave(uuid)','53616bda2cd617562ffb1cdb666c1fac'),
      ('public.team_challenges()','62676761f3a4d8452f2b57f9b85c980b'),
      ('public.team_challenge_switch(uuid,uuid)','8603c2f7834ba3a744f158733de4c414'),
      ('naturecare_private.challenge_rules()','f776d3e6876560f068907fea282445c2')
    ) as expected(signature, source_md5)
    left join pg_catalog.pg_proc p on p.oid = pg_catalog.to_regprocedure(expected.signature)
    where md5(p.prosrc) is distinct from expected.source_md5
  ) then
    raise exception 'Unexpected or missing #665 function. Review subsequent migrations before recovery';
  end if;

  drop index naturecare_private.team_challenges_live;
  create unique index team_challenges_live on naturecare_private.team_challenges(team_id)
    where state in ('open', 'reached');
  drop index naturecare_private.team_challenge_members_by_member;

  -- Restore the previous definitions exactly. CREATE OR REPLACE keeps owners and grants.

-- 20261214020800_supervisor_team_challenge.sql
create or replace function naturecare_private.challenge_rules() returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_agg(jsonb_build_object('code', x.code, 'text', x.text) order by x.n) from (values
    (1, 'join', 'الانضمام مجاني وطوعي حتى انقضاء نصف مدة التحدّي، وتُحتسب كل مسوّقة من لحظة انضمامها أو من البداية، أيهما أحدث.'),
    (2, 'counts', 'تُحتسب طلبات زبونات المسوّقة ومشترياتها من رصيدها إذا أُنشئ الطلب وسُلّم ضمن المدة. بيعكِ أنتِ لا يُحتسب في التحدّي.'),
    (3, 'returns', 'المرتجع قبل الصرف يُنقص القطع والقيمة، ويبقى الطلب في عدد الطلبات ما دام فيه جزء مؤهل.'),
    (4, 'close', 'يُغلق التحدّي عند بلوغ الهدف أو بانتهاء المدة، أيهما أسبق. إن لم يتحقق الهدف عادت الجائزة كاملة إلى رصيدكِ.'),
    (5, 'payout', 'عند النجاح يُعاد التحقق من الطلبات، ثم تُوزَّع الجائزة حسب مساهمة كل مسوّقة في دورة المعالجة التالية، دون مهلة تثبيت.'),
    (6, 'after_payout', 'المرتجع بعد الصرف لا يسترد جائزة التحدّي، وتُعكس عمولات البيع المعتادة، وتصل إشارة إلى الإدارة.'),
    (7, 'transfer', 'من تنضم تبقى مشاركة بشروط هذا التحدّي حتى إغلاقه، ولو نُقلت إلى فريق آخر.')
  ) x(n, code, text)
$$;

create or replace function public.team_challenges() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.personal_actor(); s naturecare_private.goal_settings;
  v_doc jsonb; v_member uuid := case when a.role = 'marketer' then naturecare_private.member_id() end; v_team uuid;
  c naturecare_private.team_challenges; v_list jsonb := '[]';
  v_id uuid;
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
      order by (x.state in ('open', 'reached')) desc, x.created_at desc, x.id limit 30 loop
    v_list := v_list || naturecare_private.challenge_json(c, a.user_id);
  end loop;
  v_doc := v_doc || jsonb_build_object('funding_enabled', s.challenge_funding_enabled, 'now', now(),
    'role', case when exists(select 1 from public.sales_teams t where t.active and t.supervisor_auth_id = a.user_id) then 'sponsor'
      when v_team is not null then 'member' else 'none' end,
    -- Her team now: a challenge of another team on her page is one she joined before a transfer, and stays in.
    'my_team_id', v_team,
    'teams', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name,
        'marketers', (select count(*) from public.marketer_memberships m where m.team_id = t.id and m.status = 'approved')) order by t.name, t.id)
      from public.sales_teams t where t.active and t.supervisor_auth_id = a.user_id), '[]'::jsonb),
    'policies', jsonb_build_object('close_policy', s.challenge_close_policy, 'value_basis', s.challenge_value_basis,
      'settle_hours', s.challenge_settle_hours, 'max_days', s.challenge_max_days, 'max_prize', s.challenge_max_prize));
  v_doc := v_doc || jsonb_build_object('challenges', v_list);
  return v_doc;
end $$;

create or replace function public.team_challenge_leave(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.challenge_actor(); v_member uuid := naturecare_private.member_id();
  c naturecare_private.team_challenges;
begin
  perform pg_advisory_xact_lock(61377, hashtext(p_id::text));
  select x.* into c from naturecare_private.team_challenges x
    where x.id = p_id and x.published_at is not null
      and (exists(select 1 from public.marketer_memberships m where m.id = v_member and m.team_id = x.team_id)
        or exists(select 1 from naturecare_private.team_challenge_members j where j.challenge_id = x.id and j.member_id = v_member))
    for update of x;
  if c.id is null then raise exception 'التحدّي غير موجود'; end if;
  if exists(select 1 from naturecare_private.team_challenge_members where challenge_id = c.id and member_id = v_member) then
    if c.state <> 'open' or now() >= c.join_closes_at then raise exception 'أُغلق الانضمام، وقائمة المشاركات ثابتة الآن'; end if;
    delete from naturecare_private.team_challenge_members where challenge_id = c.id and member_id = v_member;
    perform naturecare_private.challenge_event(c.id, 'left', a.user_id, null);
  end if;
  return naturecare_private.challenge_json(c, a.user_id);
end $$;

create or replace function public.team_challenge_join(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.challenge_actor(); v_member uuid := naturecare_private.member_id();
  c naturecare_private.team_challenges;
begin
  if a.role <> 'marketer' or v_member is null then raise exception 'الانضمام للمسوّقات المعتمدات في الفريق'; end if;
  perform pg_advisory_xact_lock(61377, hashtext(p_id::text));
  select x.* into c from naturecare_private.team_challenges x join public.marketer_memberships m on m.team_id = x.team_id
    where x.id = p_id and m.id = v_member and x.published_at is not null for update of x;
  if c.id is null then raise exception 'التحدّي غير موجود'; end if;
  if c.sponsor_id = a.user_id then raise exception 'لا تنضمّين إلى تحدٍّ تموّلينه أنتِ'; end if;
  if not exists(select 1 from naturecare_private.team_challenge_members where challenge_id = c.id and member_id = v_member) then
    if c.state <> 'open' or now() >= c.join_closes_at then raise exception 'انتهى وقت الانضمام إلى هذا التحدّي'; end if;
    if naturecare_private.challenge_elsewhere(v_member, c.id) then
      raise exception 'أنتِ مشاركة في تحدٍّ آخر قائم. تنضمين إلى هذا بعد إغلاق ذاك'; end if;
    insert into naturecare_private.team_challenge_members(challenge_id, member_id, user_id) values (c.id, v_member, a.user_id);
    perform naturecare_private.challenge_event(c.id, 'joined', a.user_id, null);
  end if;
  return naturecare_private.challenge_json(c, a.user_id);
end $$;

create or replace function public.team_challenge_publish(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.challenge_actor(); c naturecare_private.team_challenges;
  s naturecare_private.goal_settings; v_blockers jsonb;
begin
  perform pg_advisory_xact_lock(61377, hashtext(p_id::text));
  select * into c from naturecare_private.team_challenges where id = p_id and sponsor_id = a.user_id for update;
  if c.id is null then raise exception 'التحدّي غير موجود'; end if;
  if c.state in ('open', 'reached') then return naturecare_private.challenge_json(c, a.user_id); end if;
  if c.state <> 'draft' then raise exception 'انتهى هذا التحدّي'; end if;
  -- The balance is read under the ledger's own lock, so a withdrawal or a purchase cannot spend the prize meanwhile.
  perform pg_advisory_xact_lock(61372, hashtext(a.user_id::text));
  v_blockers := naturecare_private.challenge_blockers(c);
  if v_blockers <> '[]'::jsonb then raise exception '%', v_blockers->0->>'message'; end if;
  select * into s from naturecare_private.goal_settings where id;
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

create or replace function public.team_challenge_check(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.challenge_actor(); c naturecare_private.team_challenges;
  v_balance numeric; v_blockers jsonb; v_marketers integer;
begin
  select * into c from naturecare_private.team_challenges where id = p_id and sponsor_id = a.user_id;
  if c.id is null then raise exception 'التحدّي غير موجود'; end if;
  v_balance := naturecare_private.ledger_balance(a.user_id);
  v_blockers := case when c.state = 'draft' then naturecare_private.challenge_blockers(c) else '[]'::jsonb end;
  select count(*) into v_marketers from public.marketer_memberships m where m.team_id = c.team_id and m.status = 'approved';
  return jsonb_build_object('challenge', naturecare_private.challenge_json(c, a.user_id),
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

create or replace function naturecare_private.challenge_blockers(c naturecare_private.team_challenges) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s naturecare_private.goal_settings; v_out jsonb := '[]'; v_stock jsonb := naturecare_private.challenge_stock(c);
  v_add text[];
begin
  select * into s from naturecare_private.goal_settings where id;
  for v_add in select array[x.code, x.message] from (values
    (1, not s.challenge_funding_enabled, 'funding_off', 'لم تفعّل الإدارة حجز جوائز التحدّيات بعد'),
    (4, c.metric = 'sales_value' and s.challenge_value_basis is null, 'policy_value', 'لم تعتمد الإدارة بعد كيف تُحسب قيمة المبيعات'),
    (5, not exists(select 1 from public.sales_teams t where t.id = c.team_id and t.active and t.supervisor_auth_id = c.sponsor_id),
      'not_supervisor', 'التحدّي تفتحه مشرفة الفريق لفريقها'),
    (6, not exists(select 1 from public.marketer_memberships m where m.team_id = c.team_id and m.status = 'approved'),
      'no_marketers', 'لا توجد مسوّقات معتمدات في الفريق'),
    (7, exists(select 1 from naturecare_private.team_challenges o where o.team_id = c.team_id and o.state in ('open', 'reached') and o.id <> c.id),
      'live_exists', 'للفريق تحدٍّ معلن الآن. انتظري انتهاءه'),
    (8, c.join_closes_at <= now(), 'join_past', 'موعد إغلاق الانضمام مضى. اختاري موعداً قادماً'),
    (9, c.ends_at - c.starts_at > make_interval(days => s.challenge_max_days), 'too_long',
      'أقصى مدة للتحدّي ' || s.challenge_max_days || ' يوماً'),
    (10, s.challenge_max_prize is not null and c.prize > s.challenge_max_prize, 'prize_cap',
      'أعلى جائزة مسموحة ' || to_char(s.challenge_max_prize, 'FM999,999,999,999') || ' ل.س'),
    (11, v_stock->>'state' = 'short', 'stock_short', 'المتاح من المنتج لا يغطي هدف التحدّي. خفّضي الهدف أو اختاري منتجاً آخر'),
    (12, v_stock->>'state' = 'unknown', 'stock_unknown', 'تعذّر التحقق من توفر المنتج لفريقك'),
    (13, naturecare_private.ledger_balance(c.sponsor_id) < c.prize, 'balance', 'رصيدك المتاح لا يكفي لحجز الجائزة')
  ) x(n, hit, code, message) where x.hit order by x.n loop
    v_out := v_out || jsonb_build_object('code', v_add[1], 'message', v_add[2]);
  end loop;
  return v_out;
end $$;

create or replace function public.team_challenge_save(p_id uuid, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.challenge_actor(); c naturecare_private.team_challenges;
  v_title text := btrim(coalesce(p_data->>'title', '')); v_metric text := p_data->>'metric'; v_team uuid; v_product uuid;
  v_target numeric; v_min integer; v_prize numeric; v_join timestamptz; v_start timestamptz; v_end timestamptz;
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
  if v_join is null or v_start is null or v_end is null or v_start >= v_end or v_join > v_start + (v_end - v_start) / 2 then
    raise exception 'المواعيد غير صحيحة: يُغلق الانضمام قبل انقضاء نصف المدة، والنهاية بعد البداية'; end if;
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

-- 20261214115000_supervisor_company_goals.sql
create or replace function public.marketer_programme() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid:=naturecare_private.member_id(); me uuid; doc jsonb;
begin
  if member is null then
    me:=naturecare_private.supervisor_storefront_user();
    if me is null then raise exception 'يتطلب عضوية فعالة'; end if;
    return naturecare_private.supervisor_programme(me,public.supervisor_points())
      || jsonb_build_object('goals',naturecare_private.supervisor_company_goals(me))
      || naturecare_private.supervisor_goal_vouchers(me);
  end if;
  doc:=public.marketer_programme_before_tier_push();
  return doc || jsonb_build_object('tier_up',(select jsonb_build_object('id',u.id,'tier_id',u.tier_id,'at',u.created_at)
    from naturecare_private.marketer_club_tier_ups u where u.member_id=member order by u.id desc limit 1));
end $$;

-- 20261214112000_supervisor_company_goal_vouchers.sql
create or replace function naturecare_private.goal_voucher_restore_repair() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from naturecare_private.marketer_goal_vouchers v
    where (v.member_id is not null and not exists(select from public.marketer_memberships m where m.id=v.member_id))
       or (v.supervisor_auth_id is not null and not exists(select from auth.users u where u.id=v.supervisor_auth_id));
  update naturecare_private.marketer_goal_vouchers v set order_id=null
    where order_id is not null and not exists(select from public.orders o where o.id=v.order_id);
end $$;

  -- Keep receipts, received_at, historical claims, balances and pending holds.
  drop function public.team_challenge_switch(uuid,uuid);
  drop function public.team_challenge_publish_reviewed(uuid,text);
  drop function naturecare_private.challenge_publish_checked(uuid,text);
  drop function naturecare_private.challenge_draft_revision(naturecare_private.team_challenges);
  drop function public.team_challenge_eligibility(uuid);
  drop function naturecare_private.challenge_eligibility(uuid,uuid);
  drop function public.marketer_receive_goal_prize(uuid,uuid,uuid);
  notify pgrst, 'reload schema';
end $restore665$;
