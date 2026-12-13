-- «طلب أنقذته» (reference 2.62; owner, 13 December 2026: option a, an in-app recognition with no extra amount).
-- A delivery order that had stalled (no answer, phone closed, or a postponement for one of those reasons) and that its
-- captain really followed up (a call result, an agreed appointment, or a follow-up he closed himself) is recorded once
-- when it is delivered. It counts in the monthly incentive as the one delivery it is; the captain sees
-- «أنقذت طلباً اليوم» once, on one of his devices. Shipping orders and the captain's own sales stay outside, as in the
-- incentive itself.
begin;
set local lock_timeout = '5s';

create table naturecare_private.incentive_saved_orders (
  order_id uuid primary key references public.orders(id) on delete cascade,
  captain_id uuid not null references public.captains(id),
  saved_at timestamptz not null default now(),
  stall text not null,
  claimed_at timestamptz, claimed_device text,
  shown_at timestamptz, shown_device text
);
create index incentive_saved_orders_captain on naturecare_private.incentive_saved_orders(captain_id, saved_at desc);
alter table naturecare_private.incentive_saved_orders enable row level security;
revoke all on naturecare_private.incentive_saved_orders from public, anon, authenticated;

-- What made the order stall before it was delivered, or null when it never stalled or was not really followed up.
create function naturecare_private.incentive_saved_reason(p_order uuid, p_captain uuid, p_before timestamptz) returns text
language sql stable security definer set search_path = '' as $$
  select s.stall from (
    select coalesce(
      (select ev.status from public.order_events ev where ev.order_id = p_order and ev.status in ('no_answer','closed','other')
         and ev.created_at <= p_before order by ev.created_at limit 1),
      (select 'postponed_' || f.reason from naturecare_private.order_followups f where f.order_id = p_order and f.kind = 'postpone'
         and f.reason in ('no_answer','unreachable','not_available') and f.created_at <= p_before order by f.created_at limit 1)) stall
  ) s
  where s.stall is not null and exists (
    select 1 from naturecare_private.order_followups f
    where f.order_id = p_order and f.captain_id = p_captain and f.created_at <= p_before
      and (f.outcome is not null or f.confirmed is true
        or (f.status = 'done' and coalesce(f.close_reason, '') not like 'order%')))
$$;

create function naturecare_private.incentive_saved_record() returns trigger
language plpgsql security definer set search_path = '' as $$
declare stall text;
begin
  if new.status = 'delivered' and old.status is distinct from 'delivered' and new.captain_id is not null
     and new.fulfillment_type = 'delivery' and new.order_source is distinct from 'captain_sale' then
    stall := naturecare_private.incentive_saved_reason(new.id, new.captain_id, coalesce(new.delivered_at, now()));
    if stall is not null then
      insert into naturecare_private.incentive_saved_orders(order_id, captain_id, stall)
      values (new.id, new.captain_id, stall) on conflict (order_id) do nothing;
    end if;
  end if;
  return null;
end $$;
create trigger incentive_saved_record after update of status on public.orders
  for each row execute function naturecare_private.incentive_saved_record();
revoke all on function naturecare_private.incentive_saved_reason(uuid, uuid, timestamptz),
  naturecare_private.incentive_saved_record() from public, anon, authenticated;

create function naturecare_private.incentive_saved_label(p_stall text) returns text
language sql immutable set search_path = '' as $$
  select case p_stall when 'no_answer' then 'لم يرد الزبون' when 'closed' then 'هاتف الزبون مغلق'
    when 'postponed_no_answer' then 'أُجّل لأن الزبون لم يرد' when 'postponed_unreachable' then 'أُجّل لتعذّر الوصول'
    when 'postponed_not_available' then 'أُجّل لغياب الزبون' else 'تعثّر التسليم' end
$$;

-- The month's saved orders, still delivered (a return takes one out, as it takes the delivery out).
create function naturecare_private.incentive_saved_list(p_captain uuid, p_month date) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('count', count(*), 'orders', coalesce(jsonb_agg(jsonb_build_object(
      'order_id', o.id, 'order_no', o.order_no, 'delivered_at', o.delivered_at, 'stall', s.stall,
      'stall_label', naturecare_private.incentive_saved_label(s.stall)) order by o.delivered_at desc), '[]'::jsonb))
  from naturecare_private.incentive_saved_orders s join public.orders o on o.id = s.order_id
  where s.captain_id = p_captain and o.status = 'delivered'
    and o.delivered_at >= naturecare_private.day_start(p_month)
    and o.delivered_at < naturecare_private.day_start((p_month + interval '1 month')::date)
$$;

alter function public.captain_incentives(date) set schema naturecare_private;
alter function naturecare_private.captain_incentives(date) rename to captain_incentives_before_saved;
create function public.captain_incentives(p_month date default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare home jsonb := naturecare_private.captain_incentives_before_saved(p_month);
begin
  return home || jsonb_build_object('saved',
    naturecare_private.incentive_saved_list(public.my_captain_id(), (home->>'month')::date));
end $$;
-- «أنقذت طلباً اليوم»: today's saved orders not shown yet. Claiming them holds them for this device for two minutes, as
-- the tier celebration does, so two phones of the same captain do not both show it.
create function public.captain_saved_order(p_device text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cap uuid := public.my_captain_id(); dev text := left(coalesce(nullif(btrim(p_device), ''), 'device'), 80);
  since timestamptz := naturecare_private.day_start(naturecare_private.today()); rows jsonb; n integer;
begin
  if cap is null then raise sqlstate 'PT403' using message = 'حساب الكابتن غير فعال'; end if;
  if exists (select 1 from naturecare_private.incentive_saved_orders s where s.captain_id = cap and s.saved_at >= since
      and s.shown_at is null and s.claimed_at >= now() - interval '2 minutes' and s.claimed_device <> dev) then
    return null; end if;
  update naturecare_private.incentive_saved_orders s set claimed_at = now(), claimed_device = dev
    from public.orders o
    where o.id = s.order_id and o.status = 'delivered' and s.captain_id = cap and s.saved_at >= since and s.shown_at is null;
  select count(*), jsonb_agg(jsonb_build_object('order_id', o.id, 'order_no', o.order_no, 'stall', s.stall,
      'stall_label', naturecare_private.incentive_saved_label(s.stall), 'delivered_at', o.delivered_at) order by s.saved_at)
    into n, rows
    from naturecare_private.incentive_saved_orders s join public.orders o on o.id = s.order_id
    where s.captain_id = cap and s.saved_at >= since and s.shown_at is null and s.claimed_device = dev and o.status = 'delivered';
  if n = 0 then return null; end if;
  return jsonb_build_object('count', n, 'orders', rows,
    'title', case when n = 1 then 'أنقذت طلباً اليوم' when n = 2 then 'أنقذت طلبين اليوم'
      when n <= 10 then 'أنقذت ' || n || ' طلبات اليوم' else 'أنقذت ' || n || ' طلباً اليوم' end,
    'body', case when n = 1 then 'تعثّر الطلب #' || (rows->0->>'order_no') || ' (' || (rows->0->>'stall_label') || ')، فتابعته حتى سلّمته.'
      else 'تعثّرت هذه الطلبات، فتابعتها حتى سلّمتها.' end
      || ' يُحتسب كل طلب تسليماً واحداً في حافزك الشهري.',
    'month_count', (naturecare_private.incentive_saved_list(cap, naturecare_private.incentive_month(now()))->>'count')::integer);
end $$;

-- Shown on one device is shown on all of them.
create function public.captain_saved_order_seen(p_device text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cap uuid := public.my_captain_id(); n integer;
begin
  if cap is null then raise sqlstate 'PT403' using message = 'حساب الكابتن غير فعال'; end if;
  update naturecare_private.incentive_saved_orders set shown_at = now(), shown_device = left(coalesce(p_device, 'device'), 80)
    where captain_id = cap and shown_at is null;
  get diagnostics n = row_count;
  return jsonb_build_object('seen', n);
end $$;
revoke all on function public.captain_saved_order(text), public.captain_saved_order_seen(text) from public, anon;
grant execute on function public.captain_saved_order(text), public.captain_saved_order_seen(text) to authenticated;

revoke all on function naturecare_private.incentive_saved_label(text), naturecare_private.incentive_saved_list(uuid, date),
  naturecare_private.captain_incentives_before_saved(date) from public, anon, authenticated;
revoke all on function public.captain_incentives(date) from public, anon;
grant execute on function public.captain_incentives(date) to authenticated;

notify pgrst, 'reload schema';
commit;
