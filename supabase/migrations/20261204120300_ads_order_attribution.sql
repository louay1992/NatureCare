begin;

-- A campaign code copied into the order note at creation records a candidate,
-- independent of any Meta-reported conversion. Later edits cannot set or move
-- that attribution. An Ads operator confirms it only after delivery.
create table naturecare_private.ads_order_attribution (
  order_id uuid primary key references public.orders(id) on delete cascade,
  campaign_id uuid not null references naturecare_private.ads_campaigns(id),
  recorded_at timestamptz not null default now(),
  verified_at timestamptz,
  verified_by uuid references auth.users(id),
  check ((verified_at is null) = (verified_by is null))
);
create index ads_order_attribution_campaign on naturecare_private.ads_order_attribution(campaign_id, order_id);
alter table naturecare_private.ads_order_attribution enable row level security;
revoke all on naturecare_private.ads_order_attribution from public, anon, authenticated;

create function naturecare_private.ads_capture_order_code() returns trigger
language plpgsql security definer set search_path = '' as $$
declare campaign_key uuid; markers text[];
begin
  if new.order_source <> 'marketer_app' or new.membership_id is null or new.note is null
    or not naturecare_private.ads_is_enabled() then return new; end if;
  select array_agg(distinct lower(hit[1])) into markers
  from regexp_matches(new.note,
    '\mADS-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\M', 'gi') hit;
  if coalesce(cardinality(markers), 0) <> 1 then return new; end if;
  campaign_key := markers[1]::uuid;
  insert into naturecare_private.ads_order_attribution(order_id, campaign_id)
  select new.id, c.id
  from naturecare_private.ads_campaigns c
  join public.marketer_memberships m on m.id = new.membership_id and m.auth_user_id = c.owner_id
  where c.id = campaign_key and c.meta_campaign_id is not null
    and c.status in ('active','pause_requested')
  on conflict (order_id) do nothing;
  return new;
end $$;
revoke all on function naturecare_private.ads_capture_order_code() from public, anon, authenticated;
create trigger ads_capture_order_code after insert on public.orders
  for each row when (new.note is not null and new.order_source = 'marketer_app')
  execute function naturecare_private.ads_capture_order_code();

create function public.ads_link_delivered_order(p_campaign uuid, p_order_no bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linked_order uuid; actor uuid := public.current_business_auth_id();
begin
  if not naturecare_private.ads_can_operate() then raise exception 'غير مسموح'; end if;
  select o.id into linked_order
  from public.orders o
  join naturecare_private.ads_order_attribution a on a.order_id = o.id and a.campaign_id = p_campaign
  where o.order_no = p_order_no and o.status = 'delivered'
  for update of o, a;
  if not found then
    raise exception 'الطلب غير مسلّم أو لم يُسجَّل برمز هذه الحملة عند إنشائه';
  end if;
  update naturecare_private.ads_order_attribution
    set verified_at = now(), verified_by = actor
    where order_id = linked_order and verified_at is null;
  return public.ads_admin_workspace() || jsonb_build_object('selected_id', p_campaign);
end $$;
revoke all on function public.ads_link_delivered_order(uuid, bigint) from public, anon;
grant execute on function public.ads_link_delivered_order(uuid, bigint) to authenticated;

-- The underlying snapshot and receipts remain unchanged. A subsequent return
-- is reflected immediately because only currently delivered orders count.
alter function naturecare_private.ads_campaign_json(uuid) rename to ads_campaign_json_before_attribution;
create function naturecare_private.ads_campaign_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.ads_campaign_json_before_attribution(c.id) || jsonb_build_object(
    'tracking_code', case when c.meta_campaign_id is not null then 'ADS-' || upper(c.id::text) end,
    'delivered_orders', case when counts.n > 0 then counts.n end,
    'cost_per_delivered_order', case when counts.n > 0 and r.total is not null
      then round(r.total / counts.n, 2) end
  )
  from naturecare_private.ads_campaigns c
  left join naturecare_private.ads_receipts r on r.campaign_id = c.id
  cross join lateral (
    select count(*) as n
    from naturecare_private.ads_order_attribution a
    join public.orders o on o.id = a.order_id and o.status = 'delivered'
    where a.campaign_id = c.id and a.verified_at is not null
  ) counts
  where c.id = p_id
$$;
revoke all on function naturecare_private.ads_campaign_json(uuid) from public, anon, authenticated;

notify pgrst, 'reload schema';
commit;
