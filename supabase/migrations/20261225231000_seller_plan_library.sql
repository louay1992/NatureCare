-- «ساعدني بالتسعير» and «قوالبي» for a seller's own customers (owner's brief, 25 December 2026).
--
-- 1. Her templates live on her account, not on one device: the app and the web read the same library. A saved, edited or
--    deleted template never touches a price. Old cash templates are kept apart, never offered and never turned into rates.
-- 2. seller_apply_plan(): one tap is one operation, whatever the number of pieces. She sends the rates and what her screen
--    counted; the server prices every piece from its own catalogue, ceilings and pins. If anything moved in between it
--    writes nothing and says so. An operation sent twice (a lost answer, a double tap) is done once.
-- 3. seller_undo_pricing(): the whole last batch once within ten minutes; a price she changed since stays as she set it.
-- The installed apps keep seller_pricing_workspace() and seller_commit_pricing() as they are, over the same receipt.
-- Rollback: docs/verification/20261225231000-rollback.sql.
set local lock_timeout = '5s';

create table naturecare_private.seller_pricing_templates (
  id uuid primary key,
  actor uuid not null references auth.users(id) on delete cascade,
  kind text not null default 'percent' check (kind in ('percent', 'amount')),
  name text not null check (char_length(name) between 1 and 40),
  limits jsonb not null,
  tier_values jsonb not null,
  version integer not null default 1,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  last_used_at timestamptz
);
create unique index seller_pricing_templates_name on naturecare_private.seller_pricing_templates(actor, lower(name)) where kind = 'percent';
create index seller_pricing_templates_actor on naturecare_private.seller_pricing_templates(actor);

-- Which old templates of a device were already taken in, so a second device or a second try never doubles them.
create table naturecare_private.seller_template_imports (
  actor uuid not null references auth.users(id) on delete cascade,
  source text not null check (char_length(source) between 1 and 120),
  imported_at timestamptz not null default pg_catalog.now(),
  primary key (actor, source)
);

-- What each scope was last priced with ('' = all her products), and what it was priced with before that, for the undo.
create table naturecare_private.seller_applied_plans (
  actor uuid not null references auth.users(id) on delete cascade,
  scope text not null,
  member uuid references public.marketer_memberships(id) on delete cascade,
  doc jsonb not null,
  before jsonb,
  ticket uuid not null,
  applied_at timestamptz not null default pg_catalog.clock_timestamp(),
  primary key (actor, scope)
);
create index seller_applied_plans_member on naturecare_private.seller_applied_plans(member);

-- Finished operations by the id her device chose: the short result only, never a price list. A few per account, two days.
create table naturecare_private.seller_pricing_operations (
  actor uuid not null references auth.users(id) on delete cascade,
  op uuid not null,
  request text not null,
  result jsonb not null,
  done_at timestamptz not null default pg_catalog.clock_timestamp(),
  primary key (actor, op)
);

alter table naturecare_private.seller_pricing_templates enable row level security;
alter table naturecare_private.seller_template_imports enable row level security;
alter table naturecare_private.seller_applied_plans enable row level security;
alter table naturecare_private.seller_pricing_operations enable row level security;
revoke all on naturecare_private.seller_pricing_templates, naturecare_private.seller_template_imports,
  naturecare_private.seller_applied_plans, naturecare_private.seller_pricing_operations from public, anon, authenticated;

-- Positive, growing limits and one rate from 0 for each tier. Unlike the administration's plans, two tiers may share a rate.
create function naturecare_private.valid_rate_tiers(p_limits jsonb, p_values jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare v jsonb; prev numeric := 0;
begin
  if pg_catalog.jsonb_typeof(p_limits) is distinct from 'array' or pg_catalog.jsonb_typeof(p_values) is distinct from 'array'
    or pg_catalog.jsonb_array_length(p_limits) not between 1 and 23
    or pg_catalog.jsonb_array_length(p_values) <> pg_catalog.jsonb_array_length(p_limits) + 1 then return false; end if;
  for v in select value from pg_catalog.jsonb_array_elements(p_limits) loop
    if pg_catalog.jsonb_typeof(v) <> 'number' or v::numeric <= prev or v::numeric > 999999999.99 or round(v::numeric, 2) <> v::numeric then return false; end if;
    prev := v::numeric;
  end loop;
  for v in select value from pg_catalog.jsonb_array_elements(p_values) loop
    if pg_catalog.jsonb_typeof(v) <> 'number' or v::numeric not between 0 and 999999999.99 or round(v::numeric, 2) <> v::numeric then return false; end if;
  end loop;
  return true;
end $$;

create function naturecare_private.template_name(p_name jsonb) returns text
language plpgsql immutable set search_path = '' as $$
declare n text := pg_catalog.regexp_replace(p_name #>> '{}', '^\s+|\s+$', '', 'g');
begin
  if pg_catalog.jsonb_typeof(p_name) is distinct from 'string' or char_length(n) not between 1 and 40 or n ~ '[[:cntrl:]]' then
    raise exception 'اكتبي اسم القالب من حرف إلى 40 حرفاً';
  end if;
  return n;
end $$;

-- The profit a rate gives one piece: on its whole price, to a whole selling price, as this gallery always rounds.
create function naturecare_private.rate_gain(p_price numeric, p_rate numeric) returns numeric
language sql immutable set search_path = '' as $$
  select case when p_rate = 0 then 0 else greatest(round(p_price * (1 + p_rate / 100)) - p_price, 0) end
$$;
revoke all on function naturecare_private.valid_rate_tiers(jsonb, jsonb), naturecare_private.template_name(jsonb),
  naturecare_private.rate_gain(numeric, numeric) from public, anon, authenticated;

create function naturecare_private.seller_template_card(t naturecare_private.seller_pricing_templates) returns jsonb
language sql immutable set search_path = '' as $$
  select pg_catalog.jsonb_build_object('id', t.id, 'name', t.name, 'limits', t.limits, 'values', t.tier_values, 'version', t.version,
    'updated_at', t.updated_at, 'last_used_at', t.last_used_at)
$$;
revoke all on function naturecare_private.seller_template_card(naturecare_private.seller_pricing_templates) from public, anon, authenticated;

-- Her saved profits as her pricing screens read them: the three the installed apps read, then the price it was saved on.
create function naturecare_private.seller_prefs(p_member uuid, p_me uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(pg_catalog.jsonb_object_agg(s.product_id, pg_catalog.jsonb_build_array(s.amount, s.pinned, s.version, s.saved_base)), '{}'::jsonb) from (
    select m.product_id, m.amount, m.pinned, m.xmin::text as version, m.saved_base from naturecare_private.marketer_saved_profits m
      where m.membership_id = p_member
    union all
    select u.product_id, u.amount, u.pinned, u.xmin::text, u.saved_base from naturecare_private.supervisor_saved_profits u
      where p_member is null and u.user_id = p_me) s
$$;
revoke all on function naturecare_private.seller_prefs(uuid, uuid) from public, anon, authenticated;

-- Everything her pricing screens show, in one read: the workspace the installed apps read, and her library beside it.
create function public.seller_pricing_desk() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := naturecare_private.sales_actor(); member_id uuid := naturecare_private.member_id(); doc jsonb := public.seller_pricing_workspace();
begin
  return doc || pg_catalog.jsonb_build_object(
    'prefs', naturecare_private.seller_prefs(member_id, naturecare_private.supervisor_storefront_user()),
    'templates', coalesce((select pg_catalog.jsonb_agg(naturecare_private.seller_template_card(t) order by t.last_used_at desc nulls last, t.created_at desc, t.id)
      from naturecare_private.seller_pricing_templates t where t.actor = me and t.kind = 'percent'), '[]'::jsonb),
    'applied', coalesce((select pg_catalog.jsonb_object_agg(a.scope, a.doc || pg_catalog.jsonb_build_object('at', a.applied_at))
      from naturecare_private.seller_applied_plans a where a.actor = me and a.member is not distinct from member_id), '{}'::jsonb));
end $$;

-- The pieces her prices may move, from her own catalogue now, never without stock of the option. `deal`: the administration
-- has an offer on it, so its price and its ceiling are those of the offer.
create function naturecare_private.seller_priceable(p_scope uuid)
returns table (sku uuid, card uuid, price numeric, cap numeric, category text, deal boolean)
language sql security definer set search_path = '' as $$
  select (s ->> 'id')::uuid, (c ->> 'id')::uuid, (s ->> 'price')::numeric, (s ->> 'max_profit')::numeric, coalesce(s ->> 'category_id', c ->> 'category_id'),
    s ->> 'offer' is not null or c ->> 'offer' is not null
  from pg_catalog.jsonb_array_elements((case when p_scope is null then naturecare_private.seller_catalog()
      else naturecare_private.seller_catalog_of(array(select p.id from public.products p where p.category_id = p_scope)) end) -> 'products') c
  cross join lateral pg_catalog.jsonb_array_elements(coalesce(c -> 'options', pg_catalog.jsonb_build_array(c))) s
  where coalesce(s ->> 'available', 'true') not in ('false', '0')
    and (s ->> 'price')::numeric > 0 and (s ->> 'max_profit')::numeric >= 0
    and (p_scope is null or c ->> 'category_id' = p_scope::text)
$$;
revoke all on function naturecare_private.seller_priceable(uuid) from public, anon, authenticated;

-- Her saved profits for writing: hers alone, locked in one order.
create function naturecare_private.seller_saved_locked(p_member uuid, p_me uuid)
returns table (sku uuid, amount numeric, base numeric, pinned boolean, version text)
language plpgsql set search_path = '' as $$
begin
  if p_member is not null then
    return query select s.product_id, s.amount, s.saved_base, s.pinned, s.xmin::text from naturecare_private.marketer_saved_profits s
      where s.membership_id = p_member order by s.product_id for update of s;
  else
    return query select s.product_id, s.amount, s.saved_base, s.pinned, s.xmin::text from naturecare_private.supervisor_saved_profits s
      where s.user_id = p_me order by s.product_id for update of s;
  end if;
end $$;
revoke all on function naturecare_private.seller_saved_locked(uuid, uuid) from public, anon, authenticated;

create function naturecare_private.seller_operation_done(p_actor uuid, p_op uuid, p_request text, p_result jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  insert into naturecare_private.seller_pricing_operations(actor, op, request, result) values (p_actor, p_op, p_request, p_result);
  delete from naturecare_private.seller_pricing_operations o where o.actor = p_actor and (o.done_at < pg_catalog.now() - interval '2 days'
    or o.op not in (select k.op from naturecare_private.seller_pricing_operations k where k.actor = p_actor order by k.done_at desc limit 20));
end $$;
revoke all on function naturecare_private.seller_operation_done(uuid, uuid, text, jsonb) from public, anon, authenticated;

-- One template written by name or id. Returns null when it is done, or why it waits for her decision.
create function naturecare_private.seller_template_write(p_actor uuid, p jsonb, p_limits jsonb, p_values jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare title text := naturecare_private.template_name(p -> 'name'); target uuid := (p ->> 'id')::uuid;
  t naturecare_private.seller_pricing_templates; twin naturecare_private.seller_pricing_templates;
begin
  if target is null then raise exception 'راجعي القالب'; end if;
  if naturecare_private.valid_rate_tiers(p_limits, p_values) is not true then raise exception 'راجعي نسب الشرائح'; end if;
  select * into t from naturecare_private.seller_pricing_templates where id = target;
  if t.id is not null and (t.actor <> p_actor or t.kind <> 'percent') then raise exception 'القالب غير موجود'; end if;
  -- The same new template sent twice.
  if t.id is not null and p ->> 'version' is null and t.name = title and t.limits = p_limits and t.tier_values = p_values then return null; end if;
  if t.id is null and p ->> 'version' is not null then return pg_catalog.jsonb_build_object('status', 'template_gone'); end if;
  if t.id is not null and t.version::text is distinct from p ->> 'version' then
    return pg_catalog.jsonb_build_object('status', 'template_changed', 'template', naturecare_private.seller_template_card(t));
  end if;
  select * into twin from naturecare_private.seller_pricing_templates x
    where x.actor = p_actor and x.kind = 'percent' and lower(x.name) = lower(title) and x.id <> target;
  if twin.id is not null then
    if (p ->> 'replace')::uuid is distinct from twin.id then
      return pg_catalog.jsonb_build_object('status', 'name_taken', 'template', naturecare_private.seller_template_card(twin));
    end if;
    -- She agreed to replace it: the template she named keeps its identity, with the new rates.
    update naturecare_private.seller_pricing_templates set name = title, limits = p_limits, tier_values = p_values,
      version = version + 1, updated_at = pg_catalog.now() where id = twin.id;
    if t.id is not null then delete from naturecare_private.seller_pricing_templates where id = t.id; end if;
  elsif t.id is not null then
    if (t.name, t.limits, t.tier_values) is distinct from (title, p_limits, p_values) then
      update naturecare_private.seller_pricing_templates set name = title, limits = p_limits, tier_values = p_values,
        version = version + case when t.limits = p_limits and t.tier_values = p_values then 0 else 1 end, updated_at = pg_catalog.now() where id = t.id;
    end if;
  else
    if (select count(*) from naturecare_private.seller_pricing_templates x where x.actor = p_actor and x.kind = 'percent') >= 40 then
      raise exception 'مكتبتكِ ممتلئة بأربعين قالباً. احذفي قالباً لا تستعملينه أولاً.';
    end if;
    insert into naturecare_private.seller_pricing_templates(id, actor, name, limits, tier_values) values (target, p_actor, title, p_limits, p_values);
  end if;
  return null;
end $$;
revoke all on function naturecare_private.seller_template_write(uuid, jsonb, jsonb, jsonb) from public, anon, authenticated;

-- Save, edit, rename or copy ('save'), delete, and take in the old templates of a device. No price moves here.
create function public.seller_pricing_template(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := naturecare_private.sales_actor(); action text := p ->> 'action'; answer jsonb; item jsonb; title text; n integer;
  t naturecare_private.seller_pricing_templates;
begin
  if me is null or (naturecare_private.member_id() is null and naturecare_private.supervisor_storefront_user() is null) then
    raise exception 'يتطلب عضوية نشطة';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(61474, pg_catalog.hashtext(me::text));
  if action = 'save' then
    answer := naturecare_private.seller_template_write(me, p, p -> 'limits', p -> 'values');
  elsif action = 'delete' then
    select * into t from naturecare_private.seller_pricing_templates where id = (p ->> 'id')::uuid and actor = me and kind = 'percent';
    if t.id is not null and t.version::text is distinct from p ->> 'version' then
      answer := pg_catalog.jsonb_build_object('status', 'template_changed', 'template', naturecare_private.seller_template_card(t));
    else
      delete from naturecare_private.seller_pricing_templates where id = t.id;
    end if;
  elsif action = 'import' then
    if pg_catalog.jsonb_typeof(p -> 'items') is distinct from 'array' or pg_catalog.jsonb_array_length(p -> 'items') > 60 then raise exception 'راجعي القوالب'; end if;
    for item in select value from pg_catalog.jsonb_array_elements(p -> 'items') loop
      insert into naturecare_private.seller_template_imports(actor, source) values (me, item ->> 'source') on conflict do nothing;
      get diagnostics n = row_count;
      continue when n = 0 or naturecare_private.valid_rate_tiers(item -> 'limits', item -> 'values') is not true;
      title := left(coalesce(nullif(btrim(pg_catalog.regexp_replace(item ->> 'name', '[[:cntrl:]]', ' ', 'g')), ''), 'قالب محفوظ'), 40);
      if item ->> 'kind' = 'amount' then
        insert into naturecare_private.seller_pricing_templates(id, actor, kind, name, limits, tier_values)
          values (pg_catalog.gen_random_uuid(), me, 'amount', title, item -> 'limits', item -> 'values');
        continue;
      end if;
      continue when exists (select 1 from naturecare_private.seller_pricing_templates x where x.actor = me and x.kind = 'percent'
        and lower(x.name) = lower(title) and x.limits = item -> 'limits' and x.tier_values = item -> 'values');
      n := 2;
      while exists (select 1 from naturecare_private.seller_pricing_templates x where x.actor = me and x.kind = 'percent' and lower(x.name) = lower(title)) loop
        title := left(coalesce(nullif(btrim(item ->> 'name'), ''), 'قالب محفوظ'), 36) || ' ' || n;
        n := n + 1;
      end loop;
      insert into naturecare_private.seller_pricing_templates(id, actor, name, limits, tier_values)
        values (pg_catalog.gen_random_uuid(), me, title, item -> 'limits', item -> 'values');
    end loop;
  else
    raise exception 'راجعي العملية';
  end if;
  return public.seller_pricing_desk() || coalesce(answer, '{"status":"ok"}'::jsonb);
end $$;

create type naturecare_private.seller_plan_row as (sku uuid, card uuid, price numeric, cap numeric, tier integer, rate numeric, high numeric,
  amount numeric, old_amount numeric, old_base numeric, pinned boolean, had boolean);

create function public.seller_apply_plan(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  member_id uuid := naturecare_private.member_id(); me uuid := naturecare_private.supervisor_storefront_user(); actor_id uuid := naturecare_private.sales_actor();
  op_id uuid := (p ->> 'op')::uuid; plan jsonb := p -> 'plan'; slot integer := (p ->> 'slot')::integer; scope_id uuid := (p ->> 'scope')::uuid;
  expected jsonb := p -> 'expect'; saving jsonb := nullif(p -> 'save', 'null'::jsonb); request text := pg_catalog.md5((p - 'op')::text);
  known naturecare_private.seller_pricing_operations; tpl naturecare_private.seller_pricing_templates; rules jsonb; book jsonb; answer jsonb;
  lines naturecare_private.seller_plan_row[]; blocked jsonb; found jsonb; history jsonb; receipt uuid := pg_catalog.gen_random_uuid(); written integer; applied jsonb; result jsonb;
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
    where not (c.deal and s.sku is not null and s.base is distinct from c.price);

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
      with edited as (update naturecare_private.marketer_saved_profits s set amount = r.amount, saved_base = r.price
          from unnest(lines) r where s.membership_id = member_id and s.product_id = r.sku and r.had returning 1),
        added as (insert into naturecare_private.marketer_saved_profits(membership_id, product_id, amount, saved_base)
          select member_id, r.sku, r.amount, r.price from unnest(lines) r where not r.had order by r.sku on conflict do nothing returning 1)
      select (select count(*) from edited) + (select count(*) from added) into written;
    else
      with edited as (update naturecare_private.supervisor_saved_profits s set amount = r.amount, saved_base = r.price
          from unnest(lines) r where s.user_id = me and s.product_id = r.sku and r.had returning 1),
        added as (insert into naturecare_private.supervisor_saved_profits(user_id, product_id, amount, saved_base)
          select me, r.sku, r.amount, r.price from unnest(lines) r where not r.had order by r.sku on conflict do nothing returning 1)
      select (select count(*) from edited) + (select count(*) from added) into written;
    end if;
    -- A price saved by hand at the same moment stays: nothing of this batch is written over it.
    if written <> (found ->> 'count')::integer then raise exception 'تغيّرت الأرباح، أعيدي المحاولة'; end if;
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', r.sku, 'price', r.price, 'cap', r.cap, 'version', s.version, 'previous', r.amount,
        'pinned', false, 'restore_pin', false, 'amount', r.old_amount, 'base', r.old_base, 'metadata_only', false)) into history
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

create function public.seller_undo_pricing(p_ticket uuid, p_op uuid) returns jsonb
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
  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('sku', r.id, 'amount', r.amount, 'base', r.base, 'pinned', coalesce(r.restore_pin, false))) into back_rows
    from pg_catalog.jsonb_to_recordset(rows_in) r(id uuid, version text, amount numeric, base numeric, restore_pin boolean, metadata_only boolean)
    left join naturecare_private.seller_saved_locked(member_id, me) s on s.sku = r.id
    left join (select (k ->> 'id')::uuid id, (k ->> 'max_profit')::numeric cap
      from pg_catalog.jsonb_array_elements(naturecare_private.seller_catalog_of(array(select x.id from pg_catalog.jsonb_to_recordset(rows_in) x(id uuid))) -> 'products') c
      cross join lateral pg_catalog.jsonb_array_elements(coalesce(c -> 'options', pg_catalog.jsonb_build_array(c))) k) c on c.id = r.id
    where s.version is not distinct from r.version and (r.amount is null or r.metadata_only is true or c.cap is null or r.amount <= c.cap);
  if member_id is not null then
    with gone as (delete from naturecare_private.marketer_saved_profits s using pg_catalog.jsonb_to_recordset(back_rows) r(sku uuid, amount numeric, base numeric, pinned boolean)
        where s.membership_id = member_id and s.product_id = r.sku and r.amount is null returning 1),
      back as (insert into naturecare_private.marketer_saved_profits as s (membership_id, product_id, amount, saved_base, pinned)
        select member_id, r.sku, r.amount, r.base, r.pinned from pg_catalog.jsonb_to_recordset(back_rows) r(sku uuid, amount numeric, base numeric, pinned boolean) where r.amount is not null order by r.sku
        on conflict (membership_id, product_id) do update set amount = excluded.amount, saved_base = excluded.saved_base, pinned = excluded.pinned returning 1)
    select (select count(*) from gone) + (select count(*) from back) into restored;
  else
    with gone as (delete from naturecare_private.supervisor_saved_profits s using pg_catalog.jsonb_to_recordset(back_rows) r(sku uuid, amount numeric, base numeric, pinned boolean)
        where s.user_id = me and s.product_id = r.sku and r.amount is null returning 1),
      back as (insert into naturecare_private.supervisor_saved_profits as s (user_id, product_id, amount, saved_base, pinned)
        select me, r.sku, r.amount, r.base, r.pinned from pg_catalog.jsonb_to_recordset(back_rows) r(sku uuid, amount numeric, base numeric, pinned boolean) where r.amount is not null order by r.sku
        on conflict (user_id, product_id) do update set amount = excluded.amount, saved_base = excluded.saved_base, pinned = excluded.pinned returning 1)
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

-- Hold or free the prices she saved, from the product or her price status. No price moves and the last batch stays
-- undoable: undo keeps what she pinned since, because its row is newer.
create function public.seller_pin_prices(p_products uuid[], p_pinned boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare member_id uuid := naturecare_private.member_id(); me uuid := naturecare_private.supervisor_storefront_user(); actor_id uuid := naturecare_private.sales_actor();
begin
  if actor_id is null or (member_id is null and me is null) then raise exception 'يتطلب عضوية نشطة'; end if;
  if p_pinned is null or coalesce(pg_catalog.cardinality(p_products), 0) not between 1 and 2000 then raise exception 'اختاري المنتجات'; end if;
  perform pg_catalog.pg_advisory_xact_lock(61474, pg_catalog.hashtext(actor_id::text));
  if member_id is not null then
    update naturecare_private.marketer_saved_profits set pinned = p_pinned
      where membership_id = member_id and product_id = any(p_products) and pinned is distinct from p_pinned;
  else
    update naturecare_private.supervisor_saved_profits set pinned = p_pinned
      where user_id = me and product_id = any(p_products) and pinned is distinct from p_pinned;
  end if;
  return public.seller_pricing_desk();
end $$;

-- The batches of the installed apps tell her too when they stop an offer.
do $patch$
declare fn regprocedure; src text; marker text;
begin
  for fn, marker in select * from (values
    ('public.seller_commit_pricing(jsonb)'::regprocedure, $o$  return public.seller_pricing_workspace() || jsonb_build_object('count',total);$o$),
    ('public.marketer_save_profits_bulk(jsonb,boolean)'::regprocedure, $o$  return public.marketer_profit_preferences();
end $o$)) x loop
    src := pg_catalog.pg_get_functiondef(fn);
    if length(src) - length(replace(src, marker, '')) <> length(marker) then raise exception 'Unexpected definition of %', fn; end if;
    execute replace(src, marker, '  perform naturecare_private.showcase_offers_settle();' || pg_catalog.chr(10) || marker);
  end loop;
end $patch$;

revoke all on function public.seller_pricing_desk(), public.seller_pricing_template(jsonb), public.seller_apply_plan(jsonb),
  public.seller_undo_pricing(uuid, uuid), public.seller_pin_prices(uuid[], boolean) from public, anon;
grant execute on function public.seller_pricing_desk(), public.seller_pricing_template(jsonb), public.seller_apply_plan(jsonb),
  public.seller_undo_pricing(uuid, uuid), public.seller_pin_prices(uuid[], boolean) to authenticated;
notify pgrst, 'reload schema';
