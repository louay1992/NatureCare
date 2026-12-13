-- «تحدّي الفريق», version 2, as the supervisor brief settles it (owner's brief, sections 7.3–7.5). Every challenge
-- announced from now on carries `terms.version = 2`; a challenge announced before keeps the terms it was given, so
-- nothing published changes silently.
--
-- 1. Joining is free and voluntary until half the duration has passed (or earlier, if the supervisor closes it
--    earlier). A marketer who joins after the start counts from the moment she joined.
alter table naturecare_private.team_challenges drop constraint team_challenges_check;
alter table naturecare_private.team_challenges add constraint team_challenges_check
  check (starts_at < ends_at and join_closes_at <= starts_at + (ends_at - starts_at) / 2);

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

-- 2. Counting. An order counts for a marketer when it was both created and delivered between the later of the start and
--    her joining, and the end. A challenge announced before (version 1, joining closed before the start) counts from the
--    start, exactly as it was announced.
create or replace function naturecare_private.challenge_counts_from(c naturecare_private.team_challenges, p_joined timestamptz)
returns timestamptz language sql immutable set search_path = '' as $$
  select case when c.terms->>'version' = '2' then greatest(c.starts_at, p_joined) else c.starts_at end
$$;
revoke all on function naturecare_private.challenge_counts_from(naturecare_private.team_challenges, timestamptz) from public, anon, authenticated;

-- Her purchases from her balance count only in a challenge whose terms say so (version 2), valued from their own lines;
-- a sale of the supervisor herself never counts. A version 2 challenge follows the marketer who joined it, so her
-- orders still count after a transfer to another team (she can be in one live challenge only, so nothing is counted
-- twice); one announced before counts only the orders of its team.
create or replace function naturecare_private.challenge_rows(c naturecare_private.team_challenges)
returns table(member_id uuid, order_id uuid, amount numeric, delivered_at timestamptz, running numeric)
language sql stable security definer set search_path = '' as $$
  with lines as (
    select i.order_id, i.product_id, i.qty - i.wallet_returned_qty qty, i.offer,
      coalesce(i.team_id, (select po.team_id from naturecare_private.personal_orders po where po.order_id = i.order_id)) team_id,
      coalesce(i.admin_price, p.admin_price) admin_price, coalesce(i.marketer_price, p.unit_price) marketer_price,
      coalesce(i.marketer_profit, 0) marketer_profit
    from naturecare_private.exchange_sale_lines i left join naturecare_private.personal_order_lines p on p.item_id = i.id
  ),
  eligible as (
    select m.member_id, o.id order_id, o.delivered_at,
      (case c.metric
        when 'orders' then case when exists(select 1 from lines i where i.order_id = o.id and i.qty > 0
          and naturecare_private.offer_counts(i.offer)) then 1 else 0 end
        when 'sales_value' then (select sum(i.qty * case c.terms->>'value_basis' when 'customer_invoice' then i.marketer_price + i.marketer_profit
            when 'marketer_price' then i.marketer_price else i.admin_price end)
          from lines i where i.order_id = o.id and naturecare_private.offer_counts(i.offer))
        when 'product_orders' then case when (select coalesce(sum(i.qty), 0) from lines i
          where i.order_id = o.id and i.product_id = c.product_id and naturecare_private.offer_counts(i.offer)) >= c.min_qty then 1 else 0 end
        else (select coalesce(sum(i.qty), 0) from lines i where i.order_id = o.id and i.product_id = c.product_id
          and naturecare_private.offer_counts(i.offer))
      end)::numeric amount
    from naturecare_private.team_challenge_members m
      join public.orders o on (o.order_source = 'marketer_app' and o.membership_id = m.member_id)
        or (o.order_source = 'personal_wallet' and c.terms #>> '{counts,source}' = 'customer_and_balance'
          and exists(select 1 from naturecare_private.personal_orders po where po.order_id = o.id and po.buyer_id = m.user_id))
    where m.challenge_id = c.id and o.seller_role is distinct from 'supervisor'
      and o.status = 'delivered' and o.cod_state in ('not_due', 'settled')
      and o.created_at >= naturecare_private.challenge_counts_from(c, m.joined_at)
      and o.delivered_at >= naturecare_private.challenge_counts_from(c, m.joined_at) and o.delivered_at < c.ends_at
      and (c.terms->>'version' = '2' or not exists(select 1 from lines i where i.order_id = o.id and i.team_id is distinct from c.team_id)))
  select e.member_id, e.order_id, e.amount, e.delivered_at, sum(e.amount) over (order by e.delivered_at, e.order_id)
  from eligible e where coalesce(e.amount, 0) > 0
$$;

-- 3. What a challenge announced from now on says (`terms.version = 2`): her customers' orders and her purchases from her
--    balance count, the supervisor's own sales never do, and a returned piece takes off what it added. It closes when the
--    target is reached or at the end, whichever comes first, with no waiting time: the prize is shared at the next run of
--    the scheduler (or the next read of the page). These no longer wait for a policy of the administration.
--    The terms are written by one function, so what the supervisor previews is what is announced.
create or replace function naturecare_private.challenge_terms(c naturecare_private.team_challenges) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('version', 2, 'metric', c.metric, 'target', c.target, 'product_id', c.product_id, 'min_qty', c.min_qty,
    'prize', c.prize, 'join_closes_at', c.join_closes_at, 'starts_at', c.starts_at, 'ends_at', c.ends_at,
    'join', 'until_half', 'close_policy', 'at_target', 'value_basis', s.challenge_value_basis, 'settle_hours', 0,
    'counts', jsonb_build_object('source', 'customer_and_balance', 'from', 'later_of_start_and_join', 'new_orders_only', true,
      'returned', 'reduces', 'supervisor_sales', 'excluded'),
    'after_payout', 'signal_only', 'origin_team', 'kept', 'sharing', 'by_contribution', 'stock', naturecare_private.challenge_stock(c))
  from naturecare_private.goal_settings s where s.id
$$;
revoke all on function naturecare_private.challenge_terms(naturecare_private.team_challenges) from public, anon, authenticated;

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

-- 4. The closing rule and the waiting time are settled by the brief for every challenge announced from now on, so the
--    administration's switch for funding no longer waits for them. How the value of sales is measured still does, for a
--    challenge on the value of sales only (its own blocker says so).
alter table naturecare_private.goal_settings drop constraint goal_settings_check;
alter table naturecare_private.goal_settings add constraint goal_settings_check
  check (not challenge_funding_enabled or team_challenges_enabled);

create or replace function public.admin_goal_settings_save(p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s naturecare_private.goal_settings;
begin
  if not public.is_admin() then raise exception 'هذا الإجراء للإدارة فقط'; end if;
  if jsonb_typeof(p_data) is distinct from 'object' then raise exception 'بيانات غير صالحة'; end if;
  select * into s from naturecare_private.goal_settings where id for update;
  if p_data ? 'personal_goals_enabled' then s.personal_goals_enabled := coalesce((p_data->>'personal_goals_enabled')::boolean, false); end if;
  if p_data ? 'team_challenges_enabled' then s.team_challenges_enabled := coalesce((p_data->>'team_challenges_enabled')::boolean, false); end if;
  if p_data ? 'challenge_funding_enabled' then s.challenge_funding_enabled := coalesce((p_data->>'challenge_funding_enabled')::boolean, false); end if;
  if p_data ? 'challenge_close_policy' then s.challenge_close_policy := nullif(p_data->>'challenge_close_policy', ''); end if;
  if p_data ? 'challenge_value_basis' then s.challenge_value_basis := nullif(p_data->>'challenge_value_basis', ''); end if;
  if p_data ? 'challenge_settle_hours' then s.challenge_settle_hours := (nullif(p_data->>'challenge_settle_hours', ''))::integer; end if;
  if p_data ? 'challenge_max_days' then s.challenge_max_days := coalesce((nullif(p_data->>'challenge_max_days', ''))::integer, 31); end if;
  if p_data ? 'challenge_max_prize' then s.challenge_max_prize := (nullif(p_data->>'challenge_max_prize', ''))::numeric; end if;
  if s.challenge_close_policy is not null and s.challenge_close_policy not in ('at_target', 'at_end') then raise exception 'سياسة إغلاق التحدّي غير معروفة'; end if;
  if s.challenge_value_basis is not null and s.challenge_value_basis not in ('company_price', 'marketer_price', 'customer_invoice') then raise exception 'أساس قيمة المبيعات غير معروف'; end if;
  if s.challenge_settle_hours is not null and s.challenge_settle_hours not between 0 and 720 then raise exception 'مهلة التسوية بين 0 و720 ساعة'; end if;
  if s.challenge_max_days not between 1 and 92 then raise exception 'أقصى مدة للتحدّي بين يوم و92 يوماً'; end if;
  if s.challenge_max_prize is not null and (s.challenge_max_prize <= 0 or s.challenge_max_prize <> trunc(s.challenge_max_prize)) then raise exception 'سقف الجائزة رقم صحيح أكبر من صفر'; end if;
  if s.challenge_funding_enabled and not s.team_challenges_enabled then
    raise exception 'لا يُفعَّل حجز الجوائز قبل تفعيل تحدّي الفريق. سياسة الإغلاق ومهلة التثبيت محسومتان في شروط كل تحدٍّ: عند بلوغ الهدف أو بنهاية المدة، دون مهلة';
  end if;
  update naturecare_private.goal_settings set personal_goals_enabled = s.personal_goals_enabled,
    team_challenges_enabled = s.team_challenges_enabled, challenge_funding_enabled = s.challenge_funding_enabled,
    challenge_close_policy = s.challenge_close_policy, challenge_value_basis = s.challenge_value_basis,
    challenge_settle_hours = s.challenge_settle_hours, challenge_max_days = s.challenge_max_days,
    challenge_max_prize = s.challenge_max_prize, updated_at = now() where id;
  return naturecare_private.goal_settings_json();
end $$;

-- 5. Nothing a supervisor announces waits any more for a closing rule or a waiting time from the administration.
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

-- 6. Before announcing, the supervisor reads the terms that will be announced and every rule in words, including what a
--    return after the prize was shared does and does not do.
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
revoke all on function naturecare_private.challenge_rules() from public, anon, authenticated;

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

-- 7. A transfer. She stays in the challenge she joined until it closes, under its terms; meanwhile she cannot join another
--    live one. The team's new supervisor reads the challenge her predecessor announced until it closes, without its money.
create or replace function naturecare_private.challenge_elsewhere(p_member uuid, p_challenge uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from naturecare_private.team_challenge_members m join naturecare_private.team_challenges x on x.id = m.challenge_id
    where m.member_id = p_member and m.challenge_id <> p_challenge and x.state in ('open', 'reached'))
$$;
revoke all on function naturecare_private.challenge_elsewhere(uuid, uuid) from public, anon, authenticated;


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

create or replace function naturecare_private.challenge_json(c naturecare_private.team_challenges, p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_mine boolean := c.sponsor_id = p_user; v_now timestamptz := now(); v_doc jsonb;
  v_joined boolean;
  v_rows jsonb; v_total numeric;
begin
  v_doc := jsonb_build_object('id', c.id, 'title', c.title, 'team_id', c.team_id,
    'team', (select t.name from public.sales_teams t where t.id = c.team_id),
    'sponsor', naturecare_private.person_name(c.sponsor_id), 'mine', v_mine,
    'metric', c.metric, 'target', c.target, 'min_qty', c.min_qty,
    'product', (select jsonb_build_object('id', p.id, 'name', p.name) from public.products p where p.id = c.product_id),
    'prize', c.prize, 'currency', 'SYP', 'join_closes_at', c.join_closes_at, 'starts_at', c.starts_at, 'ends_at', c.ends_at,
    'state', c.state, 'close_reason', c.close_reason, 'published_at', c.published_at, 'reached_at', c.reached_at,
    'settle_due_at', c.settle_due_at, 'closed_at', c.closed_at,
    'phase', case when c.state = 'draft' then 'draft' when c.state = 'reached' then 'settling'
      when c.state <> 'open' then 'done' when v_now < c.join_closes_at then 'joining'
      when v_now < c.starts_at then 'waiting' when v_now < c.ends_at then 'running' else 'closing' end);
  v_doc := v_doc || jsonb_build_object('terms', c.terms - 'stock');
  if v_mine then
    v_doc := v_doc || jsonb_build_object('stock', c.terms->'stock', 'hold', (select jsonb_build_object(
        'held', coalesce(-sum(e.amount) filter (where e.kind = 'challenge_hold'), 0),
        'released', coalesce(sum(e.amount) filter (where e.kind = 'challenge_release'), 0),
        'paid', coalesce(sum(e.amount) filter (where e.kind = 'challenge_share'), 0))
      from naturecare_private.ledger_entries e where e.ref_id = c.id and e.kind in ('challenge_hold', 'challenge_release', 'challenge_share')));
  end if;
  v_joined := exists(select 1 from naturecare_private.team_challenge_members m where m.challenge_id = c.id and m.user_id = p_user);
  v_doc := v_doc || jsonb_build_object('joined', v_joined,
    'can_join', not v_joined and not v_mine and c.state = 'open' and v_now < c.join_closes_at
      and exists(select 1 from public.marketer_memberships mm where mm.auth_user_id = p_user and mm.team_id = c.team_id
        and mm.status = 'approved' and not naturecare_private.challenge_elsewhere(mm.id, c.id)),
    'can_leave', v_joined and c.state = 'open' and v_now < c.join_closes_at,
    'members', coalesce((select jsonb_agg(jsonb_build_object('name', mm.name, 'me', m.user_id = p_user) order by m.joined_at, m.member_id)
      from naturecare_private.team_challenge_members m join public.marketer_memberships mm on mm.id = m.member_id
      where m.challenge_id = c.id), '[]'::jsonb));
  if c.state <> 'draft' then
    select coalesce(jsonb_agg(jsonb_build_object('member_id', r.member_id, 'name', r.name, 'me', r.user_id = p_user,
        'contribution', r.contribution, 'estimated_share', r.estimate, 'share', r.share, 'share_state', r.share_state) order by r.n), '[]'::jsonb),
      coalesce(sum(r.contribution), 0) into v_rows, v_total from naturecare_private.challenge_people(c) r;
    v_doc := v_doc || jsonb_build_object('total', v_total, 'percent', least(100, floor(v_total * 100 / c.target))::integer,
      'my', (select x - 'member_id' - 'name' - 'me' from jsonb_array_elements(v_rows) x where (x->>'me')::boolean));
    if v_mine then v_doc := v_doc || jsonb_build_object('rows', v_rows); end if;
  end if;
  return v_doc;
end $$;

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

-- 8. A return after the prize was shared never takes the prize back; her usual profit on the returned pieces is reversed as
--    for any return. The administration sees it as a signal, now for a partial return or an exchange as well, and sees
--    whether the scheduler is installed and when it last ran.
-- Whether the job that moves challenges on time is installed, and its last run, read from pg_cron itself: a prize is
-- shared at the next run, so the administration checks the job instead of assuming it.
create or replace function naturecare_private.challenge_scheduler() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_doc jsonb := jsonb_build_object('installed', false, 'job', 'naturecare-team-challenges', 'schedule', null, 'active', null,
  'last_run_at', null, 'last_status', null); v_found jsonb;
begin
  if to_regclass('cron.job') is null then return v_doc; end if;
  begin
    execute $q$select jsonb_build_object('installed', true, 'job', j.jobname, 'schedule', j.schedule, 'active', j.active,
        'last_run_at', (select max(d.start_time) from cron.job_run_details d where d.jobid = j.jobid),
        'last_status', (select d.status from cron.job_run_details d where d.jobid = j.jobid order by d.start_time desc limit 1))
      from cron.job j where j.jobname = 'naturecare-team-challenges'$q$ into v_found;
  exception when others then v_found := null;
  end;
  return coalesce(v_found, v_doc);
end $$;
revoke all on function naturecare_private.challenge_scheduler() from public, anon, authenticated;

create or replace function public.admin_team_challenges() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c naturecare_private.team_challenges; v_list jsonb := '[]'; v_id uuid; v_doc jsonb; v_signals jsonb;
begin
  if not public.is_admin() then raise exception 'هذا الإجراء للإدارة فقط'; end if;
  for v_id in select id from naturecare_private.team_challenges where state in ('open', 'reached') order by id loop
    perform naturecare_private.challenge_advance(v_id);
  end loop;
  for c in select * from naturecare_private.team_challenges where published_at is not null
      order by (state in ('open', 'reached')) desc, created_at desc, id limit 200 loop
    v_doc := naturecare_private.challenge_json(c, c.sponsor_id);
    select coalesce(jsonb_agg(x.signal), '[]'::jsonb) into v_signals from (
      select jsonb_build_object('code', 'returned_after_settlement', 'count', count(*)) signal
        from naturecare_private.team_challenge_orders o join public.orders r on r.id = o.order_id
        where o.challenge_id = c.id and (r.status = 'returned' or exists(select 1 from naturecare_private.exchange_sale_lines l
          where l.order_id = o.order_id and l.wallet_returned_qty > 0)) having count(*) > 0
      union all select jsonb_build_object('code', 'one_marketer_most', 'share', max(s.share))
        from naturecare_private.team_challenge_shares s where s.challenge_id = c.id having count(*) > 1 and max(s.share) >= c.prize * 0.8
      union all select jsonb_build_object('code', 'share_held', 'count', count(*))
        from naturecare_private.team_challenge_shares s where s.challenge_id = c.id and s.state = 'held' having count(*) > 0) x;
    v_list := v_list || (v_doc || jsonb_build_object('signals', v_signals, 'events', coalesce((select jsonb_agg(jsonb_build_object(
        'kind', e.kind, 'at', e.at, 'actor', case when e.actor is not null then naturecare_private.person_name(e.actor) end, 'data', e.data) order by e.id)
      from naturecare_private.team_challenge_events e where e.challenge_id = c.id and e.kind not in ('joined', 'left')), '[]'::jsonb)));
  end loop;
  return jsonb_build_object('settings', naturecare_private.goal_settings_json(), 'challenges', v_list,
    'held_total', (select coalesce(-sum(e.amount), 0) from naturecare_private.ledger_entries e
      where e.kind in ('challenge_hold', 'challenge_release', 'challenge_share')),
    'scheduler', naturecare_private.challenge_scheduler());
end $$;

-- 9. The supervisor's own inbox follows her challenge: who joined, the prize shared, and the prize back in her balance.
--    Written from the challenge's events, so every path that records one (the page, the scheduler, the administration)
--    tells her once.
create or replace function naturecare_private.challenge_event_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c naturecare_private.team_challenges; v_name text; v_prize text;
begin
  select * into c from naturecare_private.team_challenges where id = new.challenge_id;
  if c.id is null then return null; end if;
  v_prize := to_char(c.prize, 'FM999,999,999,999') || ' ل.س';
  if new.kind = 'joined' then
    select mm.name into v_name from naturecare_private.team_challenge_members j join public.marketer_memberships mm on mm.id = j.member_id
      where j.challenge_id = c.id and j.user_id = new.actor;
    perform naturecare_private.leader_notify(c.sponsor_id, 'challenge_joined', 'انضمّت مسوّقة إلى تحدّيكِ',
      coalesce(v_name, 'مسوّقة') || ' انضمّت إلى «' || c.title || '».', c.team_id, c.id, null, 'challenge:event:' || new.id);
  elsif new.kind = 'settled' then
    perform naturecare_private.leader_notify(c.sponsor_id, 'challenge_settled', 'وُزّعت جائزة تحدّيكِ',
      '«' || c.title || '»: بلغ الفريق الهدف، ووُزّعت ' || v_prize || ' حسب مساهمة كل مسوّقة.', c.team_id, c.id, null,
      'challenge:event:' || new.id);
  elsif new.kind = 'failed' then
    perform naturecare_private.leader_notify(c.sponsor_id, 'challenge_failed', 'عادت جائزة تحدّيكِ إلى رصيدكِ',
      '«' || c.title || '»: ' || case new.data->>'reason' when 'no_members' then 'لم تنضم أي مسوّقة' else 'لم يبلغ الفريق الهدف' end
        || '. عادت ' || v_prize || ' كاملة إلى رصيدكِ.', c.team_id, c.id, null, 'challenge:event:' || new.id);
  elsif new.kind = 'cancelled' and new.actor is distinct from c.sponsor_id then
    perform naturecare_private.leader_notify(c.sponsor_id, 'challenge_cancelled', 'أوقفت الإدارة تحدّيكِ',
      '«' || c.title || '»: عادت ' || v_prize || ' كاملة إلى رصيدكِ.', c.team_id, c.id, null, 'challenge:event:' || new.id);
  end if;
  return null;
end $$;
revoke all on function naturecare_private.challenge_event_notify() from public, anon, authenticated;
create trigger team_challenge_events_notify after insert on naturecare_private.team_challenge_events
  for each row execute function naturecare_private.challenge_event_notify();
