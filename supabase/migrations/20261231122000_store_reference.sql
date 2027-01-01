-- Keep one *validator*, never a payload, per published store. No read is shared with a
-- purchase or customer_product. A cold read still uses the canonical store function.
-- The catalogue log already covers stock, reservations, publishing, campaign inputs
-- and content. Any new entry (even another team's), prune past the snapshot or clock
-- boundary causes a miss. See tests/customer-store-light.test.cjs and rollback SQL.
create unlogged table naturecare_private.store_validator (
  store_id uuid primary key references public.seller_stores(id) on delete cascade,
  stamp jsonb not null,
  snap pg_snapshot not null,
  checked_at timestamptz not null,
  digest text not null
);
alter table naturecare_private.store_validator enable row level security;
revoke all on naturecare_private.store_validator from public, anon, authenticated;

-- Evaluate the seller gate on *every* request, with the current membership and team.
-- The physical version pairs are conservative: even a draft edit or a row rewrite
-- causes a miss. The minute is also the unit of the Damascus studio ad cutoffs.
create function naturecare_private.store_stamp(p_code text)
returns table (store_id uuid, stamp jsonb)
language sql stable security definer set search_path = '' as $$
  with open_store as materialized (
    select s.id, s.xmin::text sx, s.ctid::text st, sc.xmin::text cx, sc.ctid::text ct,
      naturecare_private.store_seller(s.seller_auth_id) seller, sc.published -> 'offers' offers
    from public.seller_stores s join public.seller_showcases sc on sc.store_id = s.id
    where s.code = p_code and s.published_revision > 0 and s.status = 'active' and sc.published is not null
  ), audience as (
    select o.*, case when o.seller ? 'member' then
      (select m.team_id from public.marketer_memberships m where m.id = (o.seller ->> 'member')::uuid)
      else (naturecare_private.my_primary_team((o.seller ->> 'supervisor')::uuid)).id end team
    from open_store o where o.seller is not null
  )
  select a.id, pg_catalog.jsonb_build_array(a.sx, a.st, a.cx, a.ct, a.seller, a.team,
    pg_catalog.date_trunc('minute', pg_catalog.statement_timestamp() at time zone 'Asia/Damascus'),
    pg_catalog.current_setting('TimeZone'), naturecare_private.customer_chat_on(),
    naturecare_private.customer_thresholds_live(),
    (select min((v ->> 'ends_at')::timestamptz) from pg_catalog.jsonb_array_elements(a.offers) v
       where (v ->> 'ends_at')::timestamptz > pg_catalog.now()),
    (select min(x) from (
      select f.starts_at x from public.product_offers f where f.active and f.starts_at > pg_catalog.now()
      union all select f.ends_at from public.product_offers f where f.active and f.ends_at > pg_catalog.now()
      union all select m.starts_at from public.marketer_point_campaigns m where m.active and m.starts_at > pg_catalog.now()
      union all select m.ends_at from public.marketer_point_campaigns m where m.active and m.ends_at > pg_catalog.now()
      union all select c.starts_at from public.product_collections c where c.active and c.starts_at > pg_catalog.now()
      union all select c.ends_at from public.product_collections c where c.active and c.ends_at > pg_catalog.now()
    ) boundaries))
  from audience a where a.team is not null
$$;
revoke all on function naturecare_private.store_stamp(text) from public, anon, authenticated;

create or replace function public.customer_store_light(p_code text, p_known text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  r jsonb; h text; sid uuid; version jsonb; initial pg_snapshot; same boolean;
begin
  if p_code is null or p_code !~ '^[A-Z0-9]{5,12}$' then return '{"status":"not_found"}'; end if;
  -- The snapshot belongs to the beginning of the build. A write racing this call
  -- remains visible to the next reader, including an older xid committed late.
  select a.store_id, a.stamp, pg_catalog.pg_current_snapshot(),
    p_known is not null and v.digest = p_known and v.stamp = a.stamp
    and v.checked_at between pg_catalog.now() - interval '60 seconds' and pg_catalog.now()
    and pg_catalog.pg_snapshot_xmin(v.snap) >= (select pruned_through from naturecare_private.catalogue_log_state)
    and not exists (select 1 from naturecare_private.catalogue_changes c
      where c.xid >= pg_catalog.pg_snapshot_xmin(v.snap) and not pg_catalog.pg_visible_in_snapshot(c.xid, v.snap))
    into sid, version, initial, same
  from naturecare_private.store_stamp(p_code) a
  left join naturecare_private.store_validator v using (store_id);
  if same then return pg_catalog.jsonb_build_object('status', 'same', 'hash', p_known); end if;

  r := public.customer_store(p_code);
  if r ->> 'status' is distinct from 'open' then return r; end if;
  r := r || pg_catalog.jsonb_build_object(
    'store', r -> 'store' || pg_catalog.jsonb_build_object('chat', naturecare_private.customer_chat_on()),
    'products', coalesce((select pg_catalog.jsonb_agg(naturecare_private.store_light_product(p)
      || -- dv is a 96-bit compact detail revision of the *whole public* product.
      pg_catalog.jsonb_build_object('dv', pg_catalog.encode(pg_catalog.substr(pg_catalog.decode(pg_catalog.md5(p::text),'hex'),1,12),'base64')) order by n)
      from pg_catalog.jsonb_array_elements(r -> 'products') with ordinality x(p, n)), '[]'::jsonb));
  h := pg_catalog.md5(r::text);
  -- Never replace a newer snapshot after a slow build. A competing writer can
  -- fill the validator; the response never depends on winning that race.
  if sid is not null and pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('store-validator:' || sid::text, 0))
    and exists (select 1 from naturecare_private.store_stamp(p_code) a where a.store_id = sid and a.stamp = version) then
    insert into naturecare_private.store_validator as v(store_id, stamp, snap, checked_at, digest)
      values (sid, version, initial, pg_catalog.now(), h)
      on conflict (store_id) do update set stamp = excluded.stamp, snap = excluded.snap,
        checked_at = excluded.checked_at, digest = excluded.digest
      where v.checked_at <= excluded.checked_at;
  end if;
  if p_known = h then return pg_catalog.jsonb_build_object('status', 'same', 'hash', h); end if;
  return r || pg_catalog.jsonb_build_object('hash', h);
end $$;
