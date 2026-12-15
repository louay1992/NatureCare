-- «أثر تسعيري على الزبون» (docs/customer-app-plan.ar.md §5.3), corrected: the impact a supervisor reviews before a new
-- margin is what her members' customers see now and will see after it, nothing else. 20261216050000 counted every
-- saved profit of every approved member, so a member who never published, one who stopped her showcase, a product
-- hidden there, and a profit saved after her last publish all appeared as customers' prices.
--
-- Now:
-- - «products» and «summary» come from the published version of each active showcase: its visible products and
--   options, at the profits frozen by her last publish, on her team's catalogue (prices and current discounts).
-- - «draft» shows apart what her saved profits would make customers pay after her next publish, for each showcase
--   that can still be published (not stopped), without the products hidden in its draft.
-- - The prices after the margin are read from the catalogue with the plan applied inside a subtransaction that is then
--   rolled back, so options, discounts and rounding are exactly the catalogue's; nothing of the plan is kept.
-- - A product leaves a member's showcase when none of its options fits the new ceiling («withdrawn»), and loses an
--   option when some do not («partial»). A rise is flagged above the administration's limit, not at it.

-- The prices customers see in one showcase's lines (naturecare_private.showcase_lines): per option, its live price on
-- the published showcase, or its price after the next publish (a product not hidden in the draft, a valid profit).
create function naturecare_private.showcase_impact_prices(p_lines jsonb, p_draft boolean)
returns table(card text, sku text, price numeric)
language sql immutable set search_path = '' as $$
  select l ->> 'id', s ->> 'id', (s ->> case when p_draft then 'customer_price' else 'live_price' end)::numeric
  from pg_catalog.jsonb_array_elements(p_lines) l
  cross join lateral pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_array_length(l -> 'skus') > 0
    then l -> 'skus' else pg_catalog.jsonb_build_array(l) end) s
  where (not p_draft or l ->> 'status' <> 'hidden')
    and s ->> case when p_draft then 'customer_price' else 'live_price' end is not null
$$;

-- Every option a customer sees in one showcase, with its price now and after the plan (null once it leaves).
create function naturecare_private.showcase_impact_pairs(p_scope text, p_member uuid, p_now jsonb, p_after jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('scope', p_scope, 'member', p_member,
    'card', b.card, 'sku', b.sku, 'was', b.price, 'now', a.price)), '[]'::jsonb)
  from naturecare_private.showcase_impact_prices(p_now, p_scope = 'draft') b
  left join naturecare_private.showcase_impact_prices(p_after, p_scope = 'draft') a on a.sku = b.sku
$$;

-- One scope's products and summary, from its pairs and the plan's reviewed rows.
create function naturecare_private.showcase_impact_report(p_pairs jsonb, p_scope text, p_rows jsonb, p_warn numeric)
returns jsonb language sql immutable set search_path = '' as $$
  with p as (
    select * from pg_catalog.jsonb_to_recordset(p_pairs) x(scope text, member uuid, card text, sku text, was numeric, now numeric)
    where x.scope = p_scope),
  changed as (select card from p group by card having bool_or(now is distinct from was)),
  member_cards as (
    select p.card, p.member, bool_and(p.now is null) gone, bool_or(p.now is null) lost
    from p join changed using (card) group by p.card, p.member),
  per as (
    select p.card id, count(distinct p.member) members,
      pg_catalog.jsonb_build_object('min', min(p.was), 'max', max(p.was)) customer_before,
      case when bool_and(p.now is null) then null
        else pg_catalog.jsonb_build_object('min', min(p.now), 'max', max(p.now)) end customer_after,
      max(round(100 * (p.now - p.was) / p.was, 2)) filter (where p.now is not null) rise,
      (select count(*) from member_cards m where m.card = p.card and m.gone) withdrawn,
      (select count(*) from member_cards m where m.card = p.card and m.lost and not m.gone) partial
    from p join changed using (card) group by p.card),
  rows as (
    select per.*, (r ->> 'before')::numeric before, (r ->> 'after')::numeric after, coalesce(per.rise > p_warn, false) warn
    from per left join pg_catalog.jsonb_array_elements(p_rows) r on r ->> 'id' = per.id)
  select pg_catalog.jsonb_build_object(
    'products', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', id, 'before', before, 'after', after,
        'members', members, 'withdrawn', withdrawn, 'partial', partial, 'customer_before', customer_before,
        'customer_after', customer_after, 'rise', rise, 'warn', warn) order by withdrawn desc, rise desc nulls last, id)
      from rows), '[]'::jsonb),
    'summary', pg_catalog.jsonb_build_object(
      'products', (select count(*) from rows),
      'members', (select count(distinct member) from member_cards),
      'rising', (select count(*) from rows where warn),
      'withdrawn', (select coalesce(sum(withdrawn), 0) from rows),
      'withdrawn_members', (select count(distinct member) from member_cards where gone),
      'partial', (select coalesce(sum(partial), 0) from rows)))
$$;

-- The plan's own review (supervisor_price_plan: her team, the same revision), then each showcase of her team before and
-- after it. Volatile: the plan is applied inside a subtransaction and always rolled back.
create or replace function public.supervisor_price_impact(p_team uuid, p_plan jsonb, p_revision text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  review jsonb := public.supervisor_price_plan(p_team, p_plan, p_revision);
  warn numeric := coalesce((select s.customer_rise_warn from public.commerce_settings s where s.id), 10);
  viewer uuid; before_catalog jsonb; after_catalog jsonb; pairs jsonb := '[]'; m record;
  live jsonb; hidden jsonb; published jsonb; draft jsonb;
  empty jsonb := '{"products":[],"summary":{"products":0,"members":0,"rising":0,"withdrawn":0,"withdrawn_members":0,"partial":0}}';
begin
  select id into viewer from public.marketer_memberships where team_id = p_team and status = 'approved' order by id limit 1;
  if viewer is null or not exists (select 1 from pg_catalog.jsonb_array_elements(review -> 'rows') r
      where not (r ->> 'protected')::boolean and (r ->> 'before') is distinct from (r ->> 'after')) then
    return pg_catalog.jsonb_build_object('warn', warn, 'draft', empty) || empty;
  end if;

  perform naturecare_private.team_view_begin(viewer);
  before_catalog := naturecare_private.storefront_catalog();
  perform naturecare_private.team_view_end();
  begin
    perform public.supervisor_price_apply(p_team, p_plan, review ->> 'revision');
    perform naturecare_private.team_view_begin(viewer);
    after_catalog := naturecare_private.storefront_catalog();
    perform naturecare_private.team_view_end();
    raise sqlstate 'NCDRY';
  exception when sqlstate 'NCDRY' then null;
  end;

  for m in select mm.id, st.status, st.published_revision, sc.prices, sc.draft, sc.published
    from public.marketer_memberships mm
    join public.seller_stores st on st.seller_auth_id = mm.auth_user_id
    join public.seller_showcases sc on sc.store_id = st.id
    where mm.team_id = p_team and mm.status = 'approved' and st.status in ('draft', 'active') loop
    live := m.published -> 'hidden';
    if m.status = 'active' and m.published_revision > 0 then
      pairs := pairs || naturecare_private.showcase_impact_pairs('published', m.id,
        naturecare_private.showcase_lines(before_catalog, '{}', m.prices, live, live, true),
        naturecare_private.showcase_lines(after_catalog, '{}', m.prices, live, live, true));
    end if;
    hidden := m.draft -> 'hidden';
    pairs := pairs || naturecare_private.showcase_impact_pairs('draft', m.id,
      naturecare_private.showcase_lines(before_catalog, naturecare_private.member_profits(m.id), m.prices, hidden, live,
        m.published_revision > 0),
      naturecare_private.showcase_lines(after_catalog, naturecare_private.member_profits(m.id), m.prices, hidden, live,
        m.published_revision > 0));
  end loop;

  published := naturecare_private.showcase_impact_report(pairs, 'published', review -> 'rows', warn);
  draft := naturecare_private.showcase_impact_report(pairs, 'draft', review -> 'rows', warn);
  return pg_catalog.jsonb_build_object('warn', warn, 'draft', draft) || published;
end $$;

revoke all on function naturecare_private.showcase_impact_prices(jsonb, boolean),
  naturecare_private.showcase_impact_pairs(text, uuid, jsonb, jsonb),
  naturecare_private.showcase_impact_report(jsonb, text, jsonb, numeric) from public, anon, authenticated;
revoke all on function public.supervisor_price_impact(uuid, jsonb, text) from public, anon;
grant execute on function public.supervisor_price_impact(uuid, jsonb, text) to authenticated;
