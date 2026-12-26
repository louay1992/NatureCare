-- Keep pins unless she explicitly confirms individual prices. Reuse the operation id, guards,
-- write transaction and the existing seller receipt, including a same-price unpin.
create or replace function public.seller_apply_plan(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  member_id uuid := naturecare_private.member_id(); me uuid := naturecare_private.supervisor_storefront_user(); actor_id uuid := naturecare_private.sales_actor();
  op_id uuid := (p ->> 'op')::uuid; plan jsonb := p -> 'plan'; slot integer := (p ->> 'slot')::integer; scope_id uuid := (p ->> 'scope')::uuid;
  expected jsonb := p -> 'expect'; saving jsonb := nullif(p -> 'save', 'null'::jsonb); request text := pg_catalog.md5((p - 'op')::text);
  known naturecare_private.seller_pricing_operations; tpl naturecare_private.seller_pricing_templates; rules jsonb; book jsonb; answer jsonb;
  -- A keyed selection is a set. No unlocking call is made beforehand.
  releases jsonb := coalesce(p -> 'release_pins', '{}'::jsonb);
  verified jsonb; changed_products integer;
  original jsonb; lines naturecare_private.seller_plan_row[]; blocked jsonb; found jsonb; history jsonb; receipt uuid := pg_catalog.gen_random_uuid(); written integer; applied jsonb; result jsonb;
begin
  if actor_id is null or (member_id is null and me is null) then raise exception 'يتطلب عضوية نشطة'; end if;
  if op_id is null or pg_catalog.jsonb_typeof(expected) is distinct from 'object' then raise exception 'راجعي العملية'; end if;
  perform pg_catalog.pg_advisory_xact_lock_shared(61473, 2002);
  perform pg_catalog.pg_advisory_xact_lock_shared(61473, 2003);
  perform pg_catalog.pg_advisory_xact_lock(61474, pg_catalog.hashtext(actor_id::text));
  -- The answer was lost, or she tapped twice: what this operation did, never a second time.
  select * into known from naturecare_private.seller_pricing_operations where actor = actor_id and op = op_id;
  if known.op is not null then
    if known.request <> request then raise exception 'راجعي العملية'; end if;
    return public.seller_pricing_desk() || known.result || '{"replayed":true}'::jsonb;
  end if;
  if naturecare_private.valid_rate_tiers(plan -> 'limits', plan -> 'values') is not true then raise exception 'راجعي نسب الشرائح'; end if;
  book := public.seller_pricing_plans();
  if slot is not null and (slot not between 0 and 2 or book -> 'percent' -> slot -> 'limits' is distinct from plan -> 'limits'
      or book -> 'percent' -> slot -> 'values' is distinct from plan -> 'values') then
    return public.seller_pricing_desk() || '{"status":"changed","reason":"plan"}'::jsonb;
  end if;
  if nullif(p -> 'template', 'null'::jsonb) is not null then
    select * into tpl from naturecare_private.seller_pricing_templates where id = (p -> 'template' ->> 'id')::uuid and actor = actor_id and kind = 'percent';
    if tpl.id is null or tpl.version::text is distinct from p -> 'template' ->> 'version' or tpl.limits <> plan -> 'limits' or tpl.tier_values <> plan -> 'values' then
      return public.seller_pricing_desk() || '{"status":"changed","reason":"template"}'::jsonb;
    end if;
  end if;

  if pg_catalog.jsonb_typeof(releases) <> 'object' then raise exception 'راجعي الأسعار المثبّتة'; end if;
  original := naturecare_private.seller_prefs(member_id, me);
  rules := naturecare_private.price_guidance();
  select pg_catalog.array_agg(row(c.sku, c.card, c.price, c.cap, k.tier, (plan -> 'values' ->> k.tier)::numeric, b.high, null, s.amount, s.base,
      coalesce(s.pinned, false), s.sku is not null)::naturecare_private.seller_plan_row) into lines
    from naturecare_private.seller_priceable(scope_id) c
    cross join lateral (select count(*)::integer tier from pg_catalog.jsonb_array_elements_text(plan -> 'limits') e where c.price > e::numeric) k
    left join naturecare_private.seller_saved_locked(member_id, me) s on s.sku = c.sku
    left join lateral (select (x ->> 2)::numeric high from pg_catalog.jsonb_array_elements(rules -> 'bands') with ordinality g(x, n)
      where (rules ->> 'enabled')::boolean and not (rules -> 'skip' ? c.sku::text) and not (rules -> 'categories' ? coalesce(c.category, ''))
        and (x ->> 0 is null or (x ->> 0)::numeric >= c.price) order by n limit 1) b on true
    -- Under the administration's offer, a profit saved on another price is the one of the regular price: it stays hers and
    -- counts nowhere. One saved on the offer's own price was given during the offer, so a plan may change it (owner, 25 December 2026).
    where (releases ? c.sku::text or coalesce((p ->> 'include_custom')::boolean,false) or original -> (c.sku::text) ->> 4 is distinct from 'custom')
      and not (c.deal and s.sku is not null and s.base is distinct from c.price);

  -- Match the complete requested set against her own locked, in-scope, purchasable rows.
  -- Recompute both prices here. An expired offer, stale version or vanished option cancels the entire operation.
  if releases <> '{}'::jsonb then
    select coalesce(pg_catalog.jsonb_object_agg(l.sku, pg_catalog.jsonb_build_array(
      snap.version, l.price + l.old_amount, l.price + least(naturecare_private.rate_gain(l.price,l.rate),
        case when l.price = trunc(l.price) then floor(l.cap) else l.cap end))), '{}'::jsonb)
    into verified from unnest(lines) l
    join naturecare_private.seller_saved_locked(member_id,me) snap on snap.sku=l.sku
    where l.pinned and releases ? l.sku::text;
    if verified is distinct from releases then
      return public.seller_pricing_desk() || '{"status":"changed","reason":"prices"}'::jsonb;
    end if;
  end if;

  -- A rate above what the administration allows on every piece of its tier: she corrects that tier, nothing is trimmed silently.
  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('tier', x.tier, 'max', x.top) order by x.tier) into blocked from (
    select l.tier, max(trunc(100 * l.cap / l.price, 2)) top from unnest(lines) l where not l.pinned or releases ? l.sku::text group by l.tier, l.rate
    having l.rate > max(trunc(100 * l.cap / l.price, 2))) x;
  if blocked is not null then
    return public.seller_pricing_desk() || pg_catalog.jsonb_build_object('status', 'limits', 'tiers', blocked);
  end if;

  -- A piece whose own ceiling is lower than its tier's rate takes its ceiling; her screen told her how many.
  select pg_catalog.array_agg(row(l.sku, l.card, l.price, l.cap, l.tier, l.rate, l.high, g.gain, l.old_amount, l.old_base, l.pinned, l.had)::naturecare_private.seller_plan_row)
    into lines from unnest(lines) l
    cross join lateral (select least(naturecare_private.rate_gain(l.price, l.rate), case when l.price = trunc(l.price) then floor(l.cap) else l.cap end) gain) g
    where (not l.pinned and g.gain is distinct from l.old_amount) or (l.pinned and releases ? l.sku::text);
  select count(distinct r.card) into changed_products from unnest(lines) r where r.amount is distinct from r.old_amount;
  select pg_catalog.jsonb_build_object('count', count(*), 'products', count(distinct r.card), 'after', coalesce(sum(r.amount), 0),
      'before', coalesce(sum(r.old_amount), 0), 'high', count(*) filter (where r.high is not null and r.amount > r.price * r.high / 100))
    into found from unnest(lines) r;
  if (found ->> 'count')::numeric is distinct from (expected ->> 'count')::numeric or (found ->> 'after')::numeric is distinct from (expected ->> 'after')::numeric
    or (found ->> 'before')::numeric is distinct from (expected ->> 'before')::numeric or (found ->> 'high')::numeric is distinct from (expected ->> 'high')::numeric then
    return public.seller_pricing_desk() || pg_catalog.jsonb_build_object('status', 'changed', 'reason', 'prices', 'found', found);
  end if;

  if saving is not null then
    answer := naturecare_private.seller_template_write(actor_id, saving, plan -> 'limits', plan -> 'values');
    if answer is not null then return public.seller_pricing_desk() || answer; end if;
    select * into tpl from naturecare_private.seller_pricing_templates where actor = actor_id and kind = 'percent'
      and lower(name) = lower(naturecare_private.template_name(saving -> 'name'));
  elsif (found ->> 'count')::integer = 0 then
    return public.seller_pricing_desk() || '{"status":"nothing"}'::jsonb;
  end if;

  if (found ->> 'count')::integer > 0 then
    if member_id is not null then
      with edited as (update naturecare_private.marketer_saved_profits s set amount = r.amount, saved_base = r.price, pinned = false, item_source = slot::text
          from unnest(lines) r where s.membership_id = member_id and s.product_id = r.sku and r.had returning 1),
        added as (insert into naturecare_private.marketer_saved_profits(membership_id, product_id, amount, saved_base, item_source)
          select member_id, r.sku, r.amount, r.price, slot::text from unnest(lines) r where not r.had order by r.sku on conflict do nothing returning 1)
      select (select count(*) from edited) + (select count(*) from added) into written;
    else
      with edited as (update naturecare_private.supervisor_saved_profits s set amount = r.amount, saved_base = r.price, pinned = false, item_source = slot::text
          from unnest(lines) r where s.user_id = me and s.product_id = r.sku and r.had returning 1),
        added as (insert into naturecare_private.supervisor_saved_profits(user_id, product_id, amount, saved_base, item_source)
          select me, r.sku, r.amount, r.price, slot::text from unnest(lines) r where not r.had order by r.sku on conflict do nothing returning 1)
      select (select count(*) from edited) + (select count(*) from added) into written;
    end if;
    -- A price saved by hand at the same moment stays: nothing of this batch is written over it.
    if written <> (found ->> 'count')::integer then raise exception 'تغيّرت الأرباح، أعيدي المحاولة'; end if;
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', r.sku, 'price', r.price, 'cap', r.cap, 'version', s.version, 'previous', r.amount,
        'pinned', false, 'restore_pin', r.pinned, 'amount', r.old_amount, 'base', r.old_base, 'metadata_only', false, 'item_source', original -> (r.sku::text) ->> 4)) into history
      from unnest(lines) r join naturecare_private.seller_saved_locked(member_id, me) s on s.sku = r.sku;
    insert into naturecare_private.gallery_receipt(actor, member, ticket, written_at, changes)
      values (actor_id, member_id, receipt, pg_catalog.clock_timestamp(), pg_catalog.jsonb_build_object('format', 'guided', 'rows', history))
      on conflict (actor) do update set member = excluded.member, ticket = excluded.ticket, written_at = excluded.written_at, changes = excluded.changes;
    if tpl.id is not null then
      update naturecare_private.seller_pricing_templates set last_used_at = pg_catalog.clock_timestamp() where id = tpl.id returning * into tpl;
    end if;
    applied := pg_catalog.jsonb_build_object('slot', slot, 'base', coalesce(slot, (p ->> 'base')::integer), 'limits', plan -> 'limits', 'values', plan -> 'values', 'count', found -> 'count', 'products', found -> 'products',
      'template', case when tpl.id is not null then pg_catalog.jsonb_build_object('id', tpl.id, 'version', tpl.version, 'name', tpl.name) end);
    insert into naturecare_private.seller_applied_plans as a (actor, scope, member, doc, ticket) values (actor_id, coalesce(scope_id::text, ''), member_id, applied, receipt)
      on conflict (actor, scope) do update set before = case when a.member is not distinct from excluded.member
        then a.doc || pg_catalog.jsonb_build_object('at', a.applied_at) end, member = excluded.member, doc = excluded.doc,
        ticket = excluded.ticket, applied_at = pg_catalog.clock_timestamp();
    perform naturecare_private.showcase_offers_settle();
  end if;
  result := pg_catalog.jsonb_build_object('status', 'ok', 'count', found -> 'count', 'products', found -> 'products',
    'released', (select count(*) from unnest(lines) r where r.pinned), 'changed_products',changed_products,
    'ticket', case when (found ->> 'count')::integer > 0 then receipt end, 'saved', saving is not null);
  perform naturecare_private.seller_operation_done(actor_id, op_id, request, result);
  return public.seller_pricing_desk() || result;
end $$;

create or replace function public.supervisor_apply_rates(p_team uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor_id uuid := naturecare_private.sales_actor(); op_id uuid := (p ->> 'op')::uuid; request text := pg_catalog.md5(p_team::text || (p - 'op')::text);
  known naturecare_private.seller_pricing_operations; t naturecare_private.supervisor_pricing_templates; category uuid := (p ->> 'category')::uuid;
  releases jsonb := coalesce(p -> 'release_pins', '{}'::jsonb);
  verified jsonb; affected integer; changed_products integer;
  saving jsonb := nullif(p -> 'save', 'null'::jsonb); meta jsonb; rule jsonb; answer jsonb; review jsonb; moving integer; doc jsonb; result jsonb;
begin
  perform naturecare_private.supervisor_pricing_lock(p_team);
  meta := naturecare_private.supervisor_pricing_meta(p_team);
  if op_id is null or not (p ? 'category') then raise exception 'راجعي العملية'; end if;
  select * into known from naturecare_private.seller_pricing_operations where actor = actor_id and op = op_id;
  if known.op is not null then
    if known.request <> request then raise exception 'راجعي العملية'; end if;
    return public.supervisor_pricing_desk(p_team) || known.result || '{"replayed":true}'::jsonb;
  end if;
  if p ->> 'revision' is distinct from meta ->> 'revision' then
    return public.supervisor_pricing_desk(p_team) || '{"status":"changed","reason":"prices"}'::jsonb;
  end if;
  rule := naturecare_private.supervisor_settled_rule(p -> 'rule', meta);
  if nullif(p -> 'template', 'null'::jsonb) is not null then
    select * into t from naturecare_private.supervisor_pricing_templates where id = (p -> 'template' ->> 'id')::uuid and team_id = p_team;
    if t.id is null or t.version::text is distinct from p -> 'template' ->> 'version' or naturecare_private.supervisor_settled_rule(t.rule, meta) <> rule then
      return public.supervisor_pricing_desk(p_team) || '{"status":"changed","reason":"template"}'::jsonb;
    end if;
  end if;
  answer := naturecare_private.supervisor_rate_limits(rule, meta);
  if answer is not null then
    return public.supervisor_pricing_desk(p_team) || pg_catalog.jsonb_build_object('status', 'limits', 'tiers', answer);
  end if;

  -- Never drop a category lock when releasing individual product pins. Preview the intended state
  -- in memory, keeping the team revision check above and all return-without-writing paths intact.
  if pg_catalog.jsonb_typeof(releases) <> 'object' then raise exception 'راجعي الأسعار المثبّتة'; end if;
  if releases <> '{}'::jsonb then
    meta := pg_catalog.jsonb_set(meta, '{products}', coalesce((select pg_catalog.jsonb_agg(
      case when releases ? (r ->> 'id') and (r ->> 'locked')::boolean and not ((meta -> 'locked_categories') ? (r ->> 'category_id'))
        then r || '{"locked":false}'::jsonb else r end order by ord)
      from pg_catalog.jsonb_array_elements(meta -> 'products') with ordinality x(r,ord)), '[]'::jsonb));
  end if;
  review := naturecare_private.supervisor_pricing_preview(meta, rule || pg_catalog.jsonb_build_object('category', category));
  select coalesce(pg_catalog.jsonb_object_agg(r ->> 'id', pg_catalog.jsonb_build_array(r -> 'before',r -> 'after')), '{}'::jsonb)
    into verified from pg_catalog.jsonb_array_elements(review -> 'rows') r
    where releases ? (r ->> 'id') and not (r ->> 'protected')::boolean;
  if verified is distinct from releases then
    return public.supervisor_pricing_desk(p_team) || '{"status":"changed","reason":"prices"}'::jsonb;
  end if;
  select count(*) filter (where r -> 'after' is distinct from r -> 'before'),count(*) into changed_products,moving from pg_catalog.jsonb_array_elements(review -> 'rows') r
    where not (r ->> 'protected')::boolean and (r -> 'after' is distinct from r -> 'before' or releases ? (r ->> 'id'));
  if moving::text is distinct from p ->> 'count' then
    return public.supervisor_pricing_desk(p_team) || pg_catalog.jsonb_build_object('status', 'changed', 'reason', 'prices', 'found', moving);
  end if;
  if saving is not null then
    if naturecare_private.supervisor_bands_valid(rule, meta) is not true then raise exception 'راجعي نسب الشرائح الست'; end if;
    answer := naturecare_private.supervisor_template_write(p_team, saving, category, rule);
    if answer is not null then return public.supervisor_pricing_desk(p_team) || answer; end if;
    select * into t from naturecare_private.supervisor_pricing_templates x where x.team_id = p_team and x.category_id is not distinct from category
      and lower(x.name) = lower(pg_catalog.regexp_replace(saving ->> 'name', '^\s+|\s+$', '', 'g'));
  elsif moving = 0 then
    return public.supervisor_pricing_desk(p_team) || '{"status":"nothing"}'::jsonb;
  end if;
  if moving > 0 then
    if releases <> '{}'::jsonb then
      delete from naturecare_private.supervisor_pricing_products x where x.team_id=p_team and releases ? x.product_id::text;
      get diagnostics affected = row_count;
      if affected <> (select count(*) from pg_catalog.jsonb_object_keys(releases)) then raise exception 'تغيّر التثبيت، راجعي الأسعار'; end if;
    end if;
    -- The template just saved is part of the revision the writer checks.
    if saving is not null then
      review := naturecare_private.supervisor_pricing_preview(naturecare_private.supervisor_pricing_meta(p_team), rule || pg_catalog.jsonb_build_object('category', category));
    end if;
    perform naturecare_private.supervisor_write_rates(p_team, rule || pg_catalog.jsonb_build_object('category', category), review);
    if t.id is not null then
      update naturecare_private.supervisor_pricing_templates set last_used_at = pg_catalog.clock_timestamp() where id = t.id returning * into t;
    end if;
    doc := pg_catalog.jsonb_build_object('rule', rule, 'base', p -> 'base', 'count', moving,
      'template', case when t.id is not null then pg_catalog.jsonb_build_object('id', t.id, 'version', t.version, 'name', t.name) end);
    insert into naturecare_private.supervisor_applied_rates(team_id, scope, doc) values (p_team, coalesce(category::text, ''), doc)
      on conflict (team_id, scope) do update set doc = excluded.doc, applied_at = pg_catalog.clock_timestamp();
  end if;
  result := pg_catalog.jsonb_build_object('status', 'ok', 'count', moving, 'changed_products', changed_products, 'released', coalesce(affected,0), 'saved', saving is not null);
  perform naturecare_private.seller_operation_done(actor_id, op_id, request, result);
  return public.supervisor_pricing_desk(p_team) || result;
end $$;

revoke all on function public.seller_apply_plan(jsonb), public.supervisor_apply_rates(uuid,jsonb) from public, anon;
grant execute on function public.seller_apply_plan(jsonb), public.supervisor_apply_rates(uuid,jsonb) to authenticated;
