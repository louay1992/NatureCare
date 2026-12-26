-- No inferred provenance for previously saved amounts. Pinning remains independent.
alter table naturecare_private.marketer_saved_profits add column item_source text;
alter table naturecare_private.supervisor_saved_profits add column item_source text;
create or replace function naturecare_private.seller_prefs(p_member uuid, p_me uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(pg_catalog.jsonb_object_agg(s.product_id, pg_catalog.jsonb_build_array(s.amount, s.pinned, s.version, s.saved_base) ||
    case when s.item_source is null then '[]'::jsonb else pg_catalog.jsonb_build_array(s.item_source) end), '{}'::jsonb) from (
    select m.product_id, m.amount, m.pinned, m.xmin::text as version, m.saved_base, m.item_source from naturecare_private.marketer_saved_profits m
      where m.membership_id = p_member
    union all
    select u.product_id, u.amount, u.pinned, u.xmin::text, u.saved_base, u.item_source from naturecare_private.supervisor_saved_profits u
      where p_member is null and u.user_id = p_me) s
$$;
revoke all on function naturecare_private.seller_prefs(uuid, uuid) from public, anon, authenticated;

create function public.seller_save_item_choice(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  member_id uuid := naturecare_private.member_id(); me uuid := naturecare_private.supervisor_storefront_user(); actor_id uuid := naturecare_private.sales_actor();
  op_id uuid := (p->>'op')::uuid; item uuid := (p->>'id')::uuid; choice text := p->>'source';
  amount_in numeric := (p->>'amount')::numeric; request text := 'item:'||pg_catalog.md5((p-'op')::text);
  known naturecare_private.seller_pricing_operations; base numeric; ceiling numeric; offer boolean;
  old_version text; locked boolean; prev_base numeric; book jsonb; plan jsonb; idx int; proposed numeric;
  changed constant jsonb := '{"status":"changed"}'; done constant jsonb := '{"status":"ok"}';
begin
  if actor_id is null or (member_id is null and me is null) then raise exception 'يتطلب عضوية نشطة'; end if;
  if op_id is null or item is null or choice is null or choice not in ('custom','zero','0','1','2') then raise exception 'راجعي الخيار'; end if;
  perform pg_catalog.pg_advisory_xact_lock_shared(61473,2002);
  perform pg_catalog.pg_advisory_xact_lock_shared(61473,2003);
  perform pg_catalog.pg_advisory_xact_lock(61474,pg_catalog.hashtext(actor_id::text));
  select * into known from naturecare_private.seller_pricing_operations where actor=actor_id and op=op_id;
  if known.op is not null then
    if known.request <> request then raise exception 'راجعي العملية'; end if;
    return public.seller_pricing_desk() || known.result || '{"replayed":true}'::jsonb;
  end if;
  select (s->>'price')::numeric,(s->>'max_profit')::numeric, (s->>'offer' is not null or c->>'offer' is not null)
    into base,ceiling,offer from pg_catalog.jsonb_array_elements(naturecare_private.seller_catalog_of(array[item])->'products') c
    cross join lateral pg_catalog.jsonb_array_elements(coalesce(c->'options',pg_catalog.jsonb_build_array(c))) s
    where s->>'id'=item::text;
  if member_id is not null then
    select s.xmin::text,s.pinned,s.saved_base into old_version,locked,prev_base from naturecare_private.marketer_saved_profits s
      where s.membership_id=member_id and s.product_id=item for update;
  else
    select s.xmin::text,s.pinned,s.saved_base into old_version,locked,prev_base from naturecare_private.supervisor_saved_profits s
      where s.user_id=me and s.product_id=item for update;
  end if;
  if locked or old_version is distinct from p->>'version' or base is null or base <= 0 or base is distinct from (p->>'base')::numeric
    or ceiling is null or (offer and old_version is not null and prev_base is distinct from base)
    then return public.seller_pricing_desk() || changed; end if;
  if amount_in is null or amount_in::text in ('NaN','Infinity','-Infinity') or amount_in < 0 or amount_in > ceiling or amount_in <> round(amount_in,2)
    or (choice='zero' and amount_in<>0) then raise exception 'راجعي مبلغ الربح'; end if;
  if choice in ('0','1','2') then
    book := public.seller_pricing_plans();
    plan := book->'percent'->(choice::int);
    select count(*) into idx from pg_catalog.jsonb_array_elements_text(plan->'limits') edge where base>edge::numeric;
    proposed := naturecare_private.rate_gain(base,(plan->'values'->>idx)::numeric);
    if book->>'revision' is distinct from p->>'revision' or proposed is null or
      least(proposed,case when base=trunc(base) then floor(ceiling) else ceiling end)<>amount_in
      then return public.seller_pricing_desk() || changed; end if;
  end if;
  if member_id is not null then
    insert into naturecare_private.marketer_saved_profits as s(membership_id,product_id,amount,saved_base,item_source)
      values(member_id,item,amount_in,base,choice) on conflict(membership_id,product_id) do update
      set amount=excluded.amount,saved_base=excluded.saved_base,item_source=excluded.item_source where s.xmin::text=old_version;
  else
    insert into naturecare_private.supervisor_saved_profits as s(user_id,product_id,amount,saved_base,item_source)
      values(me,item,amount_in,base,choice) on conflict(user_id,product_id) do update
      set amount=excluded.amount,saved_base=excluded.saved_base,item_source=excluded.item_source where s.xmin::text=old_version;
  end if;
  if not found then return public.seller_pricing_desk() || changed; end if;
  perform naturecare_private.showcase_offers_settle();
  perform naturecare_private.seller_operation_done(actor_id,op_id,request,done);
  return public.seller_pricing_desk() || done;
end $$;
revoke all on function public.seller_save_item_choice(jsonb) from public,anon;
grant execute on function public.seller_save_item_choice(jsonb) to authenticated;

-- Preserve the prior operation contract and capture provenance for undo.
create or replace function public.seller_apply_plan(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  member_id uuid := naturecare_private.member_id(); me uuid := naturecare_private.supervisor_storefront_user(); actor_id uuid := naturecare_private.sales_actor();
  op_id uuid := (p ->> 'op')::uuid; plan jsonb := p -> 'plan'; slot integer := (p ->> 'slot')::integer; scope_id uuid := (p ->> 'scope')::uuid;
  expected jsonb := p -> 'expect'; saving jsonb := nullif(p -> 'save', 'null'::jsonb); request text := pg_catalog.md5((p - 'op')::text);
  known naturecare_private.seller_pricing_operations; tpl naturecare_private.seller_pricing_templates; rules jsonb; book jsonb; answer jsonb;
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
    where (coalesce((p ->> 'include_custom')::boolean,false) or original -> (c.sku::text) ->> 4 is distinct from 'custom')
      and not (c.deal and s.sku is not null and s.base is distinct from c.price);

  -- A rate above what the administration allows on every piece of its tier: she corrects that tier, nothing is trimmed silently.
  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('tier', x.tier, 'max', x.top) order by x.tier) into blocked from (
    select l.tier, max(trunc(100 * l.cap / l.price, 2)) top from unnest(lines) l where not l.pinned group by l.tier, l.rate
    having l.rate > max(trunc(100 * l.cap / l.price, 2))) x;
  if blocked is not null then
    return public.seller_pricing_desk() || pg_catalog.jsonb_build_object('status', 'limits', 'tiers', blocked);
  end if;

  -- A piece whose own ceiling is lower than its tier's rate takes its ceiling; her screen told her how many.
  select pg_catalog.array_agg(row(l.sku, l.card, l.price, l.cap, l.tier, l.rate, l.high, g.gain, l.old_amount, l.old_base, l.pinned, l.had)::naturecare_private.seller_plan_row)
    into lines from unnest(lines) l
    cross join lateral (select least(naturecare_private.rate_gain(l.price, l.rate), case when l.price = trunc(l.price) then floor(l.cap) else l.cap end) gain) g
    where not l.pinned and g.gain is distinct from l.old_amount;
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
      with edited as (update naturecare_private.marketer_saved_profits s set amount = r.amount, saved_base = r.price, item_source = slot::text
          from unnest(lines) r where s.membership_id = member_id and s.product_id = r.sku and r.had returning 1),
        added as (insert into naturecare_private.marketer_saved_profits(membership_id, product_id, amount, saved_base, item_source)
          select member_id, r.sku, r.amount, r.price, slot::text from unnest(lines) r where not r.had order by r.sku on conflict do nothing returning 1)
      select (select count(*) from edited) + (select count(*) from added) into written;
    else
      with edited as (update naturecare_private.supervisor_saved_profits s set amount = r.amount, saved_base = r.price, item_source = slot::text
          from unnest(lines) r where s.user_id = me and s.product_id = r.sku and r.had returning 1),
        added as (insert into naturecare_private.supervisor_saved_profits(user_id, product_id, amount, saved_base, item_source)
          select me, r.sku, r.amount, r.price, slot::text from unnest(lines) r where not r.had order by r.sku on conflict do nothing returning 1)
      select (select count(*) from edited) + (select count(*) from added) into written;
    end if;
    -- A price saved by hand at the same moment stays: nothing of this batch is written over it.
    if written <> (found ->> 'count')::integer then raise exception 'تغيّرت الأرباح، أعيدي المحاولة'; end if;
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', r.sku, 'price', r.price, 'cap', r.cap, 'version', s.version, 'previous', r.amount,
        'pinned', false, 'restore_pin', false, 'amount', r.old_amount, 'base', r.old_base, 'metadata_only', false, 'item_source', original -> (r.sku::text) ->> 4)) into history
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
    'ticket', case when (found ->> 'count')::integer > 0 then receipt end, 'saved', saving is not null);
  perform naturecare_private.seller_operation_done(actor_id, op_id, request, result);
  return public.seller_pricing_desk() || result;
end $$;
create or replace function public.seller_undo_pricing(p_ticket uuid, p_op uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  member_id uuid := naturecare_private.member_id(); me uuid := naturecare_private.supervisor_storefront_user(); actor_id uuid := naturecare_private.sales_actor();
  known naturecare_private.seller_pricing_operations; rows_in jsonb; back_rows jsonb; total integer; restored integer; result jsonb;
begin
  if actor_id is null or (member_id is null and me is null) then raise exception 'يتطلب عضوية نشطة'; end if;
  if p_op is null or p_ticket is null then raise exception 'راجعي العملية'; end if;
  perform pg_catalog.pg_advisory_xact_lock_shared(61473, 2002);
  perform pg_catalog.pg_advisory_xact_lock_shared(61473, 2003);
  perform pg_catalog.pg_advisory_xact_lock(61474, pg_catalog.hashtext(actor_id::text));
  select * into known from naturecare_private.seller_pricing_operations where actor = actor_id and op = p_op;
  if known.op is not null then
    if known.request <> p_ticket::text then raise exception 'راجعي العملية'; end if;
    return public.seller_pricing_desk() || known.result || '{"replayed":true}'::jsonb;
  end if;
  select changes -> 'rows' into rows_in from naturecare_private.gallery_receipt where actor = actor_id and member is not distinct from member_id
    and ticket = p_ticket and changes ->> 'format' = 'guided' and written_at >= pg_catalog.clock_timestamp() - interval '10 minutes' for update;
  if rows_in is null then return public.seller_pricing_desk() || '{"status":"gone"}'::jsonb; end if;
  total := pg_catalog.jsonb_array_length(rows_in);

  -- Only what this batch left untouched since (a row it removed has no version, so it returns only if it is still absent),
  -- and never a profit above the ceiling of today: that piece keeps the valid price it has.
  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('sku', r.id, 'amount', r.amount, 'base', r.base, 'item_source', r.item_source, 'pinned', coalesce(r.restore_pin, false))) into back_rows
    from pg_catalog.jsonb_to_recordset(rows_in) r(id uuid, version text, amount numeric, base numeric, restore_pin boolean, metadata_only boolean, item_source text)
    left join naturecare_private.seller_saved_locked(member_id, me) s on s.sku = r.id
    left join (select (k ->> 'id')::uuid id, (k ->> 'max_profit')::numeric cap
      from pg_catalog.jsonb_array_elements(naturecare_private.seller_catalog_of(array(select x.id from pg_catalog.jsonb_to_recordset(rows_in) x(id uuid))) -> 'products') c
      cross join lateral pg_catalog.jsonb_array_elements(coalesce(c -> 'options', pg_catalog.jsonb_build_array(c))) k) c on c.id = r.id
    where s.version is not distinct from r.version and (r.amount is null or r.metadata_only is true or c.cap is null or r.amount <= c.cap);
  if member_id is not null then
    with gone as (delete from naturecare_private.marketer_saved_profits s using pg_catalog.jsonb_to_recordset(back_rows) r(sku uuid, amount numeric, base numeric, pinned boolean, item_source text)
        where s.membership_id = member_id and s.product_id = r.sku and r.amount is null returning 1),
      back as (insert into naturecare_private.marketer_saved_profits as s (membership_id, product_id, amount, saved_base, pinned, item_source)
        select member_id, r.sku, r.amount, r.base, r.pinned, r.item_source from pg_catalog.jsonb_to_recordset(back_rows) r(sku uuid, amount numeric, base numeric, pinned boolean, item_source text) where r.amount is not null order by r.sku
        on conflict (membership_id, product_id) do update set amount = excluded.amount, saved_base = excluded.saved_base, pinned = excluded.pinned, item_source = excluded.item_source returning 1)
    select (select count(*) from gone) + (select count(*) from back) into restored;
  else
    with gone as (delete from naturecare_private.supervisor_saved_profits s using pg_catalog.jsonb_to_recordset(back_rows) r(sku uuid, amount numeric, base numeric, pinned boolean, item_source text)
        where s.user_id = me and s.product_id = r.sku and r.amount is null returning 1),
      back as (insert into naturecare_private.supervisor_saved_profits as s (user_id, product_id, amount, saved_base, pinned, item_source)
        select me, r.sku, r.amount, r.base, r.pinned, r.item_source from pg_catalog.jsonb_to_recordset(back_rows) r(sku uuid, amount numeric, base numeric, pinned boolean, item_source text) where r.amount is not null order by r.sku
        on conflict (user_id, product_id) do update set amount = excluded.amount, saved_base = excluded.saved_base, pinned = excluded.pinned, item_source = excluded.item_source returning 1)
    select (select count(*) from gone) + (select count(*) from back) into restored;
  end if;
  delete from naturecare_private.gallery_receipt where actor = actor_id;
  -- What this scope was priced with before this batch is its last plan again.
  delete from naturecare_private.seller_applied_plans a where a.actor = actor_id and a.ticket = p_ticket and a.before is null;
  update naturecare_private.seller_applied_plans a set doc = a.before - 'at', applied_at = (a.before ->> 'at')::timestamptz, before = null,
    ticket = pg_catalog.gen_random_uuid() where a.actor = actor_id and a.ticket = p_ticket;
  perform naturecare_private.showcase_offers_settle();
  result := pg_catalog.jsonb_build_object('status', 'ok', 'restored', restored, 'kept', total - restored);
  perform naturecare_private.seller_operation_done(actor_id, p_op, p_ticket::text, result);
  return public.seller_pricing_desk() || result;
end $$;
