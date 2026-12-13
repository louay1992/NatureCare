-- A team's prices are independent of her personal storefront, approved orders
-- and all other teams. Pins and templates belong to the selected team. Rates
-- remain in the existing team overrides so quotes, options and receipts agree.
begin;
set local lock_timeout = '5s';

-- One rounding on the regular or promotional base before multiplying by
-- quantity. A rounded result below the base would create a negative profit.
create function naturecare_private.supervisor_unit_price(p_base numeric, p_rate numeric)
returns numeric language sql immutable strict set search_path = '' as $$
  select case when unit_price between p_base and 9999999999.99 then unit_price end
    from (select round(p_base * (1 + p_rate / 100), 0) unit_price) q
$$;

-- A band rule and each of the console's presets use exactly six percentages.
create function naturecare_private.supervisor_rates_valid(p_rates jsonb, p_min numeric, p_max numeric)
returns boolean language plpgsql immutable set search_path = '' as $$
declare part jsonb; rate numeric;
begin
  if jsonb_typeof(p_rates) is distinct from 'array' or p_min is null or p_max is null then return false; end if;
  if jsonb_array_length(p_rates) <> 6 then return false; end if;
  for part in select value from jsonb_array_elements(p_rates) loop
    if jsonb_typeof(part) <> 'number' then return false; end if;
    rate := (part #>> '{}')::numeric;
    if rate not between p_min and p_max or rate <> round(rate, 2) then return false; end if;
  end loop;
  return true;
end $$;

create function naturecare_private.supervisor_presets_valid(p_presets jsonb, p_min numeric, p_max numeric)
returns boolean language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_presets) = 'object' then
    p_presets - array['high','balanced','smart'] = '{}'::jsonb
    and naturecare_private.supervisor_rates_valid(p_presets -> 'high', p_min, p_max)
    and naturecare_private.supervisor_rates_valid(p_presets -> 'balanced', p_min, p_max)
    and naturecare_private.supervisor_rates_valid(p_presets -> 'smart', p_min, p_max)
  else false end
$$;

alter table public.commerce_settings add column supervisor_price_presets jsonb not null
  default '{"high":[14,12,11,10,9,8],"balanced":[12,10,9,8,7,6],"smart":[10,8,7,6.5,6,5]}'::jsonb
  check (naturecare_private.supervisor_presets_valid(supervisor_price_presets, 0, 1000));

-- Retain the existing public settings permission, private admin guard, lock
-- and audit trail. The limit and all supplied presets form a single write.
-- Old consoles may change just min/max without replacing the saved arrays.
do $limits$
declare
  src text := pg_get_functiondef('naturecare_private.commerce_save(text,uuid,jsonb)'::regprocedure);
  original text := $old$elsif p_kind='limits' then$old$;
  replacement text := $new$elsif p_kind='limits' and p_data ? 'supervisor_price_presets' then
  if not naturecare_private.supervisor_presets_valid(p_data->'supervisor_price_presets',
      (p_data->>'min')::numeric,(p_data->>'max')::numeric) then
    raise exception 'حدّد ست نسب ضمن حدود الربح لكل اقتراح بمنزلتين عشريتين على الأكثر';
  end if;
  insert into public.commerce_settings(id,supervisor_min,supervisor_max,supervisor_price_presets)
    values(true,(p_data->>'min')::numeric,(p_data->>'max')::numeric,p_data->'supervisor_price_presets')
  on conflict(id) do update set supervisor_min=excluded.supervisor_min,supervisor_max=excluded.supervisor_max,
    supervisor_price_presets=excluded.supervisor_price_presets,updated_at=now();
 elsif p_kind='limits' then$new$;
begin
  if strpos(src, original) = 0 then raise exception 'Unexpected commerce settings contract'; end if;
  execute replace(src, original, replacement);
end $limits$;

-- The administration retains its exact settings even if a legacy client
-- narrows the allowed interval. Only the suggestions delivered to the team
-- are bounded. A saved template's rates are never altered by this projection.
create function naturecare_private.supervisor_effective_presets(p_presets jsonb, p_min numeric, p_max numeric)
returns jsonb language sql immutable strict set search_path = '' as $$
  select jsonb_object_agg(p.key, (select jsonb_agg(greatest(p_min, least(p_max, r.rate::numeric)) order by r.n)
    from jsonb_array_elements_text(p.value) with ordinality r(rate, n))) from jsonb_each(p_presets) p
$$;

create function naturecare_private.supervisor_bands_valid(p_rule jsonb, p_meta jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_rule) = 'object' then coalesce(
    p_rule ->> 'kind' = 'bands' and p_rule ->> 'preset' in ('high','balanced','smart','custom')
    and p_rule - array['kind','preset','rates','coreOnly','lowerOnly'] = '{}'::jsonb
    and (not (p_rule ? 'coreOnly') or jsonb_typeof(p_rule -> 'coreOnly') = 'boolean')
    and (not (p_rule ? 'lowerOnly') or jsonb_typeof(p_rule -> 'lowerOnly') = 'boolean')
    and naturecare_private.supervisor_rates_valid(p_rule -> 'rates', (p_meta ->> 'min')::numeric, (p_meta ->> 'max')::numeric)
    and (p_rule ->> 'preset' = 'custom' or p_rule -> 'rates' = p_meta -> 'presets' -> (p_rule ->> 'preset')), false)
  else false end
$$;

alter table public.team_product_margins add column pin_blocked boolean not null default false;

create table naturecare_private.supervisor_pricing_products (
  team_id uuid not null references public.sales_teams(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  mode text not null default 'rate' check (mode in ('rate','amount')),
  amount numeric(14,2) check (amount >= 0),
  rate numeric not null check (rate between 0 and 1000 and rate = round(rate, 12)),
  check ((mode = 'amount') = (amount is not null)),
  primary key (team_id, product_id)
);
create table naturecare_private.supervisor_pricing_categories (
  team_id uuid not null references public.sales_teams(id) on delete cascade,
  category_id uuid not null references public.product_categories(id) on delete cascade,
  mode text not null default 'rate' check (mode in ('rate','amount')),
  primary key (team_id, category_id)
);
-- An explicit product pin can temporarily supersede its category. Keep the
-- category's original promise even while a different product pin is active.
create table naturecare_private.supervisor_category_prices (
  team_id uuid not null,
  category_id uuid not null,
  product_id uuid not null references public.products(id) on delete cascade,
  amount numeric(14,2) check (amount >= 0),
  rate numeric not null check (rate between 0 and 1000 and rate = round(rate, 12)),
  primary key (team_id, category_id, product_id),
  foreign key (team_id, category_id)
    references naturecare_private.supervisor_pricing_categories(team_id, category_id) on delete cascade
);
create table naturecare_private.supervisor_pricing_templates (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.sales_teams(id) on delete cascade,
  category_id uuid references public.product_categories(id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  rule jsonb not null check (jsonb_typeof(rule) = 'object')
);
create unique index supervisor_pricing_template_name
  on naturecare_private.supervisor_pricing_templates(team_id, category_id, lower(name)) nulls not distinct;
create index supervisor_pricing_products_product on naturecare_private.supervisor_pricing_products(product_id);
create index supervisor_pricing_categories_category on naturecare_private.supervisor_pricing_categories(category_id);
create index supervisor_category_prices_product on naturecare_private.supervisor_category_prices(product_id);
create index supervisor_pricing_templates_category on naturecare_private.supervisor_pricing_templates(category_id);

alter table naturecare_private.supervisor_pricing_products enable row level security;
alter table naturecare_private.supervisor_pricing_categories enable row level security;
alter table naturecare_private.supervisor_category_prices enable row level security;
alter table naturecare_private.supervisor_pricing_templates enable row level security;
revoke all on naturecare_private.supervisor_pricing_products, naturecare_private.supervisor_pricing_categories,
  naturecare_private.supervisor_category_prices,
  naturecare_private.supervisor_pricing_templates from public, anon, authenticated;

-- A single source of precedence for the displayed pin and the materialised
-- team rate. An option always follows the family root.
create function naturecare_private.supervisor_active_pin(p_team uuid, p_product uuid)
returns table(mode text, amount numeric, rate numeric)
language sql stable security definer set search_path = '' as $$
  select coalesce(l.mode, c.mode),
    case when l.product_id is not null then l.amount else f.amount end, coalesce(l.rate, f.rate)
  from public.products p
  left join naturecare_private.supervisor_pricing_products l
    on l.team_id = p_team and l.product_id = coalesce(p.family_id, p.id)
  left join naturecare_private.supervisor_category_prices f
    on f.team_id = p_team and f.category_id = p.category_id and f.product_id = coalesce(p.family_id, p.id)
  left join naturecare_private.supervisor_pricing_categories c
    on c.team_id = f.team_id and c.category_id = f.category_id
  where p.id = p_product and (l.product_id is not null or f.product_id is not null)
$$;

-- Catalogue and pricing writers use this lock order. Recheck the assignment
-- after waiting. Hold category, product and option rows through the final write.
create function naturecare_private.supervisor_pricing_lock(p_team uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform naturecare_private.my_team(p_team);
  perform pg_advisory_xact_lock(61371, 1);
  perform pg_advisory_xact_lock(61372, 1);
  -- Prevent reassignment while allowing catalogue triggers to check the team
  -- foreign key when a product is concurrently moved into a pinned category.
  perform 1 from public.sales_teams where id = p_team for no key update;
  perform naturecare_private.my_team(p_team);
  perform 1 from public.commerce_settings where id for share;
  perform 1 from public.product_categories order by id for share;
  perform 1 from public.products order by id for share;
end $$;

-- Snapshot at regular administration prices, one row per family. An inactive
-- first SKU may still have active options. A stock change does not invalidate a
-- review. A change to the set of available SKUs, a limit or a pin does.
create function naturecare_private.supervisor_pricing_meta(p_team uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  t public.sales_teams := naturecare_private.my_team(p_team);
  s public.commerce_settings;
  lines jsonb;
  skus jsonb;
  doc jsonb;
  presets jsonb;
begin
  if naturecare_private.supervisor_storefront_user() is distinct from t.supervisor_auth_id
    or naturecare_private.member_id() is not null then raise exception 'غير مسموح'; end if;
  select * into s from public.commerce_settings where id;
  if not found then raise exception 'لم تحدّد الإدارة حدود الهامش بعد'; end if;
  presets := naturecare_private.supervisor_effective_presets(s.supervisor_price_presets, s.supervisor_min, s.supervisor_max);

  with visible as (
    select coalesce(p.family_id, p.id) root, jsonb_agg(p.id order by p.id) members
    from public.products p join public.product_categories c on c.id = p.category_id and c.active
    where p.active and p.app_published and p.marketer_profit_cap is not null and p.archived_at is null
    group by coalesce(p.family_id, p.id)
  ), prices as (
    select p.id, coalesce(p.family_name, p.name) title, p.category_id, c.name category, p.price base,
      p.option_name is not null family, m.margin is not null custom, coalesce(m.margin, t.default_margin) rate,
      l.product_id is not null locked, v.members, pin.mode pin_mode, pin.amount pinned_amount,
      coalesce(m.pin_blocked, false) blocked
    from visible v join public.products p on p.id = v.root join public.product_categories c on c.id = p.category_id
    left join public.team_product_margins m on m.team_id = t.id and m.product_id = p.id
    left join naturecare_private.supervisor_pricing_products l on l.team_id = t.id and l.product_id = p.id
    left join lateral naturecare_private.supervisor_active_pin(t.id, p.id) pin on true
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'name', title, 'category_id', category_id, 'category', category,
      'family', family, 'base', base, 'custom', custom, 'locked', locked,
      'pin_mode', pin_mode, 'pinned_amount', pinned_amount,
      'margin', rate,
      'before', case when not blocked and rate between s.supervisor_min and s.supervisor_max
        then naturecare_private.supervisor_unit_price(base, rate) end)
      order by title, id), '[]'::jsonb), coalesce(jsonb_agg(members order by id), '[]'::jsonb)
    into lines, skus from prices;

  doc := jsonb_build_object('team_id', t.id, 'team', t.name, 'min', s.supervisor_min, 'max', s.supervisor_max,
    'margin', t.default_margin, 'products', lines, 'presets', presets,
    'locked_categories', coalesce((select jsonb_agg(l.category_id order by l.category_id)
      from naturecare_private.supervisor_pricing_categories l where l.team_id = t.id), '[]'::jsonb),
    'category_modes', coalesce((select jsonb_object_agg(l.category_id, l.mode)
      from naturecare_private.supervisor_pricing_categories l where l.team_id = t.id), '{}'::jsonb),
    'templates', coalesce((select jsonb_agg(jsonb_build_object(
        'id', x.id, 'category', x.category_id, 'name', x.name, 'rule',
        case when x.rule ->> 'kind' = 'bands' and x.rule -> 'rates' is distinct from presets -> (x.rule ->> 'preset')
          then x.rule || '{"preset":"custom"}'::jsonb else x.rule end)
        order by x.category_id, lower(x.name), x.id)
      from naturecare_private.supervisor_pricing_templates x where x.team_id = t.id), '[]'::jsonb));
  return doc || jsonb_build_object('revision', md5(jsonb_build_array(doc, skus, s.supervisor_price_presets)::text));
end $$;

-- Same media, categories, collections, family options and automatic rankings
-- as the personal catalogue. Take its base projection before personal point
-- campaigns, special offers and gifts, including when managing another team.
create function public.supervisor_pricing_book(p_team uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  meta jsonb := naturecare_private.supervisor_pricing_meta(p_team);
  doc jsonb := public.commerce_catalog_before_club();
begin
  return meta || jsonb_build_object('catalog', naturecare_private.with_options(doc || jsonb_build_object(
    'team_id', p_team, 'team', meta -> 'team', 'rankings', naturecare_private.ranking_settings(),
    'products', naturecare_private.with_rankings(doc -> 'products'))));
end $$;

-- Include every option when checking older clients. Erasing a category pin
-- never erases a product pin, or vice versa.
create function naturecare_private.supervisor_pricing_pins(p_team uuid)
returns table(product_id uuid) language sql stable security definer set search_path = '' as $$
  select p.id from public.products p
  where exists (select 1 from naturecare_private.supervisor_pricing_products l
    where l.team_id = p_team and l.product_id = coalesce(p.family_id, p.id))
    or exists (select 1 from naturecare_private.supervisor_pricing_categories c
      where c.team_id = p_team and c.category_id = p.category_id)
$$;

-- A saved rule and a one-off plan share the same optional switches. Treat
-- missing flags as defaults, while preserving explicit false on round-trip.
create function naturecare_private.supervisor_strategy_valid(p_rule jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_rule) = 'object' then coalesce(
    p_rule ->> 'kind' = 'strategy' and p_rule ->> 'strategy' in ('balanced','boost','fast')
    and p_rule - array['kind','strategy','coreOnly','lowerOnly'] = '{}'::jsonb
    and (not (p_rule ? 'coreOnly') or jsonb_typeof(p_rule -> 'coreOnly') = 'boolean')
    and (not (p_rule ? 'lowerOnly') or jsonb_typeof(p_rule -> 'lowerOnly') = 'boolean'), false)
  else false end
$$;

create function public.supervisor_pricing_preference(p_team uuid, p_change jsonb, p_revision text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  book jsonb;
  op text := p_change ->> 'kind';
  target uuid;
  pin boolean;
  pin_mode text := coalesce(p_change ->> 'mode', 'rate');
  existing_mode text;
  affected uuid[];
  root_id uuid;
  template_name text;
  rule jsonb := p_change -> 'rule';
  rate numeric;
  selection jsonb;
begin
  perform naturecare_private.supervisor_pricing_lock(p_team);
  book := naturecare_private.supervisor_pricing_meta(p_team);
  if p_revision is distinct from (book ->> 'revision') then
    raise exception 'تغيّر التسعير منذ المعاينة، راجعي الأسعار الجديدة قبل الحفظ';
  end if;
  if jsonb_typeof(p_change) is distinct from 'object' then raise exception 'راجعي إعدادات التسعير'; end if;
  if op in ('product', 'category') then
    if jsonb_typeof(p_change -> 'locked') is distinct from 'boolean'
      or p_change - array['kind','id','locked','mode'] <> '{}'::jsonb
      or (p_change ? 'mode' and jsonb_typeof(p_change -> 'mode') is distinct from 'string')
      or pin_mode not in ('amount','rate') then raise exception 'راجعي طريقة التثبيت'; end if;
    pin := (p_change ->> 'locked')::boolean;
    if op = 'product' then
      select (r ->> 'id')::uuid into target from jsonb_array_elements(book -> 'products') r
        where r ->> 'id' = p_change ->> 'id';
      if target is null then raise exception 'اختاري منتجاً منشوراً أو أصل العائلة'; end if;
      select l.mode into existing_mode from naturecare_private.supervisor_pricing_products l
        where l.team_id = p_team and l.product_id = target;
    else
      select c.id into target from public.product_categories c where c.id::text = p_change ->> 'id' and c.active;
      if target is null then raise exception 'اختاري تصنيفاً متاحاً'; end if;
      select l.mode into existing_mode from naturecare_private.supervisor_pricing_categories l
        where l.team_id = p_team and l.category_id = target;
    end if;
    -- Retrying a pin must never take a fresh snapshot after a price change.
    if pin and existing_mode is not null and existing_mode <> pin_mode then
      raise exception 'ألغِي التثبيت أولاً لتغيير طريقته'; end if;
    if pin = (existing_mode is not null) then return public.supervisor_pricing_book(p_team); end if;
    if pin then
      select coalesce(jsonb_agg(r), '[]'::jsonb) into selection from jsonb_array_elements(book -> 'products') r
        where r ->> (case when op = 'product' then 'id' else 'category_id' end) = target::text;
      if jsonb_array_length(selection) = 0 then raise exception 'لا توجد منتجات متاحة للتثبيت في هذا التصنيف'; end if;
      if exists (select 1 from jsonb_array_elements(selection) r where r ->> 'before' is null) then
        raise exception 'السعر غير متاح للتثبيت. راجعي حدود الإدارة والربح بعد التقريب';
      end if;
      -- Snapshot the actual profit on a whole-SYP price. A rate on a bound
      -- can round to a cash amount beyond it. Never silently change that sum.
      if pin_mode = 'amount' and exists (
        select 1 from jsonb_to_recordset(selection) x(base numeric, "before" numeric)
        where x.base <= 0 or 100 * (x."before" - x.base) not between
          x.base * (book ->> 'min')::numeric and x.base * (book ->> 'max')::numeric
      ) then raise exception 'لا يمكن تثبيت المبلغ الحالي ضمن حدود الإدارة. اختاري نسبة ثابتة أو عدّلي الربح'; end if;
      select array_agg((r ->> 'id')::uuid order by r ->> 'id') into affected from jsonb_array_elements(selection) r;
      if op = 'product' then
        insert into naturecare_private.supervisor_pricing_products(team_id, product_id, mode, amount, rate)
          select p_team, x.id, pin_mode, case when pin_mode = 'amount' then x."before" - x.base end, x.margin
          from jsonb_to_recordset(selection) x(id uuid, base numeric, "before" numeric, margin numeric);
      else
        insert into naturecare_private.supervisor_pricing_categories(team_id, category_id, mode)
          values (p_team, target, pin_mode);
        insert into naturecare_private.supervisor_category_prices(team_id, category_id, product_id, amount, rate)
          select p_team, target, x.id, case when pin_mode = 'amount' then x."before" - x.base end, x.margin
          from jsonb_to_recordset(selection) x(id uuid, base numeric, "before" numeric, margin numeric);
      end if;
    elsif op = 'product' then
      affected := array[target];
      delete from naturecare_private.supervisor_pricing_products where team_id = p_team and product_id = target;
    else
      -- Include concealed members of this category. They may become visible
      -- again after the release, and must not keep an orphaned blocked flag.
      select array_agg(product_id order by product_id) into affected from naturecare_private.supervisor_category_prices
        where team_id = p_team and category_id = target;
      delete from naturecare_private.supervisor_pricing_categories where team_id = p_team and category_id = target;
    end if;
    foreach root_id in array coalesce(affected, '{}'::uuid[]) loop
      perform naturecare_private.supervisor_reprice_pins(p_team, root_id);
    end loop;
  elsif op = 'save' then
    -- Only explicit JSON null means the whole gallery. Missing and malformed
    -- category IDs must never silently turn a template into a team-wide one.
    if jsonb_typeof(p_change -> 'category') = 'null' then
      target := null;
    else
      select c.id into target from public.product_categories c where c.id::text = p_change ->> 'category' and c.active;
      if target is null then raise exception 'اختاري تصنيفاً متاحاً'; end if;
    end if;
    template_name := regexp_replace(p_change ->> 'name', '^\s+|\s+$', '', 'g');
    if jsonb_typeof(p_change -> 'name') is distinct from 'string' or length(template_name) not between 1 and 60
      or template_name ~ '[[:cntrl:]]' then raise exception 'اكتبي اسم القالب من حرف إلى 60 حرفاً'; end if;
    if jsonb_typeof(rule) is distinct from 'object' or p_change - array['kind','category','name','rule'] <> '{}'::jsonb then
      raise exception 'راجعي قاعدة القالب'; end if;
    if rule ->> 'kind' = 'percent' and jsonb_typeof(rule -> 'rate') = 'number'
      and rule - array['kind','rate'] = '{}'::jsonb then
      rate := (rule ->> 'rate')::numeric;
      if rate not between (book ->> 'min')::numeric and (book ->> 'max')::numeric or round(rate, 2) <> rate then
        raise exception 'الهامش خارج حدود الإدارة أو يتجاوز منزلتين عشريتين'; end if;
    elsif rule ->> 'kind' = 'bands' then
      if not naturecare_private.supervisor_bands_valid(rule, book) then
        raise exception 'راجعي نسب الشرائح الست في القالب وحدود الربح واقتراح الإدارة'; end if;
    elsif not naturecare_private.supervisor_strategy_valid(rule) then
      raise exception 'اختاري نسبة أو استراتيجية تسعير للقالب';
    end if;
    insert into naturecare_private.supervisor_pricing_templates(team_id, category_id, name, rule)
      values (p_team, target, template_name, rule)
      on conflict (team_id, category_id, lower(name)) do update set name = excluded.name, rule = excluded.rule;
  elsif op = 'delete' and p_change - array['kind','id'] = '{}'::jsonb then
    delete from naturecare_private.supervisor_pricing_templates where team_id = p_team and id::text = p_change ->> 'id';
    if not found then raise exception 'القالب غير موجود في هذا الفريق'; end if;
  else
    raise exception 'راجعي إعدادات التسعير';
  end if;
  return public.supervisor_pricing_book(p_team);
end $$;

-- Old phone versions can still set a group rate or reset all exceptions.
-- Never allow those calls to edit a protected family via one of its options.
create or replace function public.commerce_set_margins(p_team uuid, p_products uuid[], p_margin numeric)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform naturecare_private.supervisor_pricing_lock(p_team);
  if not exists (select 1 from public.commerce_settings where id
    and p_margin between supervisor_min and supervisor_max and round(p_margin, 2) = p_margin) then
    raise exception 'النسبة خارج حدود ربح المشرفة أو تتجاوز منزلتين عشريتين'; end if;
  if p_products is null then
    update public.sales_teams set default_margin = p_margin where id = p_team;
    delete from public.team_product_margins m using public.products p
      where m.team_id = p_team and m.product_id = p.id and p.family_id is null
        and m.product_id not in (select product_id from naturecare_private.supervisor_pricing_pins(p_team));
  else
    if cardinality(p_products) not between 1 and 1000 or array_position(p_products, null) is not null then
      raise exception 'اختر منتجات صحيحة'; end if;
    if exists (select 1 from naturecare_private.supervisor_pricing_pins(p_team) where product_id = any(p_products)) then
      raise exception 'ألغِي تثبيت المنتج أو تصنيفه قبل تغيير هامشه'; end if;
    insert into public.team_product_margins(team_id, product_id, margin)
      select p_team, p, p_margin from (select distinct unnest(p_products) p) ids
      on conflict (team_id, product_id) do update set margin = excluded.margin, pin_blocked = false;
  end if;
end $$;

create or replace function public.supervisor_apply_pricing(
  p_team uuid, p_scope text, p_products uuid[], p_margin numeric, p_revision text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare review jsonb;
begin
  if p_scope is null or p_scope not in ('default','selected','inherit') then raise exception 'حدّدي طريقة التسعير'; end if;
  perform naturecare_private.supervisor_pricing_lock(p_team);
  review := public.supervisor_team_pricing(p_team, p_scope, p_products, p_margin);
  if p_revision is distinct from (review ->> 'revision') then
    raise exception 'تغيّر التسعير منذ المعاينة، راجعي الأسعار الجديدة قبل الحفظ'; end if;
  if exists (select 1 from jsonb_array_elements(review -> 'products') item where item ->> 'after' is null) then
    raise exception 'سعر المسوّقة بعد التقريب يحتاج مراجعة';
  end if;
  if p_scope = 'default' then
    perform public.staff_set_default_margin(p_team, p_margin);
  elsif p_scope = 'selected' then
    perform public.commerce_set_margins(p_team, p_products, p_margin);
  else
    if exists (select 1 from naturecare_private.supervisor_pricing_pins(p_team) where product_id = any(p_products)) then
      raise exception 'ألغِي تثبيت المنتج أو تصنيفه قبل تغيير هامشه'; end if;
    delete from public.team_product_margins where team_id = p_team and product_id = any(p_products);
  end if;
  return jsonb_build_object('team_id', p_team, 'scope', p_scope, 'revision', p_revision, 'margin', review -> 'proposed');
end $$;

revoke all on function naturecare_private.supervisor_unit_price(numeric,numeric),
  naturecare_private.supervisor_rates_valid(jsonb,numeric,numeric),
  naturecare_private.supervisor_presets_valid(jsonb,numeric,numeric),
  naturecare_private.supervisor_effective_presets(jsonb,numeric,numeric),
  naturecare_private.supervisor_bands_valid(jsonb,jsonb),
  naturecare_private.supervisor_strategy_valid(jsonb),
  naturecare_private.supervisor_active_pin(uuid,uuid),
  naturecare_private.supervisor_pricing_lock(uuid), naturecare_private.supervisor_pricing_meta(uuid),
  naturecare_private.supervisor_pricing_pins(uuid) from public, anon, authenticated;
revoke all on function public.supervisor_pricing_book(uuid), public.supervisor_pricing_preference(uuid,jsonb,text) from public, anon;
grant execute on function public.supervisor_pricing_book(uuid), public.supervisor_pricing_preference(uuid,jsonb,text) to authenticated;
notify pgrst, 'reload schema';
commit;
