-- Company goals share the published target, metric, delivery window, product
-- options, collections, offer exclusions and contribution threshold. A supervisor
-- enters with the sales she made personally on her current primary team, even
-- for team_orders. No team-challenge enrolment or membership is created.
begin;
set local lock_timeout = '5s';

-- Preserve the existing grace period for goals open at rollout and later
-- goals. A previously ended competition never acquires new participants just
-- because the app was installed. Keep the start fixed across app upgrades.
create table naturecare_private.supervisor_goal_rollout (
  singleton boolean primary key default true check(singleton),
  activated_at timestamptz not null default now()
);
alter table naturecare_private.supervisor_goal_rollout enable row level security;
revoke all on naturecare_private.supervisor_goal_rollout from public, anon, authenticated, service_role;
insert into naturecare_private.supervisor_goal_rollout default values;

-- Accept a whole goal row so the admin simulator can measure an unsaved draft
-- against its historical window without publishing anything. The caller chooses
-- the display, issue or redemption deadline. A later voucher redemption must
-- still re-evaluate the original sales window after returns and exchanges.
create function naturecare_private.supervisor_goal_metric_progress(g public.marketer_sales_goals, p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  team uuid;
  n bigint;
  personal bigint;
  previous bigint;
begin
  if g.target is null or not naturecare_private.supervisor_storefront_enabled(p_user) then return null; end if;
  team:=(naturecare_private.my_primary_team(p_user)).id;
  if team is null or (g.team_id is not null and g.team_id<>team) then return null; end if;

  -- The native goal metric counts delivered orders in [starts_at, ends_at).
  -- Each option is its own actual product ID. The exchange view removes the
  -- replaced quantity and supplies the effective SKU, offer and points.
  with own as not materialized (
    select o.id,o.customer_phone,o.delivered_at
    from public.orders o
    where o.seller_auth_id=p_user and o.origin_team_id=team and o.status='delivered'
      and o.seller_role='supervisor' and o.order_source='marketer_app' and o.membership_id is null
  ), eligible as (
    select o.id,o.customer_phone,o.delivered_at,i.product_id,
      i.qty-i.wallet_returned_qty qty,i.marketer_points
    from own o join naturecare_private.exchange_sale_lines i on i.order_id=o.id
    where o.delivered_at>=g.starts_at and o.delivered_at<g.ends_at
      and i.qty>i.wallet_returned_qty and naturecare_private.offer_counts(i.offer)
      and (g.product_id is null or i.product_id=g.product_id)
      and (g.collection_id is null or exists(select 1 from public.product_collection_items x
        where x.collection_id=g.collection_id and x.product_id=i.product_id))
  )
  select case g.metric
    when 'units' then coalesce(sum(qty),0)
    when 'variety' then count(distinct product_id)
    when 'points' then coalesce(sum(qty::bigint*marketer_points),0)
    when 'repeat' then count(distinct id) filter(where exists(
      select 1 from own old
      where old.delivered_at<eligible.delivered_at
        and regexp_replace(old.customer_phone,'[^0-9]','','g')=regexp_replace(eligible.customer_phone,'[^0-9]','','g')
        and length(regexp_replace(old.customer_phone,'[^0-9]','','g'))>=8
        and exists(select 1 from naturecare_private.exchange_sale_lines l
          where l.order_id=old.id and l.qty>l.wallet_returned_qty)))
    else count(distinct id) end,
    count(distinct id),
    case when g.metric='improvement' then (
      select count(*) from own old
      where old.delivered_at>=g.starts_at-(g.ends_at-g.starts_at) and old.delivered_at<g.starts_at
        and exists(select 1 from naturecare_private.exchange_sale_lines l
          where l.order_id=old.id and l.qty>l.wallet_returned_qty))
    else 0 end
  into n,personal,previous from eligible;

  return jsonb_build_object('progress',greatest(0,n-previous),'contribution',personal,
    'eligible',g.metric<>'team_orders' or personal>=g.minimum_contribution);
end $$;

create function naturecare_private.supervisor_goal_progress(p_goal uuid, p_user uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select naturecare_private.supervisor_goal_metric_progress(g,p_user)
  from public.marketer_sales_goals g where g.id=p_goal
    and g.ends_at>(select activated_at from naturecare_private.supervisor_goal_rollout)
$$;

create function naturecare_private.supervisor_goal_qualified(p_goal uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  with measured as materialized (
    select g.target,naturecare_private.supervisor_goal_metric_progress(g,p_user) p
    from public.marketer_sales_goals g where g.id=p_goal
      and g.ends_at>(select activated_at from naturecare_private.supervisor_goal_rollout)
  )
  select coalesce((select (p->>'eligible')::boolean and (p->>'progress')::bigint>=target from measured),false)
$$;

revoke all on function naturecare_private.supervisor_goal_metric_progress(public.marketer_sales_goals,uuid),
  naturecare_private.supervisor_goal_progress(uuid,uuid),
  naturecare_private.supervisor_goal_qualified(uuid,uuid) from public, anon, authenticated, service_role;
commit;
