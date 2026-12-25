-- «استخدمي هذا القالب للمنتجات الجديدة» (owner's brief, 25 December 2026): off for everyone until a seller turns it on, and
-- only for her own customers' prices, never a team's.
--
-- - A product is new once: at its first publication (products.published_at, stamped once), if it is a product of its own.
--   Stock that returns, a new price, a hide and a show, an import that updates it, an option added to it or a sachet of an
--   old box are not new products. The trigger writes one row for the product, never one per seller.
-- - It is available when sellers can see it. The console adds the options right after the product, so it is priced ten
--   minutes later, with the options it has then.
-- - The work goes by team: all the marketers of a team pay the same price, so one read of her team's catalogue for those
--   products prices every member who turned it on; a supervisor who sells reads her own. Each team is one transaction with
--   its results, so a stopped run goes on where it stopped and a second run finds nothing to do.
-- - The rates are those of her template when the product became available. A saved profit, even 0, is never replaced. A rate
--   above a piece's ceiling is no guess: no price, and the reason for her.
-- - The scheduled job is not turned on here: the owner calls naturecare_private.seller_auto_job_schedule(). Without it, a
--   seller's own visit prices what is due for her.
-- Rollback: docs/verification/20261225233000-rollback.sql.
set local lock_timeout = '5s';

create table naturecare_private.new_products (
  product_id uuid primary key references public.products(id) on delete cascade,
  published_at timestamptz not null,
  available_at timestamptz,
  finished_at timestamptz
);
create index new_products_open on naturecare_private.new_products(available_at) where finished_at is null;

create table naturecare_private.seller_auto_pricing (
  actor uuid primary key references auth.users(id) on delete cascade,
  active boolean not null,
  template_id uuid,
  scope uuid references public.product_categories(id) on delete set null,
  activated_at timestamptz,
  stopped text,
  changed_at timestamptz not null default pg_catalog.clock_timestamp()
);
create index seller_auto_pricing_active on naturecare_private.seller_auto_pricing(activated_at) where active;
create index seller_auto_pricing_template on naturecare_private.seller_auto_pricing(template_id);
create index seller_auto_pricing_scope on naturecare_private.seller_auto_pricing(scope);

-- The rates in force since each moment: an edit is for the products that come after it.
create table naturecare_private.seller_auto_plans (
  actor uuid not null references naturecare_private.seller_auto_pricing(actor) on delete cascade,
  from_at timestamptz not null default pg_catalog.clock_timestamp(),
  template_version integer not null,
  limits jsonb not null,
  tier_values jsonb not null,
  primary key (actor, from_at)
);

create table naturecare_private.seller_auto_results (
  actor uuid not null references naturecare_private.seller_auto_pricing(actor) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  state text not null check (state in ('done', 'partial', 'skipped', 'failed', 'retry')),
  reason text,
  units integer not null default 0,
  attempts integer not null default 1,
  at timestamptz not null default pg_catalog.clock_timestamp(),
  primary key (actor, product_id)
);
create index seller_auto_results_product on naturecare_private.seller_auto_results(product_id);

alter table naturecare_private.new_products enable row level security;
alter table naturecare_private.seller_auto_pricing enable row level security;
alter table naturecare_private.seller_auto_plans enable row level security;
alter table naturecare_private.seller_auto_results enable row level security;
revoke all on naturecare_private.new_products, naturecare_private.seller_auto_pricing, naturecare_private.seller_auto_plans,
  naturecare_private.seller_auto_results from public, anon, authenticated;

create function naturecare_private.note_new_product() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into naturecare_private.new_products(product_id, published_at) values (new.id, new.published_at) on conflict do nothing;
  return null;
end $$;
revoke all on function naturecare_private.note_new_product() from public, anon, authenticated;
create trigger note_new_product_insert after insert on public.products for each row
  when (new.published_at is not null and new.family_id is null and new.pack_of is null) execute function naturecare_private.note_new_product();
create trigger note_new_product_update after update of app_published on public.products for each row
  when (old.published_at is null and new.published_at is not null and new.family_id is null and new.pack_of is null)
  execute function naturecare_private.note_new_product();

-- An edit of the template in use starts a new plan; deleting it stops the pricing and keeps every price.
create function naturecare_private.follow_auto_template() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    perform naturecare_private.seller_auto_stop(old.actor, 'deleted') from naturecare_private.seller_auto_pricing a
      where a.actor = old.actor and a.active and a.template_id = old.id;
  elsif new.version <> old.version then
    insert into naturecare_private.seller_auto_plans(actor, template_version, limits, tier_values)
      select a.actor, new.version, new.limits, new.tier_values from naturecare_private.seller_auto_pricing a
      where a.actor = new.actor and a.active and a.template_id = new.id;
  end if;
  return null;
end $$;
create trigger follow_auto_template after update or delete on naturecare_private.seller_pricing_templates
  for each row execute function naturecare_private.follow_auto_template();

-- Stops it, with a word for each product that was still waiting: it will not be priced behind her back later.
create function naturecare_private.seller_auto_stop(p_actor uuid, p_reason text) returns void
language plpgsql set search_path = '' as $$
begin
  -- A run in the middle of this seller ends first: what it priced is priced, and what it did not is said here.
  perform 1 from naturecare_private.seller_auto_pricing a where a.actor = p_actor for update;
  insert into naturecare_private.seller_auto_results(actor, product_id, state, reason)
    select a.actor, e.product_id, 'skipped', p_reason from naturecare_private.seller_auto_pricing a
    join naturecare_private.new_products e on e.finished_at is null and e.available_at >= a.activated_at where a.actor = p_actor and a.active
    on conflict do nothing;
  update naturecare_private.seller_auto_pricing set active = false, stopped = p_reason, changed_at = pg_catalog.clock_timestamp() where actor = p_actor and active;
end $$;

-- The category she chose is deleted: its pricing stops. It never widens to the whole catalogue.
create function naturecare_private.seller_auto_scope_gone() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform naturecare_private.seller_auto_stop(a.actor, 'scope') from naturecare_private.seller_auto_pricing a where a.scope = old.id and a.active;
  return old;
end $$;
create trigger seller_auto_scope_gone before delete on public.product_categories
  for each row execute function naturecare_private.seller_auto_scope_gone();

-- Who still waits for which product: turned on before the product became available, with no final result.
create function naturecare_private.seller_auto_pending(p_actor uuid default null, p_team uuid default null)
returns table (actor uuid, member uuid, team uuid, product_id uuid, available_at timestamptz)
language sql stable set search_path = '' as $$
  select a.actor, m.id, m.team_id, e.product_id, e.available_at
  from naturecare_private.new_products e
  join public.products p on p.id = e.product_id
  join naturecare_private.seller_auto_pricing a on a.active and a.activated_at <= e.available_at and (a.scope is null or a.scope = p.category_id)
  -- She sells for a team by the same conditions as member_id(): a stopped account or team is never read as, nor priced for.
  left join lateral (select x.id, x.team_id from public.marketer_memberships x join public.sales_teams g on g.id = x.team_id and g.active
    join public.marketers k on k.id = x.marketer_id and k.active where x.auth_user_id = a.actor and x.status = 'approved' order by x.id limit 1) m on true
  left join naturecare_private.seller_auto_results r on r.actor = a.actor and r.product_id = e.product_id
  where e.finished_at is null and e.available_at <= pg_catalog.now() - interval '10 minutes' and (p_actor is null or a.actor = p_actor)
    and (p_team is null or (m.team_id = p_team and a.actor in (select t.auth_user_id from public.marketer_memberships t where t.team_id = p_team and t.status = 'approved')))
    and (r.actor is null or (r.state = 'retry' and r.at < pg_catalog.now() - interval '5 minutes'))
$$;

-- A new product is available from the moment sellers can see it, not from the switch alone.
create function naturecare_private.seller_auto_note_available() returns void
language sql set search_path = '' as $$
  update naturecare_private.new_products e
  set available_at = case when e.published_at > pg_catalog.now() - interval '5 minutes' then e.published_at else pg_catalog.now() end
  from public.products p join public.product_categories c on c.id = p.category_id and c.active
  where p.id = e.product_id and e.available_at is null and e.finished_at is null
    and p.active and p.app_published and p.archived_at is null and p.marketer_profit_cap is not null and p.price > 0
$$;

-- Prices what waits for one audience: the marketers of a team, or one supervisor who sells. `p_actor`: that seller alone.
create function naturecare_private.seller_auto_price(p_team uuid, p_actor uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare work jsonb; ids uuid[]; viewer uuid; prices jsonb; done integer;
begin
  -- The job has no session, so a restore, which ends the sessions older than it, does not end the job: it says it is of
  -- now, for this transaction and without a user. A seller's own visit keeps her session as it is.
  if coalesce(pg_catalog.current_setting('request.jwt.claims', true), '') = '' then
    perform pg_catalog.set_config('request.jwt.claims', pg_catalog.jsonb_build_object('iat', extract(epoch from pg_catalog.clock_timestamp()))::text, true);
  end if;
  -- Closed for maintenance or a subscription that ended: nothing is priced and nothing is given up. It all waits.
  if not (public.subscription_is_current() and public.owner_runtime_available()) then return 0; end if;
  -- Every other price of these sellers waits for this run, and this run for theirs: the same lock as an apply, an undo or
  -- a batch, then their switches. What waits is read after both, so a switch turned off a moment ago is off.
  perform pg_catalog.pg_advisory_xact_lock(61474, k.key) from (select distinct pg_catalog.hashtext(w.actor::text) key
    from naturecare_private.seller_auto_pending(p_actor, p_team) w where w.team is not distinct from p_team order by 1) k;
  perform 1 from naturecare_private.seller_auto_pricing a where a.actor in (select w.actor from naturecare_private.seller_auto_pending(p_actor, p_team) w
    where w.team is not distinct from p_team) order by a.actor for update;
  -- One hundred products at most each time; the next run takes the rest.
  select pg_catalog.array_agg(product_id) into ids from (select distinct w.product_id from naturecare_private.seller_auto_pending(p_actor, p_team) w
    where w.team is not distinct from p_team order by 1 limit 100) x;
  if ids is null then return 0; end if;
  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('actor', w.actor, 'member', w.member, 'product', w.product_id, 'at', w.available_at)), min(w.member::text)::uuid
    into work, viewer from naturecare_private.seller_auto_pending(p_actor, p_team) w where w.team is not distinct from p_team and w.product_id = any(ids);

  -- The audience's own catalogue, named for this transaction only, as every read on a seller's behalf.
  delete from naturecare_private.store_views where xact = pg_catalog.pg_current_xact_id();
  insert into naturecare_private.store_views(xact, member, supervisor)
    values (pg_catalog.pg_current_xact_id(), viewer, case when viewer is null then p_actor end);
  if viewer is not null and naturecare_private.member_id() is distinct from viewer then raise exception 'viewer'; end if;
  if viewer is null and naturecare_private.supervisor_storefront_user() is null then
    delete from naturecare_private.store_views where xact = pg_catalog.pg_current_xact_id();
    insert into naturecare_private.seller_auto_results as r (actor, product_id, state, reason)
      select w.actor, w.product, 'skipped', 'account' from pg_catalog.jsonb_to_recordset(work) w(actor uuid, product uuid)
      on conflict (actor, product_id) do update set state = excluded.state, reason = excluded.reason, at = excluded.at where r.state = 'retry';
    return pg_catalog.jsonb_array_length(work);
  end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('product', c ->> 'id', 'sku', s ->> 'id', 'price', s -> 'price', 'cap', s -> 'max_profit',
      'offer', s ->> 'offer' is not null or c ->> 'offer' is not null)), '[]'::jsonb) into prices
    from pg_catalog.jsonb_array_elements(naturecare_private.seller_catalog_of(ids) -> 'products') c
    cross join lateral pg_catalog.jsonb_array_elements(coalesce(c -> 'options', pg_catalog.jsonb_build_array(c))) s
    where c ->> 'id' = any(ids::text[]);
  delete from naturecare_private.store_views where xact = pg_catalog.pg_current_xact_id();

  with wanted as materialized (
    select w.actor, w.member, w.product, u.sku, u.price, u.cap, coalesce(u.offer, false) offer, g.rate,
      case when u.sku is null then 'unavailable' when u.offer then 'offer' when not (u.price > 0) or u.cap is null then 'unavailable'
        when g.rate is null then 'template' when g.rate > trunc(100 * u.cap / u.price, 2) then 'limit' end reason,
      least(naturecare_private.rate_gain(u.price, g.rate), case when u.price = trunc(u.price) then floor(u.cap) else u.cap end) gain
    from pg_catalog.jsonb_to_recordset(work) w(actor uuid, member uuid, product uuid, at timestamptz)
    left join pg_catalog.jsonb_to_recordset(prices) u(product uuid, sku uuid, price numeric, cap numeric, offer boolean) on u.product = w.product
    left join lateral (select l.limits, l.tier_values from naturecare_private.seller_auto_plans l
      where l.actor = w.actor and l.from_at <= w.at order by l.from_at desc limit 1) l on true
    left join lateral (select (l.tier_values ->> count(*)::integer)::numeric rate from pg_catalog.jsonb_array_elements_text(l.limits) e where u.price > e::numeric) g on true
  ), member_rows as (
    insert into naturecare_private.marketer_saved_profits(membership_id, product_id, amount, saved_base)
      select member, sku, gain, price from wanted where reason is null and member is not null order by member, sku
      on conflict do nothing returning membership_id owner, product_id
  ), own_rows as (
    insert into naturecare_private.supervisor_saved_profits(user_id, product_id, amount, saved_base)
      select actor, sku, gain, price from wanted where reason is null and member is null order by actor, sku
      on conflict do nothing returning user_id owner, product_id
  ), summed as (
    select w.actor, w.product, count(x.owner)::integer units, count(*) filter (where w.reason is null and x.owner is null) kept, min(w.reason) reason
    from wanted w left join (select * from member_rows union all select * from own_rows) x on x.product_id = w.sku and x.owner = coalesce(w.member, w.actor)
    group by w.actor, w.product
  )
  insert into naturecare_private.seller_auto_results as r (actor, product_id, state, reason, units)
    select actor, product, case when reason is null and units = 0 then 'skipped' when reason is null then 'done' when units > 0 then 'partial' else 'failed' end,
      case when reason is null and units = 0 then 'already' else reason end, units from summed
    on conflict (actor, product_id) do update set state = excluded.state, reason = excluded.reason, units = excluded.units,
      attempts = r.attempts + 1, at = excluded.at where r.state = 'retry';
  get diagnostics done = row_count;
  return done;
end $$;

-- One audience, whatever goes wrong in it: the others go on, and it is tried again five times before it is given up.
create function naturecare_private.seller_auto_try(p_team uuid, p_actor uuid) returns integer
language plpgsql set search_path = '' as $$
begin
  return naturecare_private.seller_auto_price(p_team, p_actor);
exception when others then
  insert into naturecare_private.seller_auto_results as r (actor, product_id, state, reason)
    select w.actor, w.product_id, 'retry', 'error' from naturecare_private.seller_auto_pending(p_actor, p_team) w where w.team is not distinct from p_team
    on conflict (actor, product_id) do update set attempts = r.attempts + 1, at = excluded.at,
      state = case when r.attempts >= 4 then 'failed' else 'retry' end where r.state = 'retry';
  return 0;
end $$;

create function naturecare_private.seller_auto_close() returns void
language sql set search_path = '' as $$
  update naturecare_private.new_products e set finished_at = pg_catalog.now()
  where e.finished_at is null and e.available_at <= pg_catalog.now() - interval '10 minutes'
    and not exists (select 1 from naturecare_private.seller_auto_pending() w where w.product_id = e.product_id)
    and not exists (select 1 from naturecare_private.seller_auto_results r where r.product_id = e.product_id and r.state = 'retry');
  -- A product that never became available in a month is no news any more.
  update naturecare_private.new_products e set finished_at = pg_catalog.now()
  where e.finished_at is null and e.available_at is null and e.published_at < pg_catalog.now() - interval '30 days';
  delete from naturecare_private.seller_auto_results r where r.at < pg_catalog.now() - interval '90 days';
  delete from naturecare_private.seller_auto_plans l where l.from_at < pg_catalog.now() - interval '60 days'
    and exists (select 1 from naturecare_private.seller_auto_plans n where n.actor = l.actor and n.from_at > l.from_at and n.from_at < pg_catalog.now() - interval '45 days');
$$;

-- The job: every minute at most `p_audiences` teams and 20 seconds, a commit after each team, and one run at a time; the
-- next minute goes on. With nothing new it reads one small index and ends.
create procedure naturecare_private.seller_auto_tick(p_audiences integer default 200)
language plpgsql as $$
declare teams uuid[]; actors uuid[]; started timestamptz := pg_catalog.clock_timestamp();
begin
  if not exists (select 1 from naturecare_private.new_products where finished_at is null) then return; end if;
  if not pg_catalog.pg_try_advisory_lock(61475, 1) then return; end if;
  begin
    perform naturecare_private.seller_auto_note_available();
  exception when others then
    perform pg_catalog.pg_advisory_unlock(61475, 1);
    raise;
  end;
  commit;
  select pg_catalog.array_agg(x.team), pg_catalog.array_agg(x.actor) into teams, actors from (
    select distinct w.team, case when w.team is null then w.actor end actor from naturecare_private.seller_auto_pending() w
    order by 1 nulls last, 2 limit greatest(p_audiences, 1)) x;
  for n in 1 .. coalesce(pg_catalog.cardinality(teams), 0) loop
    exit when pg_catalog.clock_timestamp() > started + interval '20 seconds';
    perform naturecare_private.seller_auto_try(teams[n], actors[n]);
    commit;
  end loop;
  perform naturecare_private.seller_auto_close();
  perform pg_catalog.pg_advisory_unlock(61475, 1);
end $$;

create function naturecare_private.seller_auto_job_schedule() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if pg_catalog.to_regprocedure('cron.schedule(text,text,text)') is null then raise exception 'pg_cron is not available' using errcode = '55000'; end if;
  perform cron.schedule('naturecare-seller-auto-pricing', '* * * * *', 'call naturecare_private.seller_auto_tick()');
end $$;
create function naturecare_private.seller_auto_job_unschedule() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if pg_catalog.to_regprocedure('cron.unschedule(bigint)') is null then return; end if;
  perform cron.unschedule(j.jobid) from cron.job j where j.jobname = 'naturecare-seller-auto-pricing';
end $$;

revoke all on function naturecare_private.follow_auto_template(), naturecare_private.seller_auto_scope_gone(), naturecare_private.seller_auto_stop(uuid, text), naturecare_private.seller_auto_pending(uuid, uuid),
  naturecare_private.seller_auto_note_available(), naturecare_private.seller_auto_price(uuid, uuid), naturecare_private.seller_auto_try(uuid, uuid),
  naturecare_private.seller_auto_close(), naturecare_private.seller_auto_job_schedule(), naturecare_private.seller_auto_job_unschedule()
  from public, anon, authenticated;
revoke all on procedure naturecare_private.seller_auto_tick(integer) from public, anon, authenticated;

-- What the server knows of it, for both of her devices.
create function naturecare_private.seller_auto_state(p_actor uuid) returns jsonb
language sql stable set search_path = '' as $$
  with a as (select * from naturecare_private.seller_auto_pricing where actor = p_actor),
    member as (select m.id from public.marketer_memberships m where m.auth_user_id = p_actor and m.status = 'approved' order by m.id limit 1)
  select pg_catalog.jsonb_build_object(
    'active', coalesce((select a.active from a), false),
    'template', (select pg_catalog.jsonb_build_object('id', t.id, 'version', t.version, 'name', t.name) from a join naturecare_private.seller_pricing_templates t
      on t.id = a.template_id and t.actor = p_actor where a.active),
    'scope', (select a.scope from a), 'activated_at', (select a.activated_at from a where a.active), 'stopped', (select a.stopped from a where not a.active),
    'last', (select pg_catalog.jsonb_build_object('at', max(r.at), 'count', count(*)) from naturecare_private.seller_auto_results r, a
      where r.actor = p_actor and r.state in ('done', 'partial') and r.at >= a.activated_at having count(*) > 0),
    'issues', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('product_id', x.product_id, 'name', x.name, 'reason', x.reason, 'at', x.at) order by x.at desc)
      from (select r.product_id, coalesce(p.family_name, p.name) name, r.reason, r.at from naturecare_private.seller_auto_results r join public.products p on p.id = r.product_id
        where r.actor = p_actor and r.state in ('failed', 'partial') and p.active and p.app_published
          and exists (select 1 from public.products u where (u.id = p.id or u.family_id = p.id) and u.active and u.archived_at is null
            and not exists (select 1 from naturecare_private.marketer_saved_profits s, member where s.membership_id = member.id and s.product_id = u.id)
            and not exists (select 1 from naturecare_private.supervisor_saved_profits s where s.user_id = p_actor and s.product_id = u.id
              and not exists (select 1 from member)))
        order by r.at desc limit 20) x), '[]'::jsonb),
    'pending', (select count(*) from naturecare_private.seller_auto_pending(p_actor)))
$$;
revoke all on function naturecare_private.seller_auto_state(uuid) from public, anon, authenticated;

create or replace function public.seller_pricing_desk() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := naturecare_private.sales_actor(); member_id uuid := naturecare_private.member_id(); doc jsonb := public.seller_pricing_workspace();
begin
  return doc || pg_catalog.jsonb_build_object(
    'prefs', naturecare_private.seller_prefs(member_id, naturecare_private.supervisor_storefront_user()),
    'templates', coalesce((select pg_catalog.jsonb_agg(naturecare_private.seller_template_card(t) order by t.last_used_at desc nulls last, t.created_at desc, t.id)
      from naturecare_private.seller_pricing_templates t where t.actor = me and t.kind = 'percent'), '[]'::jsonb),
    'applied', coalesce((select pg_catalog.jsonb_object_agg(a.scope, a.doc || pg_catalog.jsonb_build_object('at', a.applied_at))
      from naturecare_private.seller_applied_plans a where a.actor = me and a.member is not distinct from member_id), '{}'::jsonb),
    'auto', naturecare_private.seller_auto_state(me));
end $$;

create function public.seller_auto_pricing_set(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := naturecare_private.sales_actor(); a naturecare_private.seller_auto_pricing; t naturecare_private.seller_pricing_templates;
  scope_id uuid := (p ->> 'scope')::uuid;
begin
  if me is null or (naturecare_private.member_id() is null and naturecare_private.supervisor_storefront_user() is null) then raise exception 'يتطلب عضوية نشطة'; end if;
  if pg_catalog.jsonb_typeof(p -> 'active') is distinct from 'boolean' then raise exception 'راجعي العملية'; end if;
  perform pg_catalog.pg_advisory_xact_lock(61474, pg_catalog.hashtext(me::text));
  select * into a from naturecare_private.seller_auto_pricing where actor = me for update;
  if not (p ->> 'active')::boolean then
    perform naturecare_private.seller_auto_stop(me, 'off');
    return public.seller_pricing_desk() || '{"status":"ok"}'::jsonb;
  end if;
  select * into t from naturecare_private.seller_pricing_templates where id = (p -> 'template' ->> 'id')::uuid and actor = me and kind = 'percent';
  if t.id is null or t.version::text is distinct from p -> 'template' ->> 'version' then
    return public.seller_pricing_desk() || '{"status":"template_changed"}'::jsonb;
  end if;
  if scope_id is not null and not exists (select 1 from public.product_categories c where c.id = scope_id and c.active) then raise exception 'اختاري تصنيفاً متاحاً'; end if;
  if a.active and a.template_id = t.id and a.scope is not distinct from scope_id then return public.seller_pricing_desk() || '{"status":"ok"}'::jsonb; end if;
  if a.active and a.template_id <> t.id and (p ->> 'replace')::uuid is distinct from a.template_id then
    return public.seller_pricing_desk() || '{"status":"auto_replace"}'::jsonb;
  end if;
  -- What sellers already see is stamped before this moment, so it is not new for her even if no job ever ran.
  perform naturecare_private.seller_auto_note_available();
  if a.active then perform naturecare_private.seller_auto_stop(me, 'switched'); end if;
  insert into naturecare_private.seller_auto_pricing as x (actor, active, template_id, scope, activated_at) values (me, true, t.id, scope_id, pg_catalog.clock_timestamp())
    on conflict (actor) do update set active = true, template_id = excluded.template_id, scope = excluded.scope, activated_at = excluded.activated_at,
      stopped = null, changed_at = pg_catalog.clock_timestamp();
  insert into naturecare_private.seller_auto_plans(actor, from_at, template_version, limits, tier_values)
    select me, x.activated_at, t.version, t.limits, t.tier_values from naturecare_private.seller_auto_pricing x where x.actor = me;
  return public.seller_pricing_desk() || '{"status":"ok"}'::jsonb;
end $$;

-- Her own visit, when her screen saw something due for her: herself alone, never her team and never the catalogue.
create function public.seller_auto_run() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := naturecare_private.sales_actor(); team uuid;
begin
  if me is null or (naturecare_private.member_id() is null and naturecare_private.supervisor_storefront_user() is null) then raise exception 'يتطلب عضوية نشطة'; end if;
  if exists (select 1 from naturecare_private.seller_auto_pricing where actor = me and active) then
    perform naturecare_private.seller_auto_note_available();
    select w.team into team from naturecare_private.seller_auto_pending(me) w limit 1;
    if found then perform naturecare_private.seller_auto_try(team, me); end if;
  end if;
  return public.seller_pricing_desk();
end $$;

-- Deleting the template in use asks first: it also stops the pricing of new products.
do $patch$
declare src text := pg_catalog.pg_get_functiondef('public.seller_pricing_template(jsonb)'::regprocedure);
  marker text := $o$    else
      delete from naturecare_private.seller_pricing_templates where id = t.id;$o$;
begin
  if length(src) - length(replace(src, marker, '')) <> length(marker) then raise exception 'Unexpected definition of seller_pricing_template'; end if;
  execute replace(src, marker, $n$    elsif p -> 'stop_auto' is distinct from 'true'::jsonb and exists (select 1 from naturecare_private.seller_auto_pricing a
        where a.actor = me and a.active and a.template_id = t.id) then
      answer := '{"status":"auto_active"}'::jsonb;
    else
      delete from naturecare_private.seller_pricing_templates where id = t.id;$n$);
end $patch$;

-- Saved over another template, with her yes: the pricing of new products goes on with the one that stays, at the new rates.
do $patch$
declare src text := pg_catalog.pg_get_functiondef('naturecare_private.seller_template_write(uuid,jsonb,jsonb,jsonb)'::regprocedure);
  marker text := $o$    update naturecare_private.seller_pricing_templates set name = title, limits = p_limits, tier_values = p_values,
      version = version + 1,$o$;
begin
  if length(src) - length(replace(src, marker, '')) <> length(marker) then raise exception 'Unexpected definition of seller_template_write'; end if;
  execute replace(src, marker, $n$    update naturecare_private.seller_auto_pricing set template_id = twin.id, changed_at = pg_catalog.clock_timestamp()
      where actor = p_actor and active and template_id = t.id;
$n$ || marker);
end $patch$;

-- The batch of the installed apps takes the lock of the other pricing calls, so it and the job never wait for each other.
do $patch$
declare src text := pg_catalog.pg_get_functiondef('public.marketer_save_profits_bulk(jsonb,boolean)'::regprocedure);
  marker text := $o$  if jsonb_typeof(p_rows) is distinct from 'array' then$o$;
begin
  if length(src) - length(replace(src, marker, '')) <> length(marker) then raise exception 'Unexpected definition of marketer_save_profits_bulk'; end if;
  execute replace(src, marker, $n$  perform pg_catalog.pg_advisory_xact_lock(61474, pg_catalog.hashtext(naturecare_private.sales_actor()::text));
$n$ || marker);
end $patch$;

revoke all on function public.seller_auto_pricing_set(jsonb), public.seller_auto_run() from public, anon;
grant execute on function public.seller_auto_pricing_set(jsonb), public.seller_auto_run() to authenticated;
notify pgrst, 'reload schema';
