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
--    her joining, and the end. For a challenge announced before (joining closed before the start) that is the start, as before.
--    Her purchases from her balance count only in a challenge whose terms say so (version 2), valued from their own lines;
--    a sale of the supervisor herself never counts.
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
      and o.created_at >= greatest(c.starts_at, m.joined_at)
      and o.delivered_at >= greatest(c.starts_at, m.joined_at) and o.delivered_at < c.ends_at
      and not exists(select 1 from lines i where i.order_id = o.id and i.team_id is distinct from c.team_id))
  select e.member_id, e.order_id, e.amount, e.delivered_at, sum(e.amount) over (order by e.delivered_at, e.order_id)
  from eligible e where coalesce(e.amount, 0) > 0
$$;

-- 3. What a challenge announced from now on says (`terms.version = 2`): her customers' orders and her purchases from her
--    balance count, the supervisor's own sales never do, and a returned piece takes off what it added. It closes when the
--    target is reached or at the end, whichever comes first, with no waiting time: the prize is shared at the next run of
--    the scheduler (or the next read of the page). These no longer wait for a policy of the administration.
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
    terms = jsonb_build_object('version', 2, 'metric', c.metric, 'target', c.target, 'product_id', c.product_id, 'min_qty', c.min_qty,
      'prize', c.prize, 'join_closes_at', c.join_closes_at, 'starts_at', c.starts_at, 'ends_at', c.ends_at,
      'close_policy', 'at_target', 'value_basis', s.challenge_value_basis, 'settle_hours', 0,
      'counts', jsonb_build_object('source', 'customer_and_balance', 'from', 'later_of_start_and_join', 'new_orders_only', true,
        'returned', 'reduces', 'supervisor_sales', 'excluded'),
      'sharing', 'by_contribution', 'stock', naturecare_private.challenge_stock(c))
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
