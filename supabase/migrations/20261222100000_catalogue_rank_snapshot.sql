-- Nightly rank snapshot for the seller catalogues (catalogue-delta spec §5.1 and §8; owner decision of 19 December 2026:
-- «الأكثر طلباً» and «وصل حديثاً» do not need to be live and are recomputed once a night, so that nothing loads the
-- system during the working day). The marketer catalogue, the supervisor storefront and every view built on them
-- (customer store, showcases, saved profits) read their ranks and their ranking settings from a snapshot per audience:
-- each team for its marketers, and BASE for supervisors (whose list has no team check). The snapshot is computed by the
-- old live ranking itself, over the audience's own visible list in catalogue order, so it is exact by construction and
-- every catalogue answers exactly as before right after this migration. The console and the supervisor's pricing book
-- keep the live ranking. refresh_catalogue_ranks() rebuilds the snapshot (the nightly job comes in a later migration)
-- and logs a `k` change for every (audience, family) whose shown badges move and an `o` change when the settings
-- moved, so the apps fetch only those after the night. Owner correction of the same evening (spec §20.2): a product
-- published during the day is «new» at once, ahead of the night's «new» list; only the expiry of «new» and the
-- best-seller ranks wait for the night. Nothing here is reachable by a client role.

-- The old live ranking keeps its body under a new name; the console and the pricing book call it by that name.
alter function naturecare_private.with_rankings(jsonb) rename to with_rankings_live;

-- The change log of the change-only sync (spec §3). Insert-only; read only by the sync functions of later migrations.
create table naturecare_private.catalogue_changes (
  xid xid8 not null default pg_catalog.pg_current_xact_id(),
  at timestamptz not null default pg_catalog.now(),
  kind "char" not null check (kind in ('p','m','k','t','g','u','r','a','A','o','L')),
  key uuid,
  aud uuid,
  ord boolean not null default false
);
create index catalogue_changes_xid on naturecare_private.catalogue_changes (xid);

-- The ranks of each audience's families, and the ranking settings they were built with.
create table naturecare_private.catalogue_ranks (
  aud uuid not null, fam uuid not null, popular_rank integer, fresh_rank integer,
  primary key (aud, fam)
);
create table naturecare_private.catalogue_rank_state (
  aud uuid primary key, settings jsonb not null, built_at timestamptz not null
);
alter table naturecare_private.catalogue_changes enable row level security;
alter table naturecare_private.catalogue_ranks enable row level security;
alter table naturecare_private.catalogue_rank_state enable row level security;
revoke all on naturecare_private.catalogue_changes, naturecare_private.catalogue_ranks,
  naturecare_private.catalogue_rank_state from public, anon, authenticated;

-- The viewer's audience: the team of the marketer the catalogue is computed for (her own, a customer store's or a
-- supervisor's team view), else BASE.
create function naturecare_private.catalogue_audience() returns uuid
language sql stable security definer set search_path = '' as $$
  select coalesce((select m.team_id from public.marketer_memberships m where m.id = naturecare_private.member_id()),
    '00000000-0000-4000-8000-00000000000b'::uuid)
$$;

-- The ranking settings the viewer's ranks were built with, so the badges and their windows change together at night.
create function naturecare_private.catalogue_rank_settings() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select s.settings from naturecare_private.catalogue_rank_state s
    where s.aud = naturecare_private.catalogue_audience()), naturecare_private.ranking_settings())
$$;

-- Owner correction of 19 December 2026 evening (spec §20.2): a product published during the day is «new» at once.
-- These are the families published since the audience's last nightly build that the live rule would call new (head
-- published within new_days, not part of the initial catalogue, the «new» list switched on) and that the audience can
-- see: at least one member passes the audience's visibility filter, the same filter refresh_catalogue_ranks applies.
-- It reads only the heads published since the night (index catalogue_published_heads), never the whole catalogue.
create index catalogue_published_heads on public.products (published_at) where family_id is null;
create function naturecare_private.catalogue_fresh_since_night(p_aud uuid)
returns table (fam uuid, published_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select h.id, h.published_at
  from naturecare_private.catalogue_rank_state st
    join public.products h on h.family_id is null and h.published_at > st.built_at
      and h.published_at > pg_catalog.now() - pg_catalog.make_interval(days => (st.settings->>'new_days')::integer)
  where st.aud = p_aud and (st.settings->>'new_count')::integer > 0
    and not exists (select 1 from naturecare_private.initial_catalogue x where x.product_id = h.id)
    and exists (
      select 1 from public.products p join public.product_categories c on c.id = p.category_id and c.active
        left join public.sales_teams t on t.id = p_aud and p_aud <> '00000000-0000-4000-8000-00000000000b'::uuid
        join public.commerce_settings s on s.id
        left join public.team_product_margins m on m.team_id = t.id and m.product_id = p.id
      where (p.id = h.id or p.family_id = h.id)
        and p.active and p.app_published and p.archived_at is null and p.marketer_profit_cap is not null
        and (p_aud = '00000000-0000-4000-8000-00000000000b'::uuid or naturecare_private.team_price_valid(p.price,
          coalesce(m.margin, t.default_margin), m.pin_blocked, s.supervisor_min, s.supervisor_max)))
  order by h.published_at desc, h.id
$$;

-- The ranks an audience is shown: the night's best sellers as built; the night's «new» list, after the families
-- published since then, which come first, newest first (the live rule orders the new by published_at desc). A family
-- already new in the snapshot keeps its place. «new» never expires during the day: only the night trims the list to
-- new_count and new_days. It does not depend on the list it is asked for, so a subset gets the full list's badges.
create function naturecare_private.catalogue_audience_ranks(p_aud uuid)
returns table (fam uuid, popular_rank integer, fresh_rank integer)
language sql stable security definer set search_path = '' as $$
  with k as materialized (
    select r.fam, r.popular_rank, r.fresh_rank from naturecare_private.catalogue_ranks r where r.aud = p_aud
  ), n as materialized (
    select f.fam, (pg_catalog.row_number() over (order by f.published_at desc, f.fam))::integer rk
    from naturecare_private.catalogue_fresh_since_night(p_aud) f
    where not exists (select 1 from k where k.fam = f.fam and k.fresh_rank is not null)
  )
  select coalesce(k.fam, n.fam), k.popular_rank, coalesce(n.rk, k.fresh_rank + (select count(*)::integer from n))
  from k full join n on n.fam = k.fam
$$;

-- The seller layer's ranking: the same keys as the live one, from the viewer's audience ranks. No row: not ranked,
-- not new.
create function naturecare_private.with_rankings(p_products jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  with k as materialized (
    select * from naturecare_private.catalogue_audience_ranks(naturecare_private.catalogue_audience())
  ),
  ps as materialized (
    select e.p, e.ord, coalesce(pr.family_id, (e.p->>'id')::uuid) fam
    from jsonb_array_elements(coalesce(p_products, '[]'::jsonb)) with ordinality e(p,ord)
    left join public.products pr on pr.id=(e.p->>'id')::uuid
  )
  select coalesce(jsonb_agg(ps.p || jsonb_build_object(
    'popular_rank',k.popular_rank,'fresh',k.fresh_rank is not null,'fresh_rank',k.fresh_rank
  ) order by ps.ord),'[]'::jsonb)
  from ps left join k on k.fam = ps.fam
$$;

-- Rebuild the snapshot of every audience (every team and BASE), or of one. Each audience's visible list is built
-- exactly as commerce_catalog_before_club builds it (BASE without the team check), in its (name, id) order, and ranked
-- by the live ranking. Returns the number of (audience, family) ranks that changed; an audience's first build logs
-- nothing and counts nothing.
create function naturecare_private.refresh_catalogue_ranks(p_aud uuid default null) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  base constant uuid := '00000000-0000-4000-8000-00000000000b';
  v_settings jsonb := naturecare_private.ranking_settings();
  a uuid; list jsonb; v_first boolean; n integer; changed integer := 0;
begin
  perform pg_catalog.pg_advisory_xact_lock(61375, 1);
  if p_aud is null then
    delete from naturecare_private.catalogue_ranks r
      where r.aud <> base and not exists (select 1 from public.sales_teams t where t.id = r.aud);
    delete from naturecare_private.catalogue_rank_state r
      where r.aud <> base and not exists (select 1 from public.sales_teams t where t.id = r.aud);
  end if;
  for a in
    select x.aud from (select base aud union all select t.id from public.sales_teams t) x
    where p_aud is null or x.aud = p_aud order by 1
  loop
    select coalesce(jsonb_agg(jsonb_build_object('id', p.id) order by p.name, p.id), '[]'::jsonb) into list
    from public.products p join public.product_categories c on c.id = p.category_id and c.active
      left join public.sales_teams t on t.id = a and a <> base join public.commerce_settings s on s.id
      left join public.team_product_margins m on m.team_id = t.id and m.product_id = p.id
    where p.active and p.app_published and p.archived_at is null and p.marketer_profit_cap is not null
      and (a = base or naturecare_private.team_price_valid(p.price, coalesce(m.margin, t.default_margin), m.pin_blocked,
        s.supervisor_min, s.supervisor_max));
    v_first := not exists (select 1 from naturecare_private.catalogue_rank_state r where r.aud = a);
    with live as materialized (
      select distinct coalesce(pr.family_id, pr.id) fam, (x->>'popular_rank')::integer popular_rank,
        (x->>'fresh_rank')::integer fresh_rank
      from jsonb_array_elements(naturecare_private.with_rankings_live(list)) x
      join public.products pr on pr.id = (x->>'id')::uuid
      where x->>'popular_rank' is not null or x->>'fresh_rank' is not null
    ), old as materialized (
      select r.fam, r.popular_rank, r.fresh_rank from naturecare_private.catalogue_ranks r where r.aud = a
    ), shown as materialized (       -- what the audience was shown today: the snapshot plus the day's publications
      select r.fam, r.popular_rank, r.fresh_rank from naturecare_private.catalogue_audience_ranks(a) r
    ), diff as materialized (
      select coalesce(l.fam, o.fam) fam, l.fam is not null ranked
      from live l full join old o on o.fam = l.fam
      where row(l.popular_rank, l.fresh_rank) is distinct from row(o.popular_rank, o.fresh_rank)
    ), moved as materialized (       -- the families whose shown badges change tonight
      select coalesce(l.fam, o.fam) fam
      from live l full join shown o on o.fam = l.fam
      where row(l.popular_rank, l.fresh_rank) is distinct from row(o.popular_rank, o.fresh_rank)
    ), up as (
      insert into naturecare_private.catalogue_ranks(aud, fam, popular_rank, fresh_rank)
      select a, l.fam, l.popular_rank, l.fresh_rank from live l join diff d on d.fam = l.fam
      on conflict (aud, fam) do update set popular_rank = excluded.popular_rank, fresh_rank = excluded.fresh_rank
    ), gone as (
      delete from naturecare_private.catalogue_ranks r using diff d where r.aud = a and r.fam = d.fam and not d.ranked
    ), logged as (
      insert into naturecare_private.catalogue_changes(kind, key, aud) select 'k', d.fam, a from moved d where not v_first
    )
    select count(*) into n from moved;
    if v_first then
      insert into naturecare_private.catalogue_rank_state(aud, settings, built_at) values (a, v_settings, pg_catalog.now());
    else
      changed := changed + n;
      if (select r.settings from naturecare_private.catalogue_rank_state r where r.aud = a) is distinct from v_settings then
        insert into naturecare_private.catalogue_changes(kind, aud) values ('o', a);
      end if;
      update naturecare_private.catalogue_rank_state r set settings = v_settings, built_at = pg_catalog.now() where r.aud = a;
    end if;
  end loop;
  return changed;
end $$;

-- A new team gets its snapshot at once, so its first marketers see badges before the night.
create function naturecare_private.catalogue_cap_sales_teams_rank() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform naturecare_private.refresh_catalogue_ranks(new.id);
  return null;
end $$;
create trigger catalogue_cap_sales_teams_rank after insert on public.sales_teams
  for each row execute function naturecare_private.catalogue_cap_sales_teams_rank();

revoke all on function naturecare_private.catalogue_audience(), naturecare_private.catalogue_rank_settings(),
  naturecare_private.with_rankings(jsonb), naturecare_private.with_rankings_live(jsonb),
  naturecare_private.refresh_catalogue_ranks(uuid), naturecare_private.catalogue_cap_sales_teams_rank(),
  naturecare_private.catalogue_fresh_since_night(uuid), naturecare_private.catalogue_audience_ranks(uuid)
  from public, anon, authenticated;

-- The seller layer takes the snapshot's settings; the console and the pricing book call the live ranking. Each marker
-- must appear exactly once, or the migration stops.
do $patch$
declare fn regprocedure; src text; marker text; replacement text; callers text;
begin
  for fn, marker, replacement in select * from (values
    ('public.commerce_catalog_before_offers()'::regprocedure,
      $old$jsonb_build_object('rankings', naturecare_private.ranking_settings(),$old$,
      $new$jsonb_build_object('rankings', naturecare_private.catalogue_rank_settings(),$new$),
    ('public.admin_catalogue_before_offers()'::regprocedure,
      'naturecare_private.with_rankings((', 'naturecare_private.with_rankings_live(('),
    ('public.supervisor_pricing_book(uuid)'::regprocedure,
      $old$naturecare_private.with_rankings(doc -> 'products')$old$, $new$naturecare_private.with_rankings_live(doc -> 'products')$new$)
  ) a loop
    src := pg_catalog.pg_get_functiondef(fn);
    if length(src) - length(replace(src, marker, '')) <> length(marker) then
      raise exception 'Unexpected catalogue definition %', fn;
    end if;
    execute replace(src, marker, replacement);
  end loop;
  select string_agg(p.oid::regprocedure::text, ', ' order by 1) into callers from pg_catalog.pg_proc p
    where p.prosrc like '%with_rankings(%';
  if callers is distinct from 'commerce_catalog_before_offers()' then
    raise exception 'Unexpected callers of with_rankings: %', callers;
  end if;
end $patch$;

-- The first build, inside the migration's own transaction: the catalogues answer exactly as before.
select naturecare_private.refresh_catalogue_ranks();
