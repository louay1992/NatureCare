-- «نقاطي ومستواي» in the supervisor app (review NC355-13, decision 13: her points and her level count from her own
-- sale), and redeeming them for club rewards (owner decision, 13 December 2026: she may redeem her points).
--
-- A leader account never has a marketer membership, so the club lots, which belong to a membership, never hold her
-- points, and writing hers there would add them to the club totals the administration reads. Her points are read from
-- her own sales instead, by the rules the club lots follow:
--  * a delivered sale earns the seller points of each piece (order_item_capital.marketer_points, as fixed on the line);
--  * a partial return takes back the points of the pieces returned, a whole return all of them;
--  * an exchange adds or takes back its points_delta (none can be opened on her own sale yet: the exchange on her sale
--    waits for a decision of the owner, so this term is zero today and follows the club lots once it opens);
--  * each credit keeps the end fixed when it was earned (review NC355-117, development plan, points validity): the
--    validity in force at delivery, or none, is written once in supervisor_point_terms and never recomputed;
--  * her level is the club tier her points earned in the last level_days reach, after returns.
--
-- Redeeming goes through the club pipeline itself (claims, fulfilment, stock, captain delivery, admin decisions), so the
-- administration sees and serves her requests with the marketers ones. A claim now belongs to a membership or to a
-- leader account, never both. What she redeems is recorded against her sales in supervisor_point_uses, the earliest end
-- first; a refused or cancelled request releases it; a return after redeeming leaves a debt, the points used beyond
-- what the sale still earns, which her available points pay first. Store vouchers stay with marketers: they are spent
-- at a marketer checkout, so they are listed for her as not available. A cash reward reaches her balance at once, as a
-- marketer cash reward reaches the wallet.

-- 1. The end of each credit, fixed at delivery.
create table naturecare_private.supervisor_point_terms (
  order_id uuid primary key references public.orders(id) on delete restrict,
  user_id uuid not null references auth.users(id),
  earned_at timestamptz not null,
  expires_at timestamptz
);
alter table naturecare_private.supervisor_point_terms enable row level security;
revoke all on naturecare_private.supervisor_point_terms from public, anon, authenticated;

create function naturecare_private.supervisor_point_term() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_validity integer; v_at timestamptz;
begin
  if new.status <> 'delivered' or old.status is not distinct from new.status or new.membership_id is not null
    or new.seller_role is distinct from 'supervisor' or new.seller_auth_id is null then return null; end if;
  select validity_days into v_validity from public.marketer_programme_settings where id;
  v_at := coalesce(new.delivered_at, now());
  insert into naturecare_private.supervisor_point_terms(order_id, user_id, earned_at, expires_at)
  values (new.id, new.seller_auth_id, v_at, v_at + make_interval(days => v_validity))
  on conflict (order_id) do nothing;
  return null;
end $$;
revoke all on function naturecare_private.supervisor_point_term() from public, anon, authenticated;
create trigger supervisor_point_term after update of status on public.orders
  for each row execute function naturecare_private.supervisor_point_term();

-- Her sales delivered before this file take the validity in force now, as their first and only end.
insert into naturecare_private.supervisor_point_terms(order_id, user_id, earned_at, expires_at)
select o.id, o.seller_auth_id, coalesce(o.delivered_at, o.created_at),
  coalesce(o.delivered_at, o.created_at) + make_interval(days => (select validity_days from public.marketer_programme_settings where id))
from public.orders o
where o.status = 'delivered' and o.seller_role = 'supervisor' and o.membership_id is null and o.seller_auth_id is not null
on conflict (order_id) do nothing;

-- 2. A club claim belongs to a membership or to a leader account.
alter table naturecare_private.marketer_reward_claims alter column member_id drop not null;
alter table naturecare_private.marketer_reward_claims add column leader_auth_id uuid references auth.users(id);
alter table naturecare_private.marketer_reward_claims add constraint reward_claim_owner check (num_nonnulls(member_id, leader_auth_id) = 1);
create index marketer_reward_claims_leader on naturecare_private.marketer_reward_claims(leader_auth_id, created_at desc)
  where leader_auth_id is not null;

create table naturecare_private.supervisor_point_uses (
  claim_id uuid not null references naturecare_private.marketer_reward_claims(id),
  order_id uuid not null references public.orders(id),
  points bigint not null check (points > 0),
  released_at timestamptz,
  primary key (claim_id, order_id)
);
create index supervisor_point_uses_order on naturecare_private.supervisor_point_uses(order_id) where released_at is null;
alter table naturecare_private.supervisor_point_uses enable row level security;
revoke all on naturecare_private.supervisor_point_uses from public, anon, authenticated;

-- 3. Her sales, what each earns now, what she used from it, and when it ends.
create function naturecare_private.supervisor_point_rows(p_user uuid)
returns table(order_id uuid, order_no bigint, status text, created_at timestamptz, delivered_at timestamptz, earned_at timestamptz,
  earned bigint, returned bigint, exchanged bigint, points bigint, used bigint, expires_at timestamptz, state text)
language sql stable security definer set search_path = '' as $$
  with mine as (
    select o.id, o.order_no, o.status, o.created_at, o.delivered_at,
      coalesce(t.earned_at, o.delivered_at, o.created_at) earned_at, t.expires_at,
      coalesce((select sum(i.qty::bigint * c.marketer_points) from public.order_items i
        join public.order_item_capital c on c.item_id = i.id where i.order_id = o.id), 0)::bigint earned,
      coalesce((select sum(i.wallet_returned_qty::bigint * c.marketer_points) from public.order_items i
        join public.order_item_capital c on c.item_id = i.id where i.order_id = o.id), 0)::bigint returned,
      coalesce((select sum((r.terms ->> 'points_delta')::bigint) from naturecare_private.exchange_receipts r
        where r.order_id = o.id), 0)::bigint exchanged,
      coalesce((select sum(u.points) from naturecare_private.supervisor_point_uses u
        where u.order_id = o.id and u.released_at is null), 0)::bigint used
    from public.orders o
    left join naturecare_private.supervisor_point_terms t on t.order_id = o.id
    where o.seller_auth_id = p_user and o.seller_role = 'supervisor' and o.membership_id is null and o.status <> 'cancelled'),
  figured as (
    select m.*, case when m.status = 'delivered' then greatest(0, m.earned - m.returned + m.exchanged)
        when m.status = 'returned' then 0 else m.earned end points
    from mine m)
  select f.id, f.order_no, f.status, f.created_at, f.delivered_at, f.earned_at, f.earned, f.returned, f.exchanged, f.points, f.used,
    case when f.status = 'delivered' then f.expires_at end,
    case when f.status = 'returned' then 'returned'
      when f.status <> 'delivered' then 'waiting'
      when f.expires_at is not null and f.expires_at <= now() then 'expired'
      when f.returned > 0 then 'partly_returned'
      else 'active' end
  from figured f
$$;

-- What she can redeem now: the points left on her live credits, less the debt a return after redeeming left.
create function naturecare_private.supervisor_point_balance(p_user uuid)
returns table(available bigint, used bigint, debt bigint, expiring bigint, next_expiry timestamptz)
language sql stable security definer set search_path = '' as $$
  select greatest(0, coalesce(sum(greatest(0, r.points - r.used)) filter (where r.state in ('active', 'partly_returned')), 0)
      - coalesce(sum(greatest(0, r.used - r.points)), 0))::bigint,
    coalesce(sum(r.used), 0)::bigint,
    coalesce(sum(greatest(0, r.used - r.points)), 0)::bigint,
    coalesce(sum(greatest(0, r.points - r.used)) filter (where r.state in ('active', 'partly_returned')
      and r.expires_at <= now() + interval '30 days'), 0)::bigint,
    min(r.expires_at) filter (where r.state in ('active', 'partly_returned') and r.points > r.used)
  from naturecare_private.supervisor_point_rows(p_user) r
$$;

-- A return after redeeming leaves a sale holding more used points than it still earns: the debt. It is paid once, as a
-- marketer debt is (review NC355-121): the excess uses move to her live sales with points left, the earliest end first,
-- and stay recorded there, so a paying sale that later ends or comes back never revives the debt it paid, and a refused
-- request still gives back every point of it. What finds no live points stays owed until her next sale is delivered.
create function naturecare_private.supervisor_point_settle(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare over record; u record; spare record; v_excess bigint; v_take bigint; v_moved bigint; v_step bigint;
begin
  if p_user is null then return; end if;
  perform pg_advisory_xact_lock(61374, hashtext(p_user::text));
  for over in select r.order_id, r.used - r.points excess from naturecare_private.supervisor_point_rows(p_user) r
      where r.used > r.points order by r.earned_at, r.order_id loop
    v_excess := over.excess;
    for u in select x.claim_id, x.points from naturecare_private.supervisor_point_uses x
        join naturecare_private.marketer_reward_claims c on c.id = x.claim_id
        where x.order_id = over.order_id and x.released_at is null order by c.created_at desc, x.claim_id loop
      exit when v_excess = 0;
      v_take := least(v_excess, u.points);
      v_moved := 0;
      for spare in select r.order_id, r.points - r.used remaining from naturecare_private.supervisor_point_rows(p_user) r
          where r.state in ('active', 'partly_returned') and r.points > r.used and r.order_id <> over.order_id
          order by r.expires_at nulls last, r.earned_at, r.order_id loop
        exit when v_moved = v_take;
        v_step := least(v_take - v_moved, spare.remaining);
        insert into naturecare_private.supervisor_point_uses(claim_id, order_id, points) values (u.claim_id, spare.order_id, v_step)
        on conflict (claim_id, order_id) do update set points = naturecare_private.supervisor_point_uses.points + excluded.points;
        v_moved := v_moved + v_step;
      end loop;
      exit when v_moved = 0;
      if v_moved = u.points then
        delete from naturecare_private.supervisor_point_uses where claim_id = u.claim_id and order_id = over.order_id;
      else
        update naturecare_private.supervisor_point_uses set points = points - v_moved where claim_id = u.claim_id and order_id = over.order_id;
      end if;
      v_excess := v_excess - v_moved;
      exit when v_moved < v_take;
    end loop;
  end loop;
end $$;
revoke all on function naturecare_private.supervisor_point_settle(uuid) from public, anon, authenticated;

-- Settled when a sale of hers is delivered (new points), comes back whole or in part, or is exchanged.
create function naturecare_private.supervisor_point_settle_term() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform naturecare_private.supervisor_point_settle(new.user_id);
  return null;
end $$;
revoke all on function naturecare_private.supervisor_point_settle_term() from public, anon, authenticated;
create trigger supervisor_point_settle_term after insert on naturecare_private.supervisor_point_terms
  for each row execute function naturecare_private.supervisor_point_settle_term();

create function naturecare_private.supervisor_point_settle_order() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_user uuid; v_order uuid;
begin
  if tg_table_name = 'orders' then v_order := new.id; else v_order := new.order_id; end if;
  select o.seller_auth_id into v_user from public.orders o
  where o.id = v_order and o.seller_role = 'supervisor' and o.membership_id is null;
  if v_user is not null then perform naturecare_private.supervisor_point_settle(v_user); end if;
  return null;
end $$;
revoke all on function naturecare_private.supervisor_point_settle_order() from public, anon, authenticated;
create trigger supervisor_point_settle_return after update of status on public.orders
  for each row when (new.status = 'returned' and old.status is distinct from new.status)
  execute function naturecare_private.supervisor_point_settle_order();
create trigger supervisor_point_settle_item after update of wallet_returned_qty on public.order_items
  for each row when (new.wallet_returned_qty is distinct from old.wallet_returned_qty)
  execute function naturecare_private.supervisor_point_settle_order();
create trigger supervisor_point_settle_exchange after insert on naturecare_private.exchange_receipts
  for each row execute function naturecare_private.supervisor_point_settle_order();

-- What she reviews of a reward, as one revision (review NC355-122): every term of the offer, its name, product,
-- picture, description, cost, cash, delivery and voucher terms, but not its stock, order or window, which change without
-- changing the offer. A confirmation carries the revision she saw, and any other is refused before anything is written.
create function naturecare_private.club_reward_revision(w public.marketer_rewards) returns text
language sql immutable set search_path = '' as $$
  select md5((to_jsonb(w) - array['quantity', 'sort_order', 'company_cost', 'archived_at', 'active', 'starts_at', 'ends_at'])::text)
$$;
revoke all on function naturecare_private.club_reward_revision(public.marketer_rewards) from public, anon, authenticated;

-- She redeems only while she supervises an active team, as her session reports it (review NC355-123); her balance and
-- her requests stay hers to read either way.
create function naturecare_private.points_redeem_open() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.supervisor_session() ->> 'state' = 'active', false)
$$;
revoke all on function naturecare_private.points_redeem_open() from public, anon, authenticated;

-- The supervisor of a team, or nobody.
create function naturecare_private.points_supervisor() returns uuid
language sql stable security definer set search_path = '' as $$
  select me from (select naturecare_private.sales_actor() me) s
  where me is not null and exists (select 1 from public.sales_teams where supervisor_auth_id = s.me)
$$;

-- Her points, her level, the club rewards, her requests and her own sales that earned the points, newest first, paged
-- on (created_at, id).
create function public.supervisor_points(p_before timestamptz default null, p_before_id uuid default null,
  p_limit integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := naturecare_private.points_supervisor(); v_days integer; v_validity integer; v_since timestamptz;
  b record;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  select coalesce(level_days, 30), validity_days into v_days, v_validity from public.marketer_programme_settings where id;
  v_days := coalesce(v_days, 30);
  v_since := now() - make_interval(days => v_days);
  select * into b from naturecare_private.supervisor_point_balance(me);
  return (select jsonb_build_object(
      'available', b.available, 'used', b.used, 'debt', b.debt, 'expiring', b.expiring, 'next_expiry', b.next_expiry,
      'expected', coalesce(sum(r.points) filter (where r.state = 'waiting'), 0),
      'level_points', coalesce(sum(r.points) filter (where r.status = 'delivered' and r.earned_at >= v_since), 0),
      'level_days', v_days, 'validity_days', v_validity, 'redeem', naturecare_private.points_redeem_open(), 'count', count(*),
      'tiers', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'threshold', t.threshold)
        order by t.threshold, t.id), '[]'::jsonb) from public.marketer_club_tiers t),
      'rewards', (select coalesce(jsonb_agg((to_jsonb(w) - 'company_cost' - 'archived_at')
          || jsonb_build_object('eligible', w.kind in ('cash', 'product', 'gift'), 'revision', naturecare_private.club_reward_revision(w)) order by w.sort_order, w.points, w.id), '[]'::jsonb)
        from public.marketer_rewards w where w.active and w.archived_at is null
          and (w.starts_at is null or w.starts_at <= now()) and (w.ends_at is null or w.ends_at > now())),
      'claims', (select coalesce(jsonb_agg((to_jsonb(c) - 'member_id' - 'leader_auth_id')
          || (naturecare_private.club_fulfilment_public(f) - 'claim_id') order by c.created_at desc, c.id desc), '[]'::jsonb)
        from (select * from naturecare_private.marketer_reward_claims where leader_auth_id = me
          order by created_at desc, id desc limit 50) c
        join naturecare_private.marketer_reward_fulfilment f on f.claim_id = c.id),
      'rows', coalesce((select jsonb_agg(jsonb_build_object('order_id', x.order_id, 'order_no', x.order_no, 'status', x.status,
          'created_at', x.created_at, 'delivered_at', x.delivered_at, 'earned', x.earned, 'returned', x.returned,
          'exchanged', x.exchanged, 'points', x.points, 'used', x.used, 'expires_at', x.expires_at, 'state', x.state)
          order by x.created_at desc, x.order_id desc)
        from (select * from naturecare_private.supervisor_point_rows(me) p
          where p_before is null or p.created_at < p_before or (p.created_at = p_before and p_before_id is not null and p.order_id < p_before_id)
          order by p.created_at desc, p.order_id desc limit least(greatest(coalesce(p_limit, 30), 1), 100)) x), '[]'::jsonb))
    from naturecare_private.supervisor_point_rows(me) r);
end $$;

-- 4. The claim snapshot names her when the claim is hers.
create or replace function naturecare_private.club_claim_snapshot() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r public.marketer_rewards; m public.marketer_memberships; v naturecare_private.reward_vouchers; p public.products;
  v_name text; v_phone text;
begin
  select * into m from public.marketer_memberships where id = new.member_id;
  v_name := coalesce(m.name, naturecare_private.person_name(new.leader_auth_id), '');
  v_phone := coalesce(m.phone, (select phone from naturecare_private.staff_accounts where user_id = new.leader_auth_id), '');
  if new.wheel_voucher_id is not null then
    select * into strict v from naturecare_private.reward_vouchers where id = new.wheel_voucher_id and member_id = new.member_id and kind = 'product_delivery';
    select * into strict p from public.products where id = (v.terms ->> 'product_id')::uuid;
    insert into naturecare_private.marketer_reward_fulfilment(claim_id, stage, product_id, recipient_name, phone, company_cost, terms, reward_units, events)
    values (new.id, 'pending', p.id, v_name, v_phone, p.cost * (v.terms ->> 'units')::integer, 'المنتج والتوصيل مجاناً دون مشتريات؛ التحصيل صفر',
      (v.terms ->> 'units')::integer, jsonb_build_array(jsonb_build_object('stage', 'pending', 'at', now())));
  else
    select * into r from public.marketer_rewards where id = new.reward_id;
    insert into naturecare_private.marketer_reward_fulfilment(claim_id, stage, product_id, recipient_name, phone, image_url, description, cash,
      company_cost, delivery_method, terms, events)
    values (new.id, new.state, r.product_id, v_name, v_phone, r.image_url, r.description, r.cash, r.company_cost, r.delivery_method, r.terms,
      jsonb_build_array(jsonb_build_object('stage', new.state, 'at', now())));
  end if;
  return null;
end $$;

-- 5. Notices: a marketer notice needs a membership, so the club paths skip it for her claim, and she hears of every
-- change of her request in her own notices instead.
create function naturecare_private.marketer_notice_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.member_id is null then return null; end if;
  return new;
end $$;
revoke all on function naturecare_private.marketer_notice_owner() from public, anon, authenticated;
create trigger marketer_notice_owner before insert on naturecare_private.marketer_notices
  for each row execute function naturecare_private.marketer_notice_owner();

create function naturecare_private.leader_reward_stage() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c naturecare_private.marketer_reward_claims;
begin
  if new.stage is not distinct from old.stage then return null; end if;
  select * into c from naturecare_private.marketer_reward_claims where id = new.claim_id;
  if c.leader_auth_id is null then return null; end if;
  perform naturecare_private.leader_notify(c.leader_auth_id, 'club_reward', 'تحديث جائزتكِ #' || new.request_no,
    c.reward_name || ' · ' || case new.stage when 'preparing' then 'قيد التجهيز' when 'with_captain' then 'مع الكابتن'
      when 'fulfilled' then 'تم الاستلام' when 'rejected' then 'أُلغي الطلب وعادت نقاطه' else new.stage end,
    null, c.id, null, 'club-reward:' || c.id || ':' || new.stage);
  return null;
end $$;
revoke all on function naturecare_private.leader_reward_stage() from public, anon, authenticated;
create trigger leader_reward_stage after update of stage on naturecare_private.marketer_reward_fulfilment
  for each row execute function naturecare_private.leader_reward_stage();

-- 6. A refused or cancelled request of hers gives back her points and the piece, by the same decision paths.
alter function public.admin_marketer_reward_decision_before_club(uuid, boolean, text) rename to admin_marketer_reward_decision_before_leader;
alter function public.admin_marketer_reward_decision_before_leader(uuid, boolean, text) set schema naturecare_private;
revoke all on function naturecare_private.admin_marketer_reward_decision_before_leader(uuid, boolean, text) from public, anon, authenticated;
create function public.admin_marketer_reward_decision_before_club(p_claim uuid, p_accept boolean, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare c naturecare_private.marketer_reward_claims;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  select * into c from naturecare_private.marketer_reward_claims where id = p_claim;
  if not found or c.leader_auth_id is null then
    perform naturecare_private.admin_marketer_reward_decision_before_leader(p_claim, p_accept, p_note);
    return;
  end if;
  if p_accept is null or char_length(coalesce(p_note, '')) > 300 then raise exception 'راجعي قرار الجائزة'; end if;
  perform pg_advisory_xact_lock(61374, hashtext(c.leader_auth_id::text));
  select * into c from naturecare_private.marketer_reward_claims where id = p_claim for update;
  if c.state <> 'pending' then return; end if;
  if not p_accept then
    update naturecare_private.supervisor_point_uses set released_at = now() where claim_id = c.id and released_at is null;
    update public.marketer_rewards set quantity = quantity + 1 where id = c.reward_id;
    -- The points given back pay any debt at once, under the same lock, before they can end unused (review NC355-121).
    perform naturecare_private.supervisor_point_settle(c.leader_auth_id);
  end if;
  update naturecare_private.marketer_reward_claims set state = case when p_accept then 'fulfilled' else 'rejected' end,
    decided_at = now(), note = nullif(btrim(p_note), '') where id = c.id;
end $$;
revoke all on function public.admin_marketer_reward_decision_before_club(uuid, boolean, text) from public, anon, authenticated;

-- 7. The administration lists her requests with the others, named as the supervisor.
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.admin_marketer_programme_before_vouchers()'::regprocedure);
  n := replace(d, 'f.claim_id=c.id join public.marketer_memberships m on m.id=c.member_id',
    'f.claim_id=c.id left join public.marketer_memberships m on m.id=c.member_id');
  n := replace(n, 'jsonb_build_object(''marketer'',m.name,''product'',p.name,''captain'',cap.name)',
    'jsonb_build_object(''marketer'',coalesce(m.name,naturecare_private.person_name(c.leader_auth_id)||'' · مشرفة''),''leader'',c.leader_auth_id is not null,''product'',p.name,''captain'',cap.name)');
  if position('left join public.marketer_memberships m on m.id=c.member_id' in n) = 0 or position('''leader'',c.leader_auth_id' in n) = 0 then
    raise exception 'admin claims list not found';
  end if;
  execute n;
end $$;

-- 8. Where a product reward can reach her, and redeeming.
create function public.supervisor_reward_delivery_context() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if naturecare_private.points_supervisor() is null then raise exception 'غير مسموح'; end if;
  return jsonb_build_object('provinces', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.name)
      from public.delivery_provinces p where p.active), '[]'),
    'areas', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'province_id', a.province_id, 'name', a.name) order by a.name)
      from public.delivery_areas a join public.delivery_provinces p on p.id = a.province_id and p.active
      join public.captains c on c.id = a.captain_id and c.active join public.warehouses w on w.id = c.warehouse_id
      where a.active and a.fulfillment_mode = 'delivery'), '[]'));
end $$;

create function public.supervisor_club_redeem(p_claim uuid, p_reward uuid, p_expected integer, p_recipient jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := naturecare_private.points_supervisor(); r public.marketer_rewards; c naturecare_private.marketer_reward_claims;
  v_recipient jsonb := coalesce(p_recipient, '{}'::jsonb); v_available bigint; v_needed bigint; v_used bigint; lot record;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  if p_claim is null or p_reward is null then raise exception 'مرجع استبدال غير صالح'; end if;
  -- A recipient number in Arabic-Indic or Eastern Arabic-Indic digits is the same number (review NC355-124).
  if jsonb_typeof(v_recipient -> 'phone') = 'string' then
    v_recipient := jsonb_set(v_recipient, '{phone}', to_jsonb(translate(v_recipient ->> 'phone', '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789')));
  end if;
  perform pg_advisory_xact_lock(61372, hashtext(me::text));
  perform pg_advisory_xact_lock(61374, hashtext(me::text));
  select * into c from naturecare_private.marketer_reward_claims where id = p_claim;
  if found then
    if c.leader_auth_id is distinct from me or c.reward_id is distinct from p_reward then raise exception 'مرجع استبدال غير صالح'; end if;
    return public.supervisor_points();
  end if;
  if not naturecare_private.points_redeem_open() then
    raise exception 'الاستبدال متاح ما دمتِ تشرفين على فريق فعّال';
  end if;
  select * into r from public.marketer_rewards where id = p_reward for update;
  if not found or not r.active or r.archived_at is not null or r.quantity <= 0 or r.starts_at > now() or r.ends_at <= now() then
    raise exception 'العرض غير متاح حالياً';
  end if;
  if r.kind not in ('cash', 'product', 'gift') then raise exception 'قسائم المتجر غير متاحة لحساب المشرفة'; end if;
  if r.points is distinct from p_expected then raise exception 'تغيّرت تكلفة العرض؛ راجعي النقاط من جديد'; end if;
  if v_recipient ->> 'expected_revision' is distinct from naturecare_private.club_reward_revision(r) then
    raise exception 'تغيّر العرض بعد أن فتحتِه؛ راجعيه ثم أكّدي من جديد';
  end if;
  if (v_recipient ? 'expected_cash' and (v_recipient ->> 'expected_cash')::numeric is distinct from r.cash)
    or (v_recipient ? 'expected_terms' and v_recipient ->> 'expected_terms' is distinct from r.terms)
    or (v_recipient ? 'expected_delivery' and v_recipient ->> 'expected_delivery' is distinct from r.delivery_method) then
    raise exception 'تغيّرت شروط الجائزة؛ راجعيها مجدداً';
  end if;
  if r.kind <> 'cash' then perform naturecare_private.club_validate_recipient(v_recipient); end if;
  perform naturecare_private.supervisor_point_settle(me);
  select b.available into v_available from naturecare_private.supervisor_point_balance(me) b;
  if v_available < r.points then raise exception 'النقاط المتاحة لا تكفي'; end if;
  insert into naturecare_private.marketer_reward_claims(id, member_id, leader_auth_id, reward_id, reward_name, kind, cost, state, decided_at)
  values (p_claim, null, me, r.id, r.name, r.kind, r.points, case when r.kind = 'cash' then 'fulfilled' else 'pending' end,
    case when r.kind = 'cash' then now() end);
  v_needed := r.points;
  for lot in select x.order_id, x.points - x.used remaining from naturecare_private.supervisor_point_rows(me) x
      where x.state in ('active', 'partly_returned') and x.points > x.used
      order by x.expires_at nulls last, x.earned_at, x.order_id loop
    v_used := least(v_needed, lot.remaining);
    insert into naturecare_private.supervisor_point_uses(claim_id, order_id, points) values (p_claim, lot.order_id, v_used);
    v_needed := v_needed - v_used;
    exit when v_needed = 0;
  end loop;
  if v_needed > 0 then raise exception 'النقاط المتاحة لا تكفي'; end if;
  update public.marketer_rewards set quantity = quantity - 1 where id = r.id;
  if r.kind = 'cash' then
    perform naturecare_private.ledger_add(me, 'supervisor', 'admin_reward', r.cash, null, null, 'استبدال نقاط · ' || r.name, me,
      'supervisor-redemption:' || p_claim);
    perform naturecare_private.leader_notify(me, 'club_reward', 'استبدال النقاط', 'أُضيف مبلغ الجائزة إلى رصيدكِ: ' || r.name,
      null, p_claim, null, 'club-reward:' || p_claim || ':created');
  else
    update naturecare_private.marketer_reward_fulfilment set recipient_name = btrim(v_recipient ->> 'name'), phone = v_recipient ->> 'phone',
      address = btrim(v_recipient ->> 'address') where claim_id = p_claim;
    if r.kind = 'product' then
      perform naturecare_private.route_reward_delivery(p_claim, v_recipient);
    else
      perform naturecare_private.leader_notify(me, 'club_reward', 'استبدال النقاط', 'سُجّل طلب الجائزة للمتابعة: ' || r.name,
        null, p_claim, null, 'club-reward:' || p_claim || ':created');
    end if;
  end if;
  return public.supervisor_points();
end $$;

revoke all on function naturecare_private.supervisor_point_rows(uuid) from public, anon, authenticated;
revoke all on function naturecare_private.supervisor_point_balance(uuid) from public, anon, authenticated;
revoke all on function naturecare_private.points_supervisor() from public, anon, authenticated;
revoke all on function public.supervisor_points(timestamptz, uuid, integer) from public, anon;
grant execute on function public.supervisor_points(timestamptz, uuid, integer) to authenticated;
revoke all on function public.supervisor_reward_delivery_context() from public, anon;
grant execute on function public.supervisor_reward_delivery_context() to authenticated;
revoke all on function public.supervisor_club_redeem(uuid, uuid, integer, jsonb) from public, anon;
grant execute on function public.supervisor_club_redeem(uuid, uuid, integer, jsonb) to authenticated;
