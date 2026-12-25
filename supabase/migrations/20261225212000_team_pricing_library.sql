-- «ساعدني» and «قوالبي» for a team's prices (owner's brief, 25 December 2026): the templates were already one library per
-- team on the server; they gain a version and a last use, and one tap applies and saves in one operation. The rates, the
-- limits, the pins and the writing stay those of supervisor_price_apply(). Installed apps keep their calls.
-- Rollback: docs/verification/20261225212000-rollback.sql.
begin;
set local lock_timeout = '5s';

alter table naturecare_private.supervisor_pricing_templates
  add column version integer not null default 1,
  add column created_at timestamptz not null default pg_catalog.now(),
  add column updated_at timestamptz not null default pg_catalog.now(),
  add column last_used_at timestamptz;

-- Whoever writes new rates, an installed app included, makes a new version; a new name does not.
create function naturecare_private.supervisor_template_version() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.rule is distinct from old.rule then new.version := old.version + 1; end if;
  if (new.rule, new.name, new.category_id) is distinct from (old.rule, old.name, old.category_id) then new.updated_at := pg_catalog.now(); end if;
  return new;
end $$;
revoke all on function naturecare_private.supervisor_template_version() from public, anon, authenticated;
create trigger supervisor_template_version before update on naturecare_private.supervisor_pricing_templates
  for each row execute function naturecare_private.supervisor_template_version();

create table naturecare_private.supervisor_applied_rates (
  team_id uuid not null references public.sales_teams(id) on delete cascade,
  scope text not null,
  doc jsonb not null,
  applied_at timestamptz not null default pg_catalog.clock_timestamp(),
  primary key (team_id, scope)
);
alter table naturecare_private.supervisor_applied_rates enable row level security;
revoke all on naturecare_private.supervisor_applied_rates from public, anon, authenticated;

create function naturecare_private.supervisor_library(p_team uuid) returns jsonb
language sql stable set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
    'library', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', x.id, 'category', x.category_id, 'name', x.name, 'rule', x.rule,
        'version', x.version, 'updated_at', x.updated_at, 'last_used_at', x.last_used_at) order by x.last_used_at desc nulls last, x.created_at desc, x.id)
      from naturecare_private.supervisor_pricing_templates x where x.team_id = p_team), '[]'::jsonb),
    'applied', coalesce((select pg_catalog.jsonb_object_agg(a.scope, a.doc || pg_catalog.jsonb_build_object('at', a.applied_at))
      from naturecare_private.supervisor_applied_rates a where a.team_id = p_team), '{}'::jsonb))
$$;
revoke all on function naturecare_private.supervisor_library(uuid) from public, anon, authenticated;

create function public.supervisor_pricing_desk(p_team uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  return public.supervisor_pricing_book(p_team) || naturecare_private.supervisor_library(p_team);
end $$;

-- Null when it is written, or why it waits for her decision. The rule was checked by the caller.
create function naturecare_private.supervisor_template_write(p_team uuid, p jsonb, p_category uuid, p_rule jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare title text := pg_catalog.regexp_replace(p ->> 'name', '^\s+|\s+$', '', 'g'); target uuid := (p ->> 'id')::uuid;
  t naturecare_private.supervisor_pricing_templates; twin naturecare_private.supervisor_pricing_templates;
  card jsonb;
begin
  if pg_catalog.jsonb_typeof(p -> 'name') is distinct from 'string' or char_length(title) not between 1 and 60 or title ~ '[[:cntrl:]]' then
    raise exception 'اكتبي اسم القالب من حرف إلى 60 حرفاً';
  end if;
  if target is null then raise exception 'راجعي القالب'; end if;
  select * into t from naturecare_private.supervisor_pricing_templates where id = target;
  if t.id is not null and t.team_id <> p_team then raise exception 'القالب غير موجود في هذا الفريق'; end if;
  if t.id is not null and p ->> 'version' is null and t.name = title and t.rule = p_rule and t.category_id is not distinct from p_category then return null; end if;
  if t.id is null and p ->> 'version' is not null then return '{"status":"template_gone"}'::jsonb; end if;
  if t.id is not null and t.version::text is distinct from p ->> 'version' then return '{"status":"template_changed"}'::jsonb; end if;
  select * into twin from naturecare_private.supervisor_pricing_templates x
    where x.team_id = p_team and x.category_id is not distinct from p_category and lower(x.name) = lower(title) and x.id <> target;
  if twin.id is not null then
    if (p ->> 'replace')::uuid is distinct from twin.id then
      card := pg_catalog.jsonb_build_object('id', twin.id, 'name', twin.name, 'rule', twin.rule, 'category', twin.category_id, 'version', twin.version);
      return pg_catalog.jsonb_build_object('status', 'name_taken', 'template', card);
    end if;
    update naturecare_private.supervisor_pricing_templates set name = title, rule = p_rule where id = twin.id;
    delete from naturecare_private.supervisor_pricing_templates where id = t.id;
  elsif t.id is not null then
    update naturecare_private.supervisor_pricing_templates set name = title, rule = p_rule, category_id = p_category where id = t.id;
  else
    if (select count(*) from naturecare_private.supervisor_pricing_templates x where x.team_id = p_team) >= 60 then
      raise exception 'مكتبة الفريق ممتلئة. احذفي قالباً لا تستعملينه أولاً.';
    end if;
    insert into naturecare_private.supervisor_pricing_templates(id, team_id, category_id, name, rule) values (target, p_team, p_category, title, p_rule);
  end if;
  return null;
end $$;
revoke all on function naturecare_private.supervisor_template_write(uuid, jsonb, uuid, jsonb) from public, anon, authenticated;

-- The tiers of a six-rate rule that today's administration limits refuse.
create function naturecare_private.supervisor_rate_limits(p_rule jsonb, p_meta jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('tier', n - 1, 'min', p_meta -> 'min', 'max', p_meta -> 'max') order by n)
  from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(p_rule -> 'rates') = 'array' then p_rule -> 'rates'
      when p_rule ->> 'kind' = 'percent' then pg_catalog.jsonb_build_array(p_rule -> 'rate') else '[]'::jsonb end) with ordinality x(r, n)
  where pg_catalog.jsonb_typeof(r) = 'number' and r::numeric not between (p_meta ->> 'min')::numeric and (p_meta ->> 'max')::numeric
$$;
-- A template keeps the rates it froze: once the administration's suggestion moved, they are her own rates.
create function naturecare_private.supervisor_settled_rule(p_rule jsonb, p_meta jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select case when p_rule ->> 'kind' = 'bands' and p_rule -> 'rates' is distinct from p_meta -> 'presets' -> (p_rule ->> 'preset')
    then p_rule || '{"preset":"custom"}'::jsonb else p_rule end
$$;
revoke all on function naturecare_private.supervisor_rate_limits(jsonb, jsonb), naturecare_private.supervisor_settled_rule(jsonb, jsonb)
  from public, anon, authenticated;

create function public.supervisor_pricing_template(p_team uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare meta jsonb; answer jsonb; rule jsonb := p -> 'rule'; t naturecare_private.supervisor_pricing_templates; category uuid := (p ->> 'category')::uuid;
begin
  perform naturecare_private.supervisor_pricing_lock(p_team);
  meta := naturecare_private.supervisor_pricing_meta(p_team);
  select * into t from naturecare_private.supervisor_pricing_templates where id = (p ->> 'id')::uuid and team_id = p_team;
  if p ->> 'action' = 'save' then
    if not (p ? 'category') or (category is not null and not exists (select 1 from public.product_categories c where c.id = category and c.active)) then
      raise exception 'اختاري تصنيفاً متاحاً';
    end if;
    -- New rates obey today's limits. A new name on the rates it already has is no price.
    if t.id is null or t.rule is distinct from rule then
      rule := naturecare_private.supervisor_settled_rule(rule, meta);
      answer := naturecare_private.supervisor_rate_limits(rule, meta);
      if answer is not null then
        return public.supervisor_pricing_desk(p_team) || pg_catalog.jsonb_build_object('status', 'limits', 'tiers', answer);
      end if;
      if naturecare_private.supervisor_bands_valid(rule, meta) is not true then raise exception 'راجعي نسب الشرائح الست'; end if;
    end if;
    answer := naturecare_private.supervisor_template_write(p_team, p, category, rule);
  elsif p ->> 'action' = 'delete' then
    if t.id is not null and t.version::text is distinct from p ->> 'version' then answer := '{"status":"template_changed"}'::jsonb;
    else delete from naturecare_private.supervisor_pricing_templates where id = t.id; end if;
  else
    raise exception 'راجعي العملية';
  end if;
  return public.supervisor_pricing_desk(p_team) || coalesce(answer, '{"status":"ok"}'::jsonb);
end $$;

create function public.supervisor_apply_rates(p_team uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor_id uuid := naturecare_private.sales_actor(); op_id uuid := (p ->> 'op')::uuid; request text := pg_catalog.md5(p_team::text || (p - 'op')::text);
  known naturecare_private.seller_pricing_operations; t naturecare_private.supervisor_pricing_templates; category uuid := (p ->> 'category')::uuid;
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

  review := naturecare_private.supervisor_pricing_preview(meta, rule || pg_catalog.jsonb_build_object('category', category));
  select count(*) into moving from pg_catalog.jsonb_array_elements(review -> 'rows') r
    where not (r ->> 'protected')::boolean and r -> 'after' is distinct from r -> 'before';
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
  result := pg_catalog.jsonb_build_object('status', 'ok', 'count', moving, 'saved', saving is not null);
  perform naturecare_private.seller_operation_done(actor_id, op_id, request, result);
  return public.supervisor_pricing_desk(p_team) || result;
end $$;

-- The writing of supervisor_price_apply(), for a review computed under the lock its caller holds.
create function naturecare_private.supervisor_write_rates(p_team uuid, p_plan jsonb, p_review jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  if p_plan ->> 'kind' = 'percent' and p_plan ->> 'category' is null then
    perform public.staff_set_default_margin(p_team, (p_plan ->> 'rate')::numeric);
    delete from public.team_product_margins m using pg_catalog.jsonb_to_recordset(p_review -> 'rows') x(id uuid, protected boolean)
      where m.team_id = p_team and m.product_id = x.id and not x.protected;
  else
    insert into public.team_product_margins as m (team_id, product_id, margin)
      select p_team, id, margin from pg_catalog.jsonb_to_recordset(p_review -> 'rows') x(id uuid, margin numeric, protected boolean) where not protected order by id
    on conflict (team_id, product_id) do update set margin = excluded.margin, pin_blocked = false
      where m.margin is distinct from excluded.margin or m.pin_blocked;
  end if;
end $$;
revoke all on function naturecare_private.supervisor_write_rates(uuid, jsonb, jsonb) from public, anon, authenticated;

revoke all on function public.supervisor_pricing_desk(uuid), public.supervisor_pricing_template(uuid, jsonb), public.supervisor_apply_rates(uuid, jsonb)
  from public, anon;
grant execute on function public.supervisor_pricing_desk(uuid), public.supervisor_pricing_template(uuid, jsonb), public.supervisor_apply_rates(uuid, jsonb)
  to authenticated;
notify pgrst, 'reload schema';
commit;
