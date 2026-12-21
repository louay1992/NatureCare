-- Change-only catalogue sync, stage 5 (catalogue-delta spec §5.5, §6, and the owner's corrections of 19 December 2026
-- evening, §20.1 to §20.3): two new RPCs that answer an app's cursor with what changed in its catalogue since then.
--
--   public.catalogue_sync(p_cursor text, p_page text)             mirrors public.commerce_catalog()
--   public.supervisor_catalogue_sync(p_cursor text, p_page text)  mirrors public.supervisor_storefront_catalog()
--
-- Each runs the gate of the RPC it mirrors once (same error text and code) and passes its answer, the member or the
-- supervisor's team, to naturecare_private.catalogue_sync_core, which memoises it before any other call (gap plan step
-- 1: the gate ran three times per call before). The core takes the viewer as an argument, so it must never be granted:
-- a caller could name any member. The
-- cards always come from the mirrored RPC itself, run inside the caller's own call for a subset of families
-- (20261221121000), so a card in a delta is byte for byte the card of a full read at the same moment.
--
-- The answer (`schema: 2`):
-- - `mode: 'full'`, `complete: true` and a `reason` (first, viewer, future, global): every card, paged; the client
--   replaces its set. Only with no or a malformed cursor, another viewer (account, role, team, data-shape epoch), a
--   cursor from the future (a restore), or a logged complete-set change (truncate, a manual recovery `g`).
-- - `mode: 'delta'`: `cards` (full cards of the families whose content changed), `patches` (field patches, §20.1),
--   `removed` (group keys the viewer no longer has), `after` and `order_hash` when the order may have moved, `top`
--   (every non-product key) or `top_patch` (only the keys that changed, gap plan step 3b) when it changed, and the lanes
--   `remaining` (limited offers' counts) and `stock` (options).
--   Nothing changed: `{schema, mode, cursor, server_time, next_change_at}`.
-- - `page`: more pages follow (the client calls again with the same cursor and this page); `cursor` on the last page.
-- - `p_page = 'order'`: the viewer's full card order and its hash. `p_page = 'cards:<id>,…'`: the full cards of up to
--   300 families (the client repairs a patch that does not fit its copy). Neither moves the cursor.
--
-- Field patches (§20.1): a price, margin, points, offer or rank change sends `{k: group key, id, <every non-content
-- field>, options: [{id, …}]}` instead of the card; object values are interned in `dict` (`{"$": hash}`), so one
-- store-wide offer object travels once. A team's default margin, a store-wide offer (logged or by the clock) and a
-- wide tier revision patch every card of the team: that computation is done once per (audience, change, page) and kept
-- in naturecare_private.catalogue_team_patches, filled by the first requester under an advisory lock, so 10,000
-- marketers in 50 teams cost 50 computations, not 10,000. Limited offers that run out or revive (§20.3) patch exactly
-- their covered cards at the next sync. A daytime publication is a full card (`p`), and the «new» ranks it shifts are
-- patches of the audience's «new» families (§20.2).
--
-- The top-level keys' version (cursor field 3, page token field 6; gap plan step 3b) is `k`, 4 hex of the md5 of the
-- sorted key names, then 8 hex of the md5 of each key's value in that order (catalogue_top_ver). When the top-level
-- keys are rebuilt and the version differs from the cursor's: with the same key names, `top_patch` carries only the
-- keys whose hash differs and the client replaces those keys (`top = {...top, ...top_patch}`); otherwise (other key
-- names, a cursor of the older 12-hex form, a complete set) `top` carries every key and the client replaces them all.
--
-- The cursor `c1.<viewer>.<top version>.<time µs>.<pg_snapshot>` holds the whole snapshot of the answer's first page: a
-- change is new when its xid is not visible in the old snapshot and visible in the new one, so commits racing a sync
-- are delivered by the next one, never lost nor re-sent forever. Offer, campaign and collection windows are evaluated
-- over (old time, new time] at read time: there is no daytime job.
--
-- The RPCs are VOLATILE (spec §5.5 said STABLE): the per-team patch memo is written by the first requester. Under a
-- read-only transaction nothing is written and the memo is computed for the call only. They must run on the primary.
-- No policy, grant or existing RPC changes: authenticated gets execute on the two RPCs, exactly as on the RPCs they
-- mirror; every other new object is private and revoked from public, anon and authenticated.

-- The per-team patch memo of §20.1: one body per (audience, change key, page count, page). `snap` and `at` are the
-- snapshot and the clock its cards were computed under: the next wide patch of the audience compares its cards with
-- this one, field by field, and sends only the fields that changed (review finding, the owner's point 1).
create table naturecare_private.catalogue_team_patches (
  aud uuid not null,
  mkey text not null,
  nb integer not null,
  bucket integer not null,
  body jsonb not null,
  at timestamptz not null default pg_catalog.now(),
  snap pg_snapshot,
  -- The audience's event when the page was kept (catalogue_wide_event): the memo keeps pages by event, not by build time.
  ev text,
  primary key (aud, mkey, nb, bucket)
);
create index catalogue_team_patches_base on naturecare_private.catalogue_team_patches (aud, nb, bucket, at desc);
-- The events being computed now, for the retry hint (catalogue_wide_retry_ms).
create index catalogue_team_patches_at on naturecare_private.catalogue_team_patches (at);
alter table naturecare_private.catalogue_team_patches enable row level security;
revoke all on naturecare_private.catalogue_team_patches from public, anon, authenticated;

-- The per-audience card memo of narrow changes (gap plan step 3a). Every member of a team syncs the same edit; the
-- cards of a family are the same for all of them (they depend on the team, never on the member: precondition test in
-- tests/catalogue-card-memo.test.cjs), so the first member computes them and the others reuse them. One row per
-- (audience, viewer kind, family): `maud` is the team (marketers 'm', the team's supervisor 's'), `cards` the family's
-- cards as the mirrored RPC returned them (an empty array when the family shows nothing), `snap` and `at` the snapshot
-- and the clock they were read under. A row is reused only when catalogue_changed between its snapshot and the viewer's,
-- in whichever order, lists nothing complete or wide, not the family, and no lane item (offer or SKU) its cards show,
-- and its snapshot is not older than the pruned log: the argument of the wide patches' base, reviewed. Newer snapshot
-- wins on upsert; a read-only transaction writes nothing; catalogue_prune drops rows older than the pruned log.
create table naturecare_private.catalogue_card_memo (
  maud uuid not null,
  kind "char" not null,
  fam uuid not null,
  snap pg_snapshot not null,
  at timestamptz not null,
  cards jsonb not null,
  primary key (maud, kind, fam)
);
alter table naturecare_private.catalogue_card_memo enable row level security;
revoke all on naturecare_private.catalogue_card_memo from public, anon, authenticated;
-- Bounded caps (owner's decision of 2026-12-20): the number of memo rows per (audience, viewer kind), kept with every
-- write under the memo's try-lock, so a sync knows whether the audience is over its cap without reading its rows, and
-- the age index finds the oldest to evict. catalogue_prune recounts it; a count off by a concurrent prune only moves
-- when the next eviction happens, never what a viewer is sent.
create table naturecare_private.catalogue_card_memo_size (
  maud uuid not null,
  kind "char" not null,
  n integer not null,
  primary key (maud, kind)
);
alter table naturecare_private.catalogue_card_memo_size enable row level security;
revoke all on naturecare_private.catalogue_card_memo_size from public, anon, authenticated;
create index catalogue_card_memo_age on naturecare_private.catalogue_card_memo (maud, kind, at, fam);

-- The window memo (doc §26.8 item 6, option (b), §27): the narrow part of a window too large for the card memo, kept per
-- audience and family for a short while. At 5,200 SKUs a 400-product re-price is about 440 families, above the card
-- memo's cap (300 families per audience: a write of more is not kept), so the card memo kept none of them: every viewer
-- computed the 440 cards again (the control: 22 timeouts in 1,000 sessions) and, during a wide event, so did every wait
-- retry (about 0.8 s and 1.46M rows each, every 2.4 to 3.4 s: 993 of 1,000 sessions timed out at 8 s). When the narrow
-- families of a viewer's whole window outnumber the card memo's cap, her answer reads and writes this memo instead: the
-- first call of the audience computes the families (one at a time per audience, a try-lock held to the commit) and every
-- later call of the audience, another member or the same member's retry, reads them back.
-- One row per (audience, viewer kind, family), as the card memo: `maud` the team, `snap` and `at` the snapshot and clock
-- the family was read under, and `body` what an answer needs of it, encoded once: `k` the group keys of its cards, `r`
-- their patch rows (every patch field), `d` the dictionary entries those rows refer to, `m` the family's group keys no
-- card has (removed), `i` every id its cards show (for the lanes), and `c` its full cards only when the family's content
-- changed for the writer (`cards`): a row without them serves only viewers for whom the family is a field patch.
-- Reused under the card memo's rule: catalogue_changed between the row's snapshot and the viewer's, in whichever order,
-- lists nothing complete or wide, not the family, and no lane item (offer or SKU) of `i`; the row is newer than the
-- viewer's cursor and the pruned log. Bounded (owner's decision of 2026-12-20, studied caps): a row is read for
-- naturecare.catalogue_window_memo_ttl seconds after its write (default 900, one safety cycle of the apps; the waits of
-- a wide event end within minutes), the table holds at most naturecare.catalogue_window_memo_total rows (default
-- 60,000, oldest first), and catalogue_prune drops rows older than the pruned log. An evicted family is only computed
-- again, never answered wrong.
create table naturecare_private.catalogue_window_memo (
  maud uuid not null,
  kind "char" not null,
  fam uuid not null,
  snap pg_snapshot not null,
  at timestamptz not null,
  cards boolean not null,
  body jsonb not null,
  primary key (maud, kind, fam)
);
create index catalogue_window_memo_age on naturecare_private.catalogue_window_memo (at);
alter table naturecare_private.catalogue_window_memo enable row level security;
revoke all on naturecare_private.catalogue_window_memo from public, anon, authenticated;

-- The per-audience memo of the top-level keys (gap plan step 3b): one row per (audience, viewer kind), the body every
-- member of the audience gets, with the snapshot and clock it was built under. Reused under the card memo's rule, with
-- catalogue_changed's `top` flag (the sync's own test for a top-level change) in place of the family lists.
create table naturecare_private.catalogue_top_memo (
  maud uuid not null,
  kind "char" not null,
  snap pg_snapshot not null,
  at timestamptz not null,
  body jsonb not null,
  primary key (maud, kind)
);
alter table naturecare_private.catalogue_top_memo enable row level security;
revoke all on naturecare_private.catalogue_top_memo from public, anon, authenticated;

-- The order memo (gap plan step 5): an audience's card order and hash with the snapshot and clock it was read under,
-- reused while catalogue_changed finds nothing between that snapshot and now that may move a card (`ordish`). Each
-- entry's sort key rides along (the (name, id) of its card's first member, then its own), so that a window that may
-- only move cards (`pos`: a rename, an option name, a position) re-sorts the moved families in place instead of
-- computing the whole order again (owner's decision of 2026-12-20: incremental re-sort after a rename).
create table naturecare_private.catalogue_order_memo (
  maud uuid not null,
  kind "char" not null,
  snap pg_snapshot not null,
  at timestamptz not null,
  keys text[] not null,
  hash text not null,
  sk_name text[],
  sk_id uuid[],
  sk_own_name text[],
  sk_own_id uuid[],
  primary key (maud, kind)
);
alter table naturecare_private.catalogue_order_memo enable row level security;
revoke all on naturecare_private.catalogue_order_memo from public, anon, authenticated;

-- The page of a family: a stable hash of its id, so that a page holds the same families for every viewer.
create function naturecare_private.catalogue_bucket(p_fam uuid, p_nb integer) returns integer
language sql immutable parallel safe set search_path = '' as $$
  select (('x' || pg_catalog.left(pg_catalog.md5(p_fam::text), 7))::bit(28)::integer) operator(pg_catalog.%) greatest(p_nb, 1)
$$;

-- The number of pages for n families: a power of two, about 300 families a page.
create function naturecare_private.catalogue_pages(p_n bigint) returns integer
language sql immutable parallel safe set search_path = '' as $$
  select case when p_n <= 300 then 1
    else (2 ^ pg_catalog.ceil(pg_catalog.log(2::numeric, pg_catalog.ceil(p_n::numeric / 300))))::integer end
$$;

-- Every family a seller catalogue can show (the base filter of commerce_catalog_before_club, before the team check).
create function naturecare_private.catalogue_base_fams() returns setof uuid
language sql stable set search_path = '' as $$
  select distinct coalesce(p.family_id, p.id) from public.products p join public.product_categories c on c.id = p.category_id and c.active
  where p.active and p.app_published and p.archived_at is null and p.marketer_profit_cap is not null
$$;

-- The group keys a family can have: its family key, its own key and every member's key (p_shown: only the members the
-- base filter can show). A key no device can hold is never listed, so that the id of a product nobody was ever shown
-- does not leave the server (review finding): a product never published (published_at is stamped at the first
-- publication and kept), and an inactive option member (members inherit the family's publication). Keys of products
-- that are gone (deleted) are listed, so that a device drops them. A key left out here that a device does hold (a card
-- moved into a family and switched off in the same window) is still dropped: the order hash then differs and the
-- client fetches the order (`p_page = 'order'`), which drops every key it does not list.
-- p_shown (a wide page: no family's shape changed in its window, or it would be a narrow family of the answer) lists
-- only the key of each product's shape (with_options: an option, option_value set, is in its family's card `f:`; any
-- other product is its own card `s:`), so that a wide page no longer removes the 5,200 keys of the other shape that
-- no device holds (step 6: 209 KB of every team-margin answer at 5,200 SKUs).
create function naturecare_private.catalogue_fam_keys(p_fams uuid[], p_shown boolean) returns table (fam uuid, gkey text)
language sql stable set search_path = '' as $$
  -- The family's products read once (not once to see none is left, once more to find a shown one, and once more for
  -- the key's own product). `own`: the key's own product is unpublished, or an inactive option member; written as a
  -- NOT EXISTS, that check was planned as a sorted sequential scan of every product (2,000 rows for a five-card answer
  -- on the grown fixture).
  select f.f, k.gkey from pg_catalog.unnest(p_fams) f(f)
    cross join lateral (select pg_catalog.count(*) n, pg_catalog.count(*) filter (where q.published_at is not null
        and (q.family_id is null or q.active) and (not p_shown or q.option_value is not null)) shown,
        pg_catalog.bool_or(q.id = f.f and (q.published_at is null or (q.family_id is not null and not q.active))) own
      from public.products q where q.id = f.f or q.family_id = f.f) x
    cross join lateral (values ('f:' || f.f, (not p_shown and x.n = 0) or x.shown > 0),
      ('s:' || f.f, not p_shown and x.own is not true)) k(gkey, keep)
  where k.keep
  union
  select coalesce(p.family_id, p.id), 's:' || p.id from public.products p
    left join public.product_categories c on c.id = p.category_id and c.active
  where (p.id = any(p_fams) or p.family_id = any(p_fams)) and p.published_at is not null and (p.family_id is null or p.active)
    and (not p_shown or (c.id is not null and p.active and p.app_published and p.archived_at is null and p.marketer_profit_cap is not null
      and p.option_value is null))
$$;

-- Field patches (§20.1). A patch is a row `[group key, card id (null when the key gives it), value of each field of the
-- group…, [option rows]]` under a block `{f: [fields], r: [rows]}`; a field the card does not have is "~"; offer objects
-- and campaign lists are references `{"$": hash}` into the answer's `dict`. A group lists exactly the fields its change
-- can move: a team margin moves prices, deals and (through visibility) relations and «new» ranks; an offer window moves
-- the offer fields too; anything else sends every non-content field.
create function naturecare_private.catalogue_patch_fields(p_group text) returns text[]
language sql immutable parallel safe set search_path = '' as $$
  select case p_group
    when 'price' then array['price', 'regular_price', 'max_profit', 'deal_offer']
    when 'margin' then array['price', 'regular_price', 'max_profit', 'deal_offer', 'complements', 'alternatives', 'fresh', 'fresh_rank']
    when 'offer' then array['price', 'regular_price', 'max_profit', 'offer', 'free_offer', 'deal_offer', 'delivery_offer',
      'marketer_points', 'point_campaigns', 'complements', 'alternatives', 'fresh', 'fresh_rank']
    else array['price', 'regular_price', 'max_profit', 'profit_cap', 'marketer_points', 'point_campaigns', 'offer', 'free_offer',
      'deal_offer', 'delivery_offer', 'complements', 'alternatives', 'fresh', 'fresh_rank', 'popular_rank'] end
$$;

create function naturecare_private.catalogue_patch_value(p jsonb, f text) returns jsonb
language sql immutable parallel safe set search_path = '' as $$
  select case when not p ? f then '"~"'::jsonb
    when f in ('offer', 'free_offer', 'deal_offer', 'delivery_offer', 'point_campaigns')
      and pg_catalog.jsonb_typeof(p -> f) in ('object', 'array') and p -> f <> '[]'::jsonb
      then pg_catalog.jsonb_build_object('$', pg_catalog.left(pg_catalog.md5((p -> f)::text), 10))
    else p -> f end
$$;

create function naturecare_private.catalogue_patch_of(p_card jsonb, p_fields text[]) returns jsonb
language sql immutable set search_path = '' as $$
  select pg_catalog.jsonb_build_array(naturecare_private.catalogue_gkey(p_card),
      case when p_card ? 'family' then p_card -> 'id' else 'null'::jsonb end)
    || coalesce((select pg_catalog.jsonb_agg(naturecare_private.catalogue_patch_value(p_card, u.f) order by u.n)
        from pg_catalog.unnest(p_fields) with ordinality u(f, n)), '[]'::jsonb)
    || case when p_card ? 'options' then pg_catalog.jsonb_build_array((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(x.o -> 'id')
           || coalesce((select pg_catalog.jsonb_agg(naturecare_private.catalogue_patch_value(x.o, u.f) order by u.n)
             from pg_catalog.unnest(p_fields) with ordinality u(f, n)), '[]'::jsonb) order by x.m)
         from pg_catalog.jsonb_array_elements(p_card -> 'options') with ordinality x(o, m)))
       else '[]'::jsonb end
$$;

-- A patch row of every field (`catalogue_patch_of(card, catalogue_patch_fields('all'))`, p_n fields) cut down to the
-- fields at positions p_idx (1-based), for the card and each option.
create function naturecare_private.catalogue_project(p_row jsonb, p_n integer, p_idx integer[]) returns jsonb
language sql immutable parallel safe set search_path = '' as $$
  select pg_catalog.jsonb_build_array(p_row -> 0, p_row -> 1)
    || coalesce((select pg_catalog.jsonb_agg(p_row -> (1 + u.i) order by u.o) from pg_catalog.unnest(p_idx) with ordinality u(i, o)), '[]'::jsonb)
    || case when pg_catalog.jsonb_array_length(p_row) > 2 + p_n then pg_catalog.jsonb_build_array(coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(x.q -> 0)
          || coalesce((select pg_catalog.jsonb_agg(x.q -> u.i order by u.o) from pg_catalog.unnest(p_idx) with ordinality u(i, o)), '[]'::jsonb)
          order by x.m)
        from pg_catalog.jsonb_array_elements(p_row -> (2 + p_n)) with ordinality x(q, m)), '[]'::jsonb))
      else '[]'::jsonb end
$$;

-- The dictionary of the objects the patches of these cards refer to.
create function naturecare_private.catalogue_dict(p_cards jsonb, p_fields text[]) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(pg_catalog.jsonb_object_agg(d.h, d.v), '{}'::jsonb) from (
    select distinct on (h) pg_catalog.left(pg_catalog.md5((y.q -> f.f)::text), 10) h, y.q -> f.f v
    from pg_catalog.jsonb_array_elements(p_cards) x(c)
      cross join lateral (select x.c union all select o from pg_catalog.jsonb_array_elements(coalesce(x.c -> 'options', '[]')) o) y(q)
      cross join pg_catalog.unnest(p_fields) f(f)
    where f.f in ('offer', 'free_offer', 'deal_offer', 'delivery_offer', 'point_campaigns')
      and pg_catalog.jsonb_typeof(y.q -> f.f) in ('object', 'array') and y.q -> f.f <> '[]'::jsonb) d
$$;

-- The mirrored RPC for a set of families (null: none, '{}' is a real empty subset), with the top-level keys or not.
create function naturecare_private.catalogue_page(p_kind "char", p_fams uuid[], p_top boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v jsonb;
begin
  perform pg_catalog.set_config('naturecare.catalogue_fams', coalesce(p_fams, '{}')::text, true),
    pg_catalog.set_config('naturecare.catalogue_top', case when p_top then 'on' else '' end, true);
  if p_kind = 's' then v := public.supervisor_storefront_catalog(); else v := public.commerce_catalog(); end if;
  perform pg_catalog.set_config('naturecare.catalogue_fams', '', true), pg_catalog.set_config('naturecare.catalogue_top', '', true);
  return v;
end $$;

-- The products the top-level keys show by name, image or price (review finding, §20.4: a sale or a price change must not
-- rebuild the top-level keys for nothing): the daily deals' products, the combos' parts, the basket tiers' gifts and
-- every collection's items. A change of one of them, or of its family, rebuilds the top; any other product's price or
-- content change does not (the top lists no other product's fields).
-- The version of the top-level keys (gap plan step 3b): `k`, 4 hex of the sorted key names' md5, then 8 hex of each
-- key's value md5 in that order. Hex and `k` only, so the labels lane's marks after it (`~<xid>`, `r`) stay apart.
create function naturecare_private.catalogue_top_ver(p_top jsonb) returns text
language sql immutable set search_path = '' as $$
  select 'k' || pg_catalog.left(pg_catalog.md5(coalesce(pg_catalog.string_agg(e.key, ',' order by e.key collate "C"), '')), 4)
    || coalesce(pg_catalog.string_agg(pg_catalog.left(pg_catalog.md5(e.value::text), 8), '' order by e.key collate "C"), '')
  from pg_catalog.jsonb_each(p_top) e
$$;

-- The keys of p_top whose hash differs from the version p_ver with the same key names; null when the names differ or
-- p_ver is not a version of this form (the client then takes every key).
create function naturecare_private.catalogue_top_patch(p_top jsonb, p_ver text) returns jsonb
language sql immutable set search_path = '' as $$
  with v as (select naturecare_private.catalogue_top_ver(p_top) now_ver)
  select case when p_ver is null or pg_catalog.length(p_ver) <> pg_catalog.length(v.now_ver)
      or pg_catalog.left(p_ver, 5) <> pg_catalog.left(v.now_ver, 5) then null
    else coalesce((select pg_catalog.jsonb_object_agg(k.key, k.value) from (
        select e.key, e.value, pg_catalog.row_number() over (order by e.key collate "C") n from pg_catalog.jsonb_each(p_top) e) k
      where pg_catalog.substr(p_ver, 6 + 8 * (k.n::integer - 1), 8) <> pg_catalog.substr(v.now_ver, 6 + 8 * (k.n::integer - 1), 8)),
      '{}'::jsonb) end
  from v
$$;

create function naturecare_private.catalogue_top_products() returns setof uuid
language sql stable set search_path = '' as $$
  select f.product_ids[1] from public.product_offers f where f.style = 'daily' and f.product_ids is not null
  union select f.gift_product_id from public.product_offers f where f.kind = 'basket' and f.gift_product_id is not null
  union select k.product_id from public.product_offer_parts k
  union select k.product_id from public.product_offer_gifts k
  union select i.product_id from public.product_collection_items i
$$;

-- A basket tier names at most 12 gifts (basket_gift_ids). Planned at the default 1000 rows, the top-level keys' basket
-- tiers joined the gift list to every product by a sequential scan; a price change rebuilds the top-level keys (the
-- price can hide a card from a team), so that scan made a one-product sync read the whole catalogue (review finding,
-- measured in catalogue-subset-work). A planner estimate only: the function's result is unchanged.
alter function naturecare_private.basket_gift_list(uuid, uuid) rows 12;

-- Whether every transaction visible in snapshot a is visible in snapshot b (a is not later than b).
create function naturecare_private.catalogue_snap_within(a pg_snapshot, b pg_snapshot) returns boolean
language sql immutable parallel safe set search_path = '' as $$
  select pg_catalog.pg_snapshot_xmax(a) <= pg_catalog.pg_snapshot_xmax(b)
    and not exists (select 1 from pg_catalog.pg_snapshot_xip(b) x
      where x < pg_catalog.pg_snapshot_xmax(a) and pg_catalog.pg_visible_in_snapshot(x, a))
$$;

-- The family of each card of a document.
create function naturecare_private.catalogue_card_fams(p_doc jsonb) returns table (card jsonb, fam uuid, gkey text)
language sql stable set search_path = '' as $$
  select e.p, coalesce((e.p -> 'family' ->> 'id')::uuid,
      (select coalesce(q.family_id, q.id) from public.products q where q.id = (e.p ->> 'id')::uuid limit 1), (e.p ->> 'id')::uuid),
    naturecare_private.catalogue_gkey(e.p)
  from pg_catalog.jsonb_array_elements(coalesce(p_doc -> 'products', '[]'::jsonb)) e(p)
$$;

-- The card memo rows of an audience for some families, newer than a cursor (gap plan step 3a), grouped by the snapshot
-- and clock they were built under. Planned on every call: the memo grows from empty, and a plan cached while it was
-- small would read it whole instead of through its key.
create function naturecare_private.catalogue_card_memo_rows(p_team uuid, p_kind "char", p_fams uuid[], p_old pg_snapshot)
returns table (s text, at timestamptz, cards jsonb)
language sql stable set search_path = '' set plan_cache_mode = force_custom_plan as $$
  select m.snap::text, m.at, pg_catalog.jsonb_object_agg(m.fam, m.cards)
  from naturecare_private.catalogue_card_memo m
  where m.maud = p_team and m.kind = p_kind and m.fam = any(p_fams)
    and pg_catalog.pg_snapshot_xmin(m.snap) >= (select l.pruned_through from naturecare_private.catalogue_log_state l)
    -- Only a memo newer than the cursor: the window it is checked over then lies inside the viewer's own, so the
    -- check never reads more of the log than her sync already did.
    and naturecare_private.catalogue_snap_within(p_old, m.snap)
  group by m.snap::text, m.at
$$;

-- The total of the audiences' card memo (review finding wide-geo-memo-9): at most naturecare.catalogue_card_memo_total
-- rows in all (default 40,000) in the day too, not only in the nightly prune, which is off until the owner enables the
-- jobs (each audience alone may hold an eighth over its cap: 400 × 337 rows, about 540 MB). Called after a write that
-- added rows: it reads the per-audience counts (one row per audience, never the memo rows) and, only past an eighth over
-- the total, evicts the oldest rows of every audience back to the total. One caller at a time (a try-lock), and only
-- rows and counts nobody else is writing (skip locked): never waited for. An evicted family is only computed again.
create function naturecare_private.catalogue_card_memo_trim() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_total integer := coalesce(nullif(pg_catalog.current_setting('naturecare.catalogue_card_memo_total', true), '')::integer, 40000);
  v_sum bigint; v_gone integer;
begin
  select coalesce(pg_catalog.sum(s.n), 0) into v_sum from naturecare_private.catalogue_card_memo_size s;
  if v_sum <= v_total + v_total / 8
    or not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('naturecare-catalogue-memo|card-total', 0)) then
    return 0;
  end if;
  with sz as materialized (
    select s.maud, s.kind from naturecare_private.catalogue_card_memo_size s for update skip locked
  ), victims as materialized (
    select x.maud, x.kind, x.fam from naturecare_private.catalogue_card_memo x
    where (x.maud, x.kind) in (select z.maud, z.kind from sz z)
    order by x.at, x.maud, x.kind, x.fam limit v_sum - v_total for update of x skip locked
  ), gone as (
    delete from naturecare_private.catalogue_card_memo m using victims v
    where m.maud = v.maud and m.kind = v.kind and m.fam = v.fam
    returning m.maud, m.kind
  ), per as (
    select g.maud, g.kind, pg_catalog.count(*)::integer n from gone g group by g.maud, g.kind
  )
  update naturecare_private.catalogue_card_memo_size s set n = greatest(s.n - p.n, 0)
  from per p where s.maud = p.maud and s.kind = p.kind;
  get diagnostics v_gone = row_count;
  return v_gone;
end $$;

-- The window memo's rows of an audience for some families (doc §27), grouped by the snapshot and clock they were read
-- under: rows written in the last naturecare.catalogue_window_memo_ttl seconds, newer than the cursor and the pruned
-- log, and with full cards for the families in p_cards (the viewer's content changes). Planned on every call, as the
-- card memo's.
create function naturecare_private.catalogue_window_memo_rows(p_team uuid, p_kind "char", p_fams uuid[], p_cards uuid[],
  p_old pg_snapshot)
returns table (s text, at timestamptz, bodies jsonb)
language sql stable set search_path = '' set plan_cache_mode = force_custom_plan as $$
  select m.snap::text, m.at, pg_catalog.jsonb_object_agg(m.fam, m.body)
  from naturecare_private.catalogue_window_memo m
  where m.maud = p_team and m.kind = p_kind and m.fam = any(p_fams)
    and (m.cards or not m.fam = any(p_cards))
    and m.at > pg_catalog.now() - coalesce(nullif(pg_catalog.current_setting('naturecare.catalogue_window_memo_ttl', true), '')::integer, 900)
      * interval '1 second'
    and pg_catalog.pg_snapshot_xmin(m.snap) >= (select l.pruned_through from naturecare_private.catalogue_log_state l)
    and naturecare_private.catalogue_snap_within(p_old, m.snap)
  group by m.snap::text, m.at
$$;

-- The window memo's body of each family p_fams from a document of the mirrored RPC (its cards for those families): the
-- group keys, the patch rows of every patch field, their dictionary entries, the family's keys no card has, the ids
-- the cards show, and the full cards of the families in p_full. One pass over the cards, grouped by family.
create function naturecare_private.catalogue_window_bodies(p_doc jsonb, p_fams uuid[], p_full uuid[])
returns table (fam uuid, body jsonb)
language sql stable set search_path = '' as $$
  with cf as materialized (
    select c.fam, c.gkey, c.card, naturecare_private.catalogue_patch_of(c.card, naturecare_private.catalogue_patch_fields('all')) p
    from naturecare_private.catalogue_card_fams(p_doc) c where c.fam = any(p_fams)
  ), agg as (
    select cf.fam, pg_catalog.jsonb_agg(cf.gkey order by cf.gkey) k, pg_catalog.jsonb_agg(cf.p order by cf.gkey) r,
      pg_catalog.jsonb_agg(cf.card order by cf.gkey) c
    from cf group by cf.fam
  ), ids as (
    select cf.fam, pg_catalog.jsonb_agg(distinct i.i #>> '{}') i
    from cf cross join lateral pg_catalog.jsonb_path_query(cf.card, 'lax $.**.id') i(i) group by cf.fam
  ), rm as (
    select k.fam, pg_catalog.jsonb_agg(k.gkey order by k.gkey) m
    from naturecare_private.catalogue_fam_keys(p_fams, false) k left join cf on cf.fam = k.fam and cf.gkey = k.gkey
    where cf.gkey is null group by k.fam
  )
  select f.fam, pg_catalog.jsonb_build_object('k', coalesce(agg.k, '[]'), 'r', coalesce(agg.r, '[]'),
      'd', naturecare_private.catalogue_dict(coalesce(agg.c, '[]'), naturecare_private.catalogue_patch_fields('all')),
      'm', coalesce(rm.m, '[]'), 'i', coalesce(ids.i, '[]'))
    || case when f.fam = any(p_full) then pg_catalog.jsonb_build_object('c', coalesce(agg.c, '[]')) else '{}'::jsonb end
  from (select distinct x fam from pg_catalog.unnest(p_fams) x) f
    left join agg on agg.fam = f.fam left join ids on ids.fam = f.fam left join rm on rm.fam = f.fam
$$;

-- The window memo's bounds (doc §27), after a write: the rows past their time to live go (a bounded batch), and past an
-- eighth over naturecare.catalogue_window_memo_total rows (default 60,000) the oldest go back to the total. One caller at
-- a time (a try-lock) and only rows nobody else is writing (skip locked): never waited for. An evicted family is only
-- computed again.
create function naturecare_private.catalogue_window_memo_trim() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_total integer := coalesce(nullif(pg_catalog.current_setting('naturecare.catalogue_window_memo_total', true), '')::integer, 60000);
  v_ttl interval := coalesce(nullif(pg_catalog.current_setting('naturecare.catalogue_window_memo_ttl', true), '')::integer, 900)
    * interval '1 second';
  v_n bigint; v_gone integer := 0; v_more integer;
begin
  if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('naturecare-catalogue-memo|window-total', 0)) then
    return 0;
  end if;
  delete from naturecare_private.catalogue_window_memo m
  where (m.maud, m.kind, m.fam) in (select x.maud, x.kind, x.fam from naturecare_private.catalogue_window_memo x
    where x.at < pg_catalog.now() - v_ttl order by x.at limit 5000 for update skip locked);
  get diagnostics v_gone = row_count;
  select pg_catalog.count(*) into v_n from naturecare_private.catalogue_window_memo;
  if v_n > v_total + v_total / 8 then
    delete from naturecare_private.catalogue_window_memo m
    where (m.maud, m.kind, m.fam) in (select x.maud, x.kind, x.fam from naturecare_private.catalogue_window_memo x
      order by x.at, x.maud, x.kind, x.fam limit v_n - v_total for update skip locked);
    get diagnostics v_more = row_count;
    v_gone := v_gone + v_more;
  end if;
  return v_gone;
end $$;

-- One of the naturecare.catalogue_window_slots server-wide slots (default 2) for building a window memo's families
-- (doc §27), held to the end of the transaction, or false when all are taken; a slot this transaction already holds is
-- taken again. Measured at 5,200 SKUs: the first calls of fifty teams building their window at once (0.9 s alone each)
-- all ran into the 8 s timeout, so nothing was kept and the next calls built it again. A call that finds no slot builds
-- nothing and answers `wait`; the families are built by at most this many calls at a time, each kept for its audience.
create function naturecare_private.catalogue_window_slot() returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_slots integer := greatest(1, coalesce(nullif(pg_catalog.current_setting('naturecare.catalogue_window_slots', true), '')::integer, 2));
begin
  for i in 1..v_slots loop
    if pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('naturecare-catalogue-window-slot|' || i, 0)) then return true; end if;
  end loop;
  return false;
end $$;

-- What changed for one viewer between two snapshots and two times (spec §6.2 to §6.5): one definition for the sync and
-- the nightly reconciler. p_kind 'm' (marketer of p_team) or 's' (supervisor of p_team); p_aud the rank audience.
-- Returns {complete, wide, wide_key, top, ordish, cards: [fam], patches: [fam], u: [offer], r: [offer], a: [sku]}.
create function naturecare_private.catalogue_changed(p_kind "char", p_team uuid, p_aud uuid, p_old pg_snapshot,
  p_first pg_snapshot, p_t_old timestamptz, p_t_first timestamptz) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  zero constant uuid := '00000000-0000-0000-0000-000000000000';
  base constant uuid := '00000000-0000-4000-8000-00000000000b';
  v_pruned xid8 := (select s.pruned_through from naturecare_private.catalogue_log_state s);
  v_rows jsonb; v_complete boolean; v_wide_x xid8; v_any boolean; v_top boolean;
  v_cards uuid[]; v_patch uuid[]; v_ord uuid[]; v_pos uuid[]; v_u uuid[]; v_r uuid[]; v_a uuid[];
  v_cover uuid[]; v_cover_ord uuid[]; v_wide_b text; v_btop boolean; v_fresh boolean; v_wide_g boolean; v_group text;
  v_wide_vis boolean;
begin
  with rows as materialized (
    select c.kind, c.key, c.aud, c.ord, c.patch, c.pos, c.xid from naturecare_private.catalogue_changes c
    where c.xid >= pg_catalog.pg_snapshot_xmin(p_old) and not pg_catalog.pg_visible_in_snapshot(c.xid, p_old)
      and pg_catalog.pg_visible_in_snapshot(c.xid, p_first)
    union all
    select k.kind, nullif(k.key, zero), nullif(k.aud, zero), k.ord, k.patch, k.pos, k.max_xid from naturecare_private.catalogue_compact k
    where pg_catalog.pg_snapshot_xmin(p_old) < v_pruned and k.max_xid >= pg_catalog.pg_snapshot_xmin(p_old)
  ), mine as materialized (
    select r.* from rows r
    where case when p_kind = 'm' then r.aud is null or r.aud = p_team
      else (r.aud is null and r.kind not in ('m', 't')) or (r.aud = p_team and r.kind in ('p', 'o')) or (r.aud = base and r.kind = 'k') end
  ), fam as materialized (
    select m.kind, m.ord, m.patch, m.pos, f.fam from mine m
      cross join lateral (
        select coalesce(q.family_id, q.id) fam from public.products q where q.id = m.key
        union select m.key) f
    where m.kind in ('p', 'm', 'k') and m.key is not null
  )
  select exists (select 1 from mine where kind = 'g' and not patch),
    (select max(xid) from mine where (kind = 'g' and patch) or kind = 't'),
    exists (select 1 from mine where kind = 'g' and patch),
    exists (select 1 from mine where kind = 't' and ord),
    -- The top-level keys (§6.7): a top-level write ('o'), a store-wide change, the ranks, a team's margin, a card
    -- that may appear, vanish or move (the collections and rankings list visible ids), a product the top shows (its
    -- name, image or price), and the sale or revival of a basket or order tier the top shows (its gift count and its
    -- presence depend on the sales). A limited card offer's sale ('u'), a daily deal's (its `remaining` travels in the
    -- lane, which the client also sets on the top: gap plan step 3c) and any other product's price or text do not
    -- touch the top.
    exists (select 1 from mine m where m.kind in ('o', 'g', 'k', 't') or (m.kind in ('p', 'm') and m.ord))
      -- The changed product and its family's members are looked up by key, never by joining the top's products to
      -- the catalogue (that join read every product: review finding, measured in catalogue-subset-work).
      or exists (select 1 from mine m
        cross join lateral (select m.key id union all select q.id from public.products q where q.family_id = m.key) s
        where m.kind in ('p', 'm') and m.key is not null
          and s.id in (select x.id from naturecare_private.catalogue_top_products() x(id)))
      or exists (select 1 from mine m join public.product_offers f on f.id = m.key where m.kind in ('u', 'r')
        and (f.kind not in ('discount', 'bundle', 'gift', 'multibuy', 'delivery') or f.style <> 'regular')
        and f.style is distinct from 'daily'),
    array(select distinct f.fam from fam f where f.kind = 'p' and not f.patch),
    array(select distinct f.fam from fam f where f.kind in ('m', 'k') or (f.kind = 'p' and f.patch)),
    array(select distinct f.fam from fam f where f.ord),
    array(select distinct f.fam from fam f where f.pos and not f.ord),
    array(select distinct m.key from mine m where m.kind = 'u' and m.key is not null),
    array(select distinct m.key from mine m where m.kind = 'r' and m.key is not null),
    array(select distinct m.key from mine m where m.kind = 'a' and m.key is not null)
  into v_complete, v_wide_x, v_wide_g, v_wide_vis, v_any, v_cards, v_patch, v_ord, v_pos, v_u, v_r, v_a;

  -- Limited offers: one that ran out with a sale, and every restored one, patch the cards they cover (§20.3).
  -- Offers whose window opened or closed between the two times patch theirs (§6.3); store-wide ones every card.
  with bnd as materialized (
    select f.id, f.kind, f.scope, greatest(case when f.starts_at > p_t_old and f.starts_at <= p_t_first then f.starts_at end,
        case when f.ends_at > p_t_old and f.ends_at <= p_t_first then f.ends_at end) at
    from public.product_offers f
    where (f.starts_at > p_t_old and f.starts_at <= p_t_first) or (f.ends_at > p_t_old and f.ends_at <= p_t_first)
  ), covered as (
    select f.* from public.product_offers f
    where f.kind in ('discount', 'bundle', 'gift', 'multibuy', 'delivery')
      and (f.id = any(v_r) or (f.id = any(v_u) and f.total_limit is not null and f.total_limit - naturecare_private.offer_used(f.id) <= 0)
        or f.id in (select b.id from bnd b where b.scope <> 'all'))
  ), cov as (
    select x.fam, f.kind = 'discount' ord from covered f cross join lateral naturecare_private.offer_cover_fams(f) x(fam)
    union all
    select coalesce(q.family_id, q.id), false from public.marketer_point_campaigns m
      cross join lateral (select m.product_id id where m.product_id is not null
        union select i.product_id from public.product_collection_items i where i.collection_id = m.collection_id) t
      join public.products q on q.id = t.id
    where (m.team_id is null or m.team_id = p_team)
      and ((m.starts_at > p_t_old and m.starts_at <= p_t_first) or (m.ends_at > p_t_old and m.ends_at <= p_t_first))
  )
  select array(select distinct c.fam from cov c), array(select distinct c.fam from cov c where c.ord),
    (select 'b' || pg_catalog.max(extract(epoch from b.at)::text || ':' || b.id::text) from bnd b
      where b.kind in ('discount', 'bundle', 'gift', 'multibuy', 'delivery') and b.scope = 'all'),
    exists (select 1 from bnd)
      or exists (select 1 from public.product_collections pc where (pc.starts_at > p_t_old and pc.starts_at <= p_t_first)
        or (pc.ends_at > p_t_old and pc.ends_at <= p_t_first))
      or exists (select 1 from public.marketer_point_campaigns m where (m.team_id is null or m.team_id = p_team)
        and ((m.starts_at > p_t_old and m.starts_at <= p_t_first) or (m.ends_at > p_t_old and m.ends_at <= p_t_first)))
  into v_cover, v_cover_ord, v_wide_b, v_btop;

  v_ord := v_ord || v_cover_ord;
  v_patch := v_patch || v_cover;

  -- A family whose cards may appear, vanish or move: the cards pointing at it (relations) and the offers whose gift it
  -- is change their relation lists and free offers, as patches (§6.5). A `pos` family counts too: its card id is its
  -- first visible option by position and catalogue order, so a position swap or a rename under a hidden head can
  -- change the id the relation lists point at (review finding M1).
  if pg_catalog.cardinality(v_ord) > 0 or pg_catalog.cardinality(v_pos) > 0 then
    v_patch := v_patch || array(
      select coalesce(q.family_id, q.id) from public.products t join public.product_relations r on r.related_id = t.id
        join public.products q on q.id = r.product_id
      where t.id = any(v_ord || v_pos) or t.family_id = any(v_ord || v_pos)
      union
      select x.fam from public.product_offers f cross join lateral naturecare_private.offer_cover_fams(f) x(fam)
      where f.kind in ('bundle', 'gift') and f.active and f.gift_product_id in (
        select t.id from public.products t where t.id = any(v_ord || v_pos) or t.family_id = any(v_ord || v_pos)));
  end if;

  -- «New» at once (§20.2): when a family published since the audience's night or since the cursor (or a deleted
  -- product) is touched, the «new» ranks of the audience's other new families shift; they are sent as patches. The
  -- cursor's time counts too: a viewer away for the day and the night missed the day's shifts, which the night keeps
  -- without logging them.
  v_fresh := exists (
    select 1 from pg_catalog.unnest(v_cards || v_patch || v_ord) f(fam)
      left join public.products h on h.id = f.fam
      left join naturecare_private.catalogue_rank_state s on s.aud = p_aud
    where h.id is null or (h.family_id is null
      and (h.published_at > coalesce(s.built_at, '-infinity') or h.published_at > p_t_old)));
  if v_fresh then
    v_patch := v_patch || array(select k.fam from naturecare_private.catalogue_audience_ranks(p_aud) k where k.fresh_rank is not null);
  end if;

  v_patch := array(select distinct x from pg_catalog.unnest(v_patch) x where not x = any(v_cards));
  -- A wide patch's fields: a team margin moves the margin group (only its price fields when it can hide or show no
  -- card, doc §22.3), a store-wide offer window the offer group, a logged store-wide patch (an offer or a tier
  -- revision) every field.
  v_group := case when v_wide_g then 'all' when v_wide_b is not null then 'offer' when v_wide_vis then 'margin' else 'price' end;
  return pg_catalog.jsonb_build_object(
    'complete', v_complete,
    'wide', v_wide_x is not null or v_wide_b is not null,
    'wide_group', v_group,
    'wide_key', case when v_wide_x is not null or v_wide_b is not null
      then v_group || '|' || coalesce('x' || v_wide_x::text, '') || '|' || coalesce(v_wide_b, '') end,
    'top', v_any or v_btop,
    -- A card that may only have moved (`pos`, a rename) moves the order and patches the relations pointing at it
    -- (above), never the top-level keys.
    'ordish', pg_catalog.cardinality(v_ord) > 0 or pg_catalog.cardinality(v_pos) > 0 or v_wide_x is not null or v_wide_b is not null or v_complete,
    -- For the incremental re-sort of the order memo: whether a card may appear or vanish (`ord`, the cover of an offer
    -- window or exhaustion included), and the families that may only move.
    'ordf', pg_catalog.cardinality(v_ord) > 0, 'pos', pg_catalog.to_jsonb(v_pos),
    'cards', pg_catalog.to_jsonb(v_cards), 'patches', pg_catalog.to_jsonb(v_patch),
    'u', pg_catalog.to_jsonb(v_u), 'r', pg_catalog.to_jsonb(v_r), 'a', pg_catalog.to_jsonb(v_a));
end $$;

-- One of the naturecare.catalogue_wide_slots server-wide slots (default 2), held to the end of the transaction, or
-- false when all are taken; a slot this transaction already holds is taken again. The heavy work of a wide event (its
-- pages, catalogue_wide_page, and the whole order of its last page, catalogue_order_of) runs only under one.
-- An audience (p_aud, p_kind: a team's marketers, a team's supervisor) holds at most naturecare.catalogue_wide_aud_slots
-- of them at once (default 1, a try-lock of its own taken first): one member looping wide calls in parallel, forged page
-- tokens included, can never hold every slot, so every other audience still gets one (review finding
-- security-wide-slot-starvation).
create function naturecare_private.catalogue_wide_slot(p_aud uuid, p_kind "char") returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_slots integer := greatest(1, coalesce(nullif(pg_catalog.current_setting('naturecare.catalogue_wide_slots', true), '')::integer, 2));
  v_share integer := greatest(1, coalesce(nullif(pg_catalog.current_setting('naturecare.catalogue_wide_aud_slots', true), '')::integer, 1));
  v_got boolean := false;
begin
  for j in 1..least(v_share, v_slots) loop
    if pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('naturecare-catalogue-wide-aud|'
        || coalesce(p_aud::text, '') || '|' || p_kind::text || '|' || j, 0)) then
      v_got := true; exit;
    end if;
  end loop;
  if not v_got then return false; end if;
  for i in 1..v_slots loop
    if pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('naturecare-catalogue-wide-slot|' || i, 0)) then return true; end if;
  end loop;
  return false;
end $$;

-- The audience's newest wide event as the server knows it now: `x<xid>` of its newest logged wide patch (a team's
-- margin for marketers, a store-wide patch for both) and `b<epoch>:<offer>` of the newest store-wide offer boundary
-- already passed, in catalogue_changed's notation, separated by `|`. A wide key whose parts are each empty or these is
-- the key of the current event; any other key (a page token of an earlier event, or one a client forged) is answered
-- for the call only, never kept (review finding security-wide-slot-starvation).
create function naturecare_private.catalogue_wide_event(p_kind "char", p_team uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce('x' || greatest(
      (select pg_catalog.max(c.xid) from naturecare_private.catalogue_changes c
        where (c.kind = 'g' and c.patch and c.aud is null) or (p_kind = 'm' and c.kind = 't' and c.aud = p_team)),
      (select pg_catalog.max(k.max_xid) from naturecare_private.catalogue_compact k
        where (k.kind = 'g' and k.patch and k.aud = '00000000-0000-0000-0000-000000000000')
          or (p_kind = 'm' and k.kind = 't' and k.aud = p_team)))::text, '')
    || '|' || coalesce((select 'b' || pg_catalog.max(extract(epoch from greatest(
        case when f.starts_at <= pg_catalog.now() then f.starts_at end,
        case when f.ends_at <= pg_catalog.now() then f.ends_at end))::text || ':' || f.id::text)
      from public.product_offers f where f.scope = 'all' and f.kind in ('discount', 'bundle', 'gift', 'multibuy', 'delivery')
        and (f.starts_at <= pg_catalog.now() or f.ends_at <= pg_catalog.now())), '')
$$;
create index catalogue_changes_wide on naturecare_private.catalogue_changes (xid) where kind = 't' or (kind = 'g' and patch);

-- One page of a wide patch (§20.1), computed once per (audience, change key, page count, page) and kept: later
-- requesters of the same audience read it. Under a read-only transaction it is computed for the call only. Items carry
-- their family, so that the narrow part of an answer (computed now) supersedes them.
--
-- Changed fields only (review finding, the owner's point 1): each item keeps every patch field of its card (`fa`), and
-- `diff` lists, per card, the fields of the group (`f`) whose value differs from the audience's previous wide patch of
-- the same page (`base`, computed under `bsnap` at `bt`). A card that was not in the base, or whose options differ,
-- lists every field of the group; a card with no change is left out. The sync decides per viewer whether her copy is
-- at that base (catalogue_sync_core).
--
-- Pre-encoded answers (step 6 of the gap plan): `va` is the page's answer for a viewer whose copy is not at the base
-- (every card, its whole group: `rows` in one block, the `dict` entries they refer to, every `removed` key), `vb` the
-- answer for a viewer at the base with nothing else between (only the fields that differ, only the removed cards the
-- base had). A memo hit with no narrow family in the same answer copies one of them; anything else is cut from `items`.
--
-- Never waited for (step 6, the 5,200-SKU wide events: 1,000 sessions queued on the first requester's lock and ran into
-- the 8 s timeout): a page is computed only under a try-lock of its own and one of naturecare.catalogue_wide_slots
-- server-wide slots (default 2: a wide event never takes more than two cores, whatever the number of sessions). When
-- either is taken the call computes another page of the same event that nobody has (so the work goes on while it waits)
-- and returns null: the sync then answers `mode: 'wait'` with a retry hint, nothing else, and the app asks again.
create function naturecare_private.catalogue_wide_page(p_kind "char", p_aud uuid, p_key text, p_group text, p_nb integer, p_b integer,
  p_token boolean)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v jsonb; v_write boolean := pg_catalog.current_setting('transaction_read_only') = 'off';
  v_group integer := greatest(1, coalesce(nullif(pg_catalog.current_setting('naturecare.catalogue_wide_group', true), '')::integer, 1));
  v_mine boolean; v_bs integer[]; v_ev text; v_k text[]; v_c integer; v_cur boolean;
begin
  select t.body into v from naturecare_private.catalogue_team_patches t
  where t.aud = p_aud and t.mkey = p_key and t.nb = p_nb and t.bucket = p_b;
  if v is not null then return v; end if;
  -- Only the page count the server itself uses for a wide patch is kept: a forged page count is answered for the call
  -- only, so client input can never grow the memo (review finding). Counted on a miss only: a hit reads no product.
  v_cur := p_nb = naturecare_private.catalogue_pages((select count(*) from naturecare_private.catalogue_base_fams()));
  v_write := v_write and (v_cur
    or exists (select 1 from naturecare_private.catalogue_team_patches t where t.aud = p_aud and t.mkey = p_key and t.nb = p_nb));
  -- A window that ends at a page token the client sent (p_token) is kept only when its key is the current event's: a
  -- token of an earlier event, or a forged one, never writes the memo nor evicts a page of it (review finding
  -- security-wide-slot-starvation). A first page's window ends now: its key is the current event's.
  if v_write and p_token then
    v_ev := naturecare_private.catalogue_wide_event(p_kind, p_aud);
    v_k := pg_catalog.string_to_array(case when pg_catalog.left(p_key, 2) = 's|' then pg_catalog.substr(p_key, 3) else p_key end, '|');
    v_write := (v_k[2] = '' or v_k[2] = pg_catalog.split_part(v_ev, '|', 1)) and (v_k[3] = '' or v_k[3] = pg_catalog.split_part(v_ev, '|', 2));
  end if;
  -- Every computation, kept or not, runs under the audience's share of the server's wide slots.
  if not naturecare_private.catalogue_wide_slot(p_aud, p_kind) then return null; end if;
  if not v_write then
    return naturecare_private.catalogue_wide_build(p_kind, p_aud, p_key, p_group, p_nb, array[p_b], false);
  end if;
  v_mine := pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(p_aud::text || '|' || p_key || '|' || p_nb || '|' || p_b, 0));
  -- Its own page when nobody else is computing it (another call may have kept it between the first read and the lock),
  -- with the next pages of the event that nobody has and nobody is computing, up to naturecare.catalogue_wide_group
  -- pages from one read of the mirrored RPC. The default is one page: four pages in one read (1,200 families) cost about
  -- as much CPU in all at 5,200 SKUs under load, and such a call, sharing four cores with sixty busy connections, ran
  -- into the 8 s timeout 7 times in 1,000 sessions. When its own page is being computed, the next page only: the work
  -- goes on while it waits.
  if v_mine then
    select t.body into v from naturecare_private.catalogue_team_patches t
    where t.aud = p_aud and t.mkey = p_key and t.nb = p_nb and t.bucket = p_b;
    if v is not null then return v; end if;
  end if;
  -- The candidates are listed first, then try-locked one by one until enough are taken (review finding
  -- wide-geo-memo-4: a try-lock in the query under `order by … limit` ran for every candidate and kept them all locked
  -- to the commit, so the audience's other callers found no page left to compute).
  v_bs := case when v_mine then array[p_b] else '{}' end;
  if v_group > pg_catalog.cardinality(v_bs) then
    foreach v_c in array array(
      select o.b from (select (p_b + k) operator(pg_catalog.%) p_nb b, k from pg_catalog.generate_series(1, p_nb - 1) k) o
      where not exists (select 1 from naturecare_private.catalogue_team_patches t
          where t.aud = p_aud and t.mkey = p_key and t.nb = p_nb and t.bucket = o.b)
      order by o.k) loop
      if pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(p_aud::text || '|' || p_key || '|' || p_nb || '|' || v_c, 0)) then
        v_bs := v_bs || v_c;
        exit when pg_catalog.cardinality(v_bs) >= v_group;
      end if;
    end loop;
  end if;
  -- Pages another call kept between the reads and the locks are not computed again.
  v_bs := array(select x from pg_catalog.unnest(v_bs) with ordinality u(x, n)
    where not exists (select 1 from naturecare_private.catalogue_team_patches t
      where t.aud = p_aud and t.mkey = p_key and t.nb = p_nb and t.bucket = x) order by u.n);
  if pg_catalog.cardinality(v_bs) > 0 then
    v := naturecare_private.catalogue_wide_build(p_kind, p_aud, p_key, p_group, p_nb, v_bs, true);
    -- The audience's pages of a page count the catalogue no longer has are read by no viewer again once a page of the
    -- current count is kept (review finding wide-geo-memo-9: kept forever before, as the night's jobs are off by
    -- default). A late viewer of the old count has her page computed for her call. Rows being deleted are skipped.
    if v_cur then
      delete from naturecare_private.catalogue_team_patches t
      where (t.aud, t.mkey, t.nb, t.bucket) in (select x.aud, x.mkey, x.nb, x.bucket from naturecare_private.catalogue_team_patches x
        where x.aud = p_aud and x.nb <> p_nb for update skip locked);
    end if;
  end if;
  return case when v_mine then v end;
end $$;

-- How long a viewer told to wait should wait (ms): the pages the server's slots still have to compute, at about 400 ms
-- a page over the slots, between 0.7 and 8 s, spread by ±25% so that the waiting viewers do not come back together, and
-- never past 8 s. The slots are server-wide (review finding wide-geo-memo-5: counting this audience's pages alone told
-- the viewers of 50 teams to come back dozens of times a page), so the backlog is the pages this audience's event still
-- lacks and those of every other event being computed now (events with a page kept in the last 30 s). Each such event
-- counts the pages it still lacks against every page it has kept, recent or not (verifier finding, round 2: counting
-- only the recent rows made a finished event look unfinished, and one under way lack too many pages).
create function naturecare_private.catalogue_wide_retry_ms(p_aud uuid, p_key text, p_nb integer) returns integer
language sql volatile set search_path = '' as $$
  select least(8000, (greatest(700, least(8000,
      ((p_nb - (select count(*) from naturecare_private.catalogue_team_patches t where t.aud = p_aud and t.mkey = p_key and t.nb = p_nb))
        + coalesce((select sum(greatest(0, e.nb - (select count(*) from naturecare_private.catalogue_team_patches x
              where x.aud = e.aud and x.mkey = e.mkey and x.nb = e.nb)))
            from (select distinct t.aud, t.mkey, t.nb from naturecare_private.catalogue_team_patches t
              where t.at > pg_catalog.now() - interval '30 seconds' and not (t.aud = p_aud and t.mkey = p_key)) e), 0)) * 400
      / greatest(1, coalesce(nullif(pg_catalog.current_setting('naturecare.catalogue_wide_slots', true), '')::integer, 2))))
    * (0.75 + pg_catalog.random() / 2))::integer)
$$;

-- The computation of pages p_bs (catalogue_wide_page's miss) from one read of the mirrored RPC, each kept when p_keep;
-- returns the first one.
create function naturecare_private.catalogue_wide_build(p_kind "char", p_aud uuid, p_key text, p_group text, p_nb integer, p_bs integer[],
  p_keep boolean)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v jsonb; v_first jsonb; v_fams uuid[]; v_all_fams uuid[]; v_doc jsonb; v_all_doc jsonb; v_snap pg_snapshot; p_b integer;
  v_all text[] := naturecare_private.catalogue_patch_fields('all'); v_fields text[] := naturecare_private.catalogue_patch_fields(p_group);
  v_n integer; v_gidx integer[]; v_sup boolean := pg_catalog.left(p_key, 2) = 's|';
  v_bkey text; v_bbody jsonb; v_bsnap pg_snapshot; v_bt timestamptz;
  v_ev text := naturecare_private.catalogue_wide_event(p_kind, p_aud);
begin
  v_n := pg_catalog.cardinality(v_all);
  v_gidx := array(select pg_catalog.array_position(v_all, f.f) from pg_catalog.unnest(v_fields) with ordinality f(f, o) order by f.o);
  v_all_fams := array(select f from naturecare_private.catalogue_base_fams() f where naturecare_private.catalogue_bucket(f, p_nb) = any(p_bs));
  -- The cards and the snapshot they were read under, in one statement (the base of the audience's next wide patch).
  perform pg_catalog.set_config('naturecare.catalogue_fams', coalesce(v_all_fams, '{}')::text, true),
    pg_catalog.set_config('naturecare.catalogue_top', '', true);
  if p_kind = 's' then
    select public.supervisor_storefront_catalog(), pg_catalog.pg_current_snapshot() into v_all_doc, v_snap;
  else
    select public.commerce_catalog(), pg_catalog.pg_current_snapshot() into v_all_doc, v_snap;
  end if;
  perform pg_catalog.set_config('naturecare.catalogue_fams', '', true);
  foreach p_b in array p_bs loop
  v_fams := array(select f from pg_catalog.unnest(v_all_fams) f where naturecare_private.catalogue_bucket(f, p_nb) = p_b);
  v_doc := pg_catalog.jsonb_build_object('products', coalesce((select pg_catalog.jsonb_agg(c.card order by c.n)
    from (select e.p card, e.n, coalesce((e.p -> 'family' ->> 'id')::uuid,
        (select coalesce(q.family_id, q.id) from public.products q where q.id = (e.p ->> 'id')::uuid limit 1), (e.p ->> 'id')::uuid) fam
      from pg_catalog.jsonb_array_elements(coalesce(v_all_doc -> 'products', '[]'::jsonb)) with ordinality e(p, n)) c
    where c.fam = any(v_fams)), '[]'::jsonb));
  -- The base: the audience's latest other wide patch of this page, of an earlier event first (a viewer can be at the
  -- previous event's page; another key of this event is never her copy).
  select t.mkey, t.body, t.snap, t.at into v_bkey, v_bbody, v_bsnap, v_bt from naturecare_private.catalogue_team_patches t
  where t.aud = p_aud and t.nb = p_nb and t.bucket = p_b and (pg_catalog.left(t.mkey, 2) = 's|') = v_sup and t.mkey <> p_key
    and t.snap is not null
  order by t.ev is not distinct from v_ev, t.at desc limit 1;
  with cf as materialized (
    select c.fam, c.gkey, naturecare_private.catalogue_patch_of(c.card, v_all) p from naturecare_private.catalogue_card_fams(v_doc) c
  ), bi as materialized (
    select i ->> 'k' k, i -> 'p' p from pg_catalog.jsonb_array_elements(coalesce(v_bbody -> 'items', '[]'::jsonb)) i
  ), d as materialized (
    select cf.fam, cf.gkey, cf.p, case
        when bi.p is null or bi.p -> 1 is distinct from cf.p -> 1
          or (select pg_catalog.jsonb_agg(o -> 0) from pg_catalog.jsonb_array_elements(coalesce(cf.p -> (2 + v_n), '[]'::jsonb)) o)
            is distinct from (select pg_catalog.jsonb_agg(o -> 0) from pg_catalog.jsonb_array_elements(coalesce(bi.p -> (2 + v_n), '[]'::jsonb)) o)
          then v_gidx
        else array(select g.i from pg_catalog.unnest(v_gidx) with ordinality g(i, o)
          where cf.p -> (1 + g.i) is distinct from bi.p -> (1 + g.i)
            or exists (select 1 from pg_catalog.jsonb_array_elements(coalesce(cf.p -> (2 + v_n), '[]'::jsonb)) with ordinality x(q, m)
              where x.q -> g.i is distinct from bi.p -> (2 + v_n) -> (x.m::integer - 1) -> g.i)
          order by g.o) end idx
    from cf left join bi on bi.k = cf.gkey
  ), rm as materialized (
    -- `b`: the base had that card, so a viewer at the base may hold it.
    select k.fam, k.gkey, exists (select 1 from bi where bi.k = k.gkey) b
    from naturecare_private.catalogue_fam_keys(v_fams, true) k where not exists (select 1 from cf where cf.gkey = k.gkey)
  ), dict as materialized (
    select naturecare_private.catalogue_dict(coalesce(v_doc -> 'products', '[]'), v_all) d
  ), ra as materialized (
    select coalesce(pg_catalog.jsonb_agg(naturecare_private.catalogue_project(cf.p, v_n, v_gidx) order by cf.gkey), '[]'::jsonb) r from cf
  ), rb as materialized (
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('f',
        (select pg_catalog.jsonb_agg(v_all[u.i] order by u.o) from pg_catalog.unnest(g.idx) with ordinality u(i, o)), 'r', g.r)), '[]'::jsonb) r
    from (select d.idx, pg_catalog.jsonb_agg(naturecare_private.catalogue_project(d.p, v_n, d.idx) order by d.gkey) r
      from d where pg_catalog.cardinality(d.idx) > 0 group by d.idx) g
  )
  select pg_catalog.jsonb_build_object(
    'f', pg_catalog.to_jsonb(v_fields), 'fa', pg_catalog.to_jsonb(v_all),
    'dict', (select dict.d from dict),
    'items', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('f', cf.fam, 'k', cf.gkey, 'p', cf.p)) from cf), '[]'),
    'base', v_bkey, 'bsnap', v_bsnap::text, 'bt', v_bt,
    'diff', case when v_bkey is not null then coalesce((select pg_catalog.jsonb_object_agg(d.gkey, d.idx) from d
      where pg_catalog.cardinality(d.idx) > 0), '{}'::jsonb) end,
    'removed', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('f', rm.fam, 'k', rm.gkey, 'b', rm.b)) from rm), '[]'),
    'va', pg_catalog.jsonb_build_object(
      'rows', case when pg_catalog.jsonb_array_length(ra.r) > 0
        then pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('f', pg_catalog.to_jsonb(v_fields), 'r', ra.r)) else '[]'::jsonb end,
      'dict', naturecare_private.catalogue_dict_of(ra.r, (select dict.d from dict)),
      'removed', coalesce((select pg_catalog.jsonb_agg(rm.gkey order by rm.gkey) from rm), '[]')),
    'vb', case when v_bkey is not null then pg_catalog.jsonb_build_object(
      'rows', rb.r,
      'dict', naturecare_private.catalogue_dict_of(rb.r, (select dict.d from dict)),
      'removed', coalesce((select pg_catalog.jsonb_agg(rm.gkey order by rm.gkey) from rm where rm.b), '[]')) end)
  into v from ra, rb;
  if p_keep then
    insert into naturecare_private.catalogue_team_patches(aud, mkey, nb, bucket, body, snap, ev) values (p_aud, p_key, p_nb, p_b, v, v_snap, v_ev)
    on conflict do nothing;
    -- A bounded memo (owner's decision of 2026-12-20): an audience keeps the two latest events of each page, this one
    -- (every key of it: viewers whose windows hold its log row, its clock boundary or both) and the one before, its
    -- base. Events are ordered by the event the server knew when each page was kept (review finding wide-geo-memo-6: by
    -- build time, a late rebuild of an older event evicted the current event's page); only current events' pages are
    -- kept (catalogue_wide_page). An older event's page is never read again by a viewer at the base, and a late viewer
    -- of an older event whose page is gone has it computed again for her call, exact as before; the log's prune still
    -- trims the rest. 257 MB after one load day at 5,200 SKUs before this bound. A row another builder is deleting is
    -- skipped, never waited for.
    delete from naturecare_private.catalogue_team_patches t
    where (t.aud, t.mkey, t.nb, t.bucket) in (select x.aud, x.mkey, x.nb, x.bucket from naturecare_private.catalogue_team_patches x
      where x.aud = p_aud and x.nb = p_nb and x.bucket = p_b and (pg_catalog.left(x.mkey, 2) = 's|') = v_sup
        and x.ev is distinct from v_ev
        and x.ev is distinct from (select y.ev from naturecare_private.catalogue_team_patches y
          where y.aud = p_aud and y.nb = p_nb and y.bucket = p_b and (pg_catalog.left(y.mkey, 2) = 's|') = v_sup
            and y.ev is distinct from v_ev
          group by y.ev order by pg_catalog.max(y.at) desc limit 1)
      for update skip locked);
  end if;
  v_first := coalesce(v_first, v);
  end loop;
  return v_first;
end $$;

-- The entries of a dictionary that patch rows refer to (`{"$": hash}` anywhere in them).
create function naturecare_private.catalogue_dict_of(p_rows jsonb, p_dict jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce((select pg_catalog.jsonb_object_agg(h.h, p_dict -> h.h) from (
    select distinct pg_catalog.jsonb_path_query(p_rows, 'lax $.**."$"') #>> '{}' h) h where p_dict ? h.h), '{}'::jsonb)
$$;

-- The order of a viewer's cards, with its hash (§6.7).
create function naturecare_private.catalogue_order(p_team uuid) returns table (keys text[], hash text)
language sql stable set search_path = '' as $$
  select coalesce(pg_catalog.array_agg(o.gkey order by o.pos), '{}'),
    pg_catalog.left(pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(coalesce(pg_catalog.string_agg(o.gkey, ',' order by o.pos), ''), 'UTF8')), 'hex'), 16)
  from naturecare_private.catalogue_card_order(p_team) o
$$;

-- The card order with each card's sort key, for every card (p_fams null) or the cards of some families: the same
-- visible filter, drop rule and card representative as catalogue_card_order. A card sorts by the (name, id) of the
-- first member of its card group (its family's option members, or its family's option-less members), then by its own
-- first member's (name, id): ordered by those four values it is catalogue_card_order's order exactly.
create function naturecare_private.catalogue_card_order_keys(p_team uuid, p_fams uuid[])
returns table(gkey text, sk_name text, sk_id uuid, sk_own_name text, sk_own_id uuid)
language sql stable set search_path = '' as $$
  with visible as materialized (
    select p.id, p.name, coalesce(p.family_id, p.id) fam, p.option_value, p.option_position
    from public.products p join public.product_categories c on c.id = p.category_id and c.active
      left join public.sales_teams t on t.id = p_team join public.commerce_settings s on s.id
      left join public.team_product_margins m on m.team_id = p_team and m.product_id = p.id
    where p.active and p.app_published and p.archived_at is null and p.marketer_profit_cap is not null
      and (p_fams is null or p.id = any(p_fams) or p.family_id = any(p_fams))
      and (p_team is null or naturecare_private.team_price_valid(p.price, coalesce(m.margin, t.default_margin), m.pin_blocked,
        s.supervisor_min, s.supervisor_max))
  ), dropped as materialized (
    select d.id from naturecare_private.seller_dropped(p_team, (select array_agg(v.id) from visible v)) d(id)
  ), kept as materialized (
    select v.* from visible v where not exists (select 1 from dropped d where d.id = v.id)
  ), m as (
    select k.*, case when k.option_value is null then k.id
        else first_value(k.id) over (partition by k.fam, k.option_value is null order by (k.id = k.fam) desc, k.option_position, k.name, k.id) end card,
      first_value(k.name) over (partition by k.fam, k.option_value is null order by k.name, k.id) gn,
      first_value(k.id) over (partition by k.fam, k.option_value is null order by k.name, k.id) gi
    from kept k
  )
  select distinct on (m.card) case when m.option_value is null then 's:' || m.card else 'f:' || m.fam end, m.gn, m.gi, m.name, m.id
  from m order by m.card, m.name, m.id
$$;

-- The order memo's total (review finding wide-geo-memo-9): one row per audience and viewer kind, about 373 kB each at
-- 5,200 SKUs (the four sort keys of every family), so at most naturecare.catalogue_order_memo_total rows (default 200,
-- about 75 MB), the oldest evicted when a write adds a row. It reads the memo's rows (at most the total and the rows
-- just added), one caller at a time (a try-lock), and skips a row another call is writing: never waited for. An
-- evicted order is only computed again.
create function naturecare_private.catalogue_order_memo_trim() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_total integer := coalesce(nullif(pg_catalog.current_setting('naturecare.catalogue_order_memo_total', true), '')::integer, 200);
  v_n integer; v_gone integer;
begin
  select pg_catalog.count(*)::integer into v_n from naturecare_private.catalogue_order_memo;
  if v_n <= v_total
    or not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('naturecare-catalogue-memo|order-total', 0)) then
    return 0;
  end if;
  delete from naturecare_private.catalogue_order_memo m
  where (m.maud, m.kind) in (select x.maud, x.kind from naturecare_private.catalogue_order_memo x
    order by x.at, x.maud, x.kind limit v_n - v_total for update skip locked);
  get diagnostics v_gone = row_count;
  return v_gone;
end $$;

-- The order of a viewer's cards through the audience's order memo (gap plan step 5): p_kind and p_team name the
-- audience ('m' a marketer team, 's' a supervisor's team; null: no memo), p_aud its rank audience, p_order_team the team
-- whose order it is (null: a supervisor's). The memo is the order as of its snapshot and clock; it is the order now when
-- catalogue_changed between them and now finds nothing that may move a card. When the only changes are cards that may
-- move (`pos` families, no card that may appear or vanish, nothing wide or complete), the moved families' entries are
-- computed again with their sort keys and merged into the memo's (incremental re-sort: the products read are those of
-- the moved families, not the catalogue). Otherwise the order is computed again. Either result is kept on a writable
-- call (a later snapshot never gives way to an earlier one).
create function naturecare_private.catalogue_order_of(p_kind "char", p_team uuid, p_aud uuid, p_order_team uuid)
returns table (keys text[], hash text)
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_m record; v_x jsonb; v_keys text[]; v_hash text; v_snap pg_snapshot; v_cur pg_snapshot; v_pos uuid[];
  v_n text[]; v_i uuid[]; v_on text[]; v_oi uuid[]; v_done boolean := false;
  v_write boolean := pg_catalog.current_setting('transaction_read_only') = 'off'; v_added boolean;
begin
  if p_team is not null then
    select m.snap, m.at, m.keys, m.hash, m.sk_name, m.sk_id, m.sk_own_name, m.sk_own_id into v_m
    from naturecare_private.catalogue_order_memo m
    where m.maud = p_team and m.kind = p_kind
      and pg_catalog.pg_snapshot_xmin(m.snap) >= (select s.pruned_through from naturecare_private.catalogue_log_state s);
    v_cur := pg_catalog.pg_current_snapshot();
    if v_m.keys is not null and v_m.at <= pg_catalog.now()
      and naturecare_private.catalogue_snap_within(v_m.snap, v_cur) then
      v_x := naturecare_private.catalogue_changed(p_kind, p_team, p_aud, v_m.snap, v_cur, v_m.at, pg_catalog.now());
      if not (v_x ->> 'ordish')::boolean then
        -- The memo is the order as of this snapshot too: move its snapshot and clock forward (at most once a minute,
        -- and only when no other call of the audience is writing it), so that the next check reads a short window of
        -- the log, not everything since the memo was computed (review finding M4).
        if v_write and v_m.at < pg_catalog.now() - interval '1 minute' and pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('naturecare-catalogue-memo|order|' || p_team::text || '|' || p_kind::text, 0)) then
          update naturecare_private.catalogue_order_memo m set snap = v_cur, at = pg_catalog.now()
          where m.maud = p_team and m.kind = p_kind and m.hash = v_m.hash
            and pg_catalog.pg_snapshot_xmax(m.snap) <= pg_catalog.pg_snapshot_xmax(v_cur);
        end if;
        return query select v_m.keys, v_m.hash;
        return;
      end if;
      -- The incremental re-sort: only cards that may move, and a memo with its sort keys.
      if v_m.sk_name is not null and not (v_x ->> 'ordf')::boolean and not (v_x ->> 'wide')::boolean
        and not (v_x ->> 'complete')::boolean and pg_catalog.jsonb_array_length(v_x -> 'pos') > 0 then
        v_pos := array(select pg_catalog.jsonb_array_elements_text(v_x -> 'pos')::uuid);
        with fresh as materialized (
          select * from naturecare_private.catalogue_card_order_keys(p_order_team, v_pos)
        ), held as materialized (
          select u.k, u.n, u.i, u.on_, u.oi from rows from (pg_catalog.unnest(v_m.keys), pg_catalog.unnest(v_m.sk_name), pg_catalog.unnest(v_m.sk_id),
            pg_catalog.unnest(v_m.sk_own_name), pg_catalog.unnest(v_m.sk_own_id)) u(k, n, i, on_, oi)
        ), mine as (
          -- The memo's entries of the moved families: their group keys, looked up by key.
          select h.k from held h where h.k in (select 'f:' || x::text from pg_catalog.unnest(v_pos) x
            union select 's:' || q.id::text from public.products q where q.id = any(v_pos) or q.family_id = any(v_pos))
        ), merged as (
          select h.k, h.n, h.i, h.on_, h.oi from held h where not h.k in (select f.gkey from fresh f)
          union all
          select f.gkey, f.sk_name, f.sk_id, f.sk_own_name, f.sk_own_id from fresh f
        )
        -- Nothing may appear or vanish, so the moved families' cards are the ones the memo holds; any difference (it
        -- should not happen) falls back to the whole order.
        select (select pg_catalog.count(*) from mine) = (select pg_catalog.count(*) from fresh)
            and not exists (select 1 from fresh f where not f.gkey in (select mi.k from mine mi)),
          coalesce(pg_catalog.array_agg(g.k order by g.n, g.i, g.on_, g.oi), '{}'),
          pg_catalog.array_agg(g.n order by g.n, g.i, g.on_, g.oi), pg_catalog.array_agg(g.i order by g.n, g.i, g.on_, g.oi),
          pg_catalog.array_agg(g.on_ order by g.n, g.i, g.on_, g.oi), pg_catalog.array_agg(g.oi order by g.n, g.i, g.on_, g.oi)
        into v_done, v_keys, v_n, v_i, v_on, v_oi from merged g;
        v_snap := v_cur;
      end if;
    end if;
  end if;
  if not v_done then
    -- A wide event's last page (the core sets naturecare.catalogue_order_slot): the whole order is computed under a
    -- wide slot, as the pages are, or not at all (no row: the core answers `wait`). Fifty teams' last pages computing
    -- their whole orders at once, on four cores shared with the pages, ran one of them into the 8 s timeout (0.7 s
    -- alone at 5,200 SKUs).
    -- One call of the audience computes it (the order memo's try-lock, held to the commit); the others wait for the memo.
    if pg_catalog.current_setting('naturecare.catalogue_order_slot', true) = 'on'
      and ((p_team is not null and v_write and not pg_catalog.pg_try_advisory_xact_lock(
          pg_catalog.hashtextextended('naturecare-catalogue-memo|order|' || p_team::text || '|' || p_kind::text, 0)))
        or not naturecare_private.catalogue_wide_slot(coalesce(p_team, '00000000-0000-4000-8000-00000000000b'), p_kind)) then
      return;
    end if;
    select coalesce(pg_catalog.array_agg(o.gkey order by o.sk_name, o.sk_id, o.sk_own_name, o.sk_own_id), '{}'),
      pg_catalog.array_agg(o.sk_name order by o.sk_name, o.sk_id, o.sk_own_name, o.sk_own_id),
      pg_catalog.array_agg(o.sk_id order by o.sk_name, o.sk_id, o.sk_own_name, o.sk_own_id),
      pg_catalog.array_agg(o.sk_own_name order by o.sk_name, o.sk_id, o.sk_own_name, o.sk_own_id),
      pg_catalog.array_agg(o.sk_own_id order by o.sk_name, o.sk_id, o.sk_own_name, o.sk_own_id),
      pg_catalog.pg_current_snapshot()
    into v_keys, v_n, v_i, v_on, v_oi, v_snap from naturecare_private.catalogue_card_order_keys(p_order_team, null) o;
  end if;
  v_hash := pg_catalog.left(pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.array_to_string(v_keys, ','), 'UTF8')), 'hex'), 16);
  -- Kept only when no other call of the audience is writing the memo: a busy row is skipped, never waited for (review
  -- finding M2: concurrent members of one team queued on the memo rows until the statement timeout).
  if p_team is not null and v_write and pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('naturecare-catalogue-memo|order|' || p_team::text || '|' || p_kind::text, 0)) then
    with w as (
      insert into naturecare_private.catalogue_order_memo as m (maud, kind, snap, at, keys, hash, sk_name, sk_id, sk_own_name, sk_own_id)
      values (p_team, p_kind, v_snap, pg_catalog.now(), v_keys, v_hash, v_n, v_i, v_on, v_oi)
      on conflict (maud, kind) do update set snap = excluded.snap, at = excluded.at, keys = excluded.keys, hash = excluded.hash,
        sk_name = excluded.sk_name, sk_id = excluded.sk_id, sk_own_name = excluded.sk_own_name, sk_own_id = excluded.sk_own_id
        where pg_catalog.pg_snapshot_xmax(m.snap) <= pg_catalog.pg_snapshot_xmax(excluded.snap)
      returning (m.xmax::text = '0') added
    )
    select coalesce(pg_catalog.bool_or(w.added), false) into v_added from w;
    -- A new audience's row: the memo's total is checked (an update adds nothing).
    if v_added then perform naturecare_private.catalogue_order_memo_trim(); end if;
  end if;
  return query select v_keys, v_hash;
end $$;

-- The sync (spec §6). p_kind 'm': a marketer, after commerce_catalog's gate, p_viewer her membership (member_id());
-- 's': a supervisor, after supervisor_storefront_catalog's gate, p_viewer her team (supervisor_sale_team()). It sets the
-- viewer memo once, before any other call, and resets it before returning. Private: never granted (p_viewer is trusted).
create function naturecare_private.catalogue_sync_core(p_kind "char", p_cursor text, p_page text, p_viewer uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  base constant uuid := '00000000-0000-4000-8000-00000000000b';
  us constant interval := interval '1 microsecond';
  -- The first page's snapshot: the labels wrapper's (20261221123500), taken before its lane, or now.
  v_now pg_snapshot := coalesce(nullif(pg_catalog.current_setting('naturecare.catalogue_first', true), '')::pg_snapshot,
    pg_catalog.pg_current_snapshot());
  v_member uuid; v_team uuid; v_order_team uuid; v_aud uuid; v_maud uuid; v_mpre text := ''; v_view text; v_epoch integer;
  v_parts text[]; v_cview text; v_ctop text; v_t_old timestamptz; v_old pg_snapshot;
  v_first pg_snapshot := v_now; v_t_first timestamptz := pg_catalog.now(); v_b integer := 0; v_nb integer; v_th text; v_cap integer; v_new integer; v_cnt integer;
  v_reason text; v_w jsonb; v_cards uuid[]; v_patch uuid[]; v_both uuid[]; v_fams uuid[]; v_ids uuid[];
  v_doc jsonb; v_cardsj jsonb := '[]'; v_patches jsonb := '[]'; v_removed text[] := '{}'; v_returned text[] := '{}';
  v_wide jsonb; v_order text[]; v_hash text; v_out jsonb; v_lanes uuid[]; v_rows jsonb; v_pcards jsonb; v_dict jsonb := '{}';
  v_fields text[] := naturecare_private.catalogue_patch_fields('all');
  v_fa text[]; v_gidx integer[]; v_forced uuid[]; v_bsnap pg_snapshot; v_bt timestamptz; v_bw jsonb;
  v_top boolean; v_hit jsonb; v_miss uuid[]; v_x jsonb; v_msnap pg_snapshot; v_mr record; v_topj jsonb; v_tm record;
  v_write boolean := pg_catalog.current_setting('transaction_read_only') = 'off'; v_wait boolean := false;
  v_nall integer; v_win boolean := false; v_whit jsonb := '{}'; v_wnew jsonb; v_wlock boolean := false; v_lane text[];
  v_ordered boolean := false; v_wwait boolean := false;
begin
  if p_kind = 's' then
    v_team := p_viewer;
    v_aud := base;
    -- A supervisor's cards carry her own team's point campaigns, so her wide patches are kept per team, apart from
    -- the marketers' (review finding: one BASE memo served one team's campaigns to every supervisor).
    v_maud := coalesce(v_team, base); v_mpre := 's|';
  else
    v_member := p_viewer;
    select m.team_id into v_team from public.marketer_memberships m where m.id = v_member;
    v_aud := v_team; v_order_team := v_team; v_maud := v_team;
  end if;
  -- The gate's answer, memoised for the rest of this call (20261221121000).
  perform pg_catalog.set_config('naturecare.catalogue_viewer', naturecare_private.catalogue_viewer_bind() || '|'
    || coalesce(v_member::text, '') || '|' || coalesce(v_team::text, '') || '|' || p_kind::text, true);
  select s.schema_epoch into v_epoch from naturecare_private.catalogue_log_state s;
  v_view := pg_catalog.left(pg_catalog.md5(p_kind::text || '|' || coalesce(v_member::text, '') || '|' || coalesce(v_team::text, '')
    || '|' || coalesce(auth.uid()::text, '') || '|' || coalesce(v_epoch, 1)), 12);

  -- The full order, or the cards of a few families: neither moves the cursor.
  if p_page = 'order' then
    select o.keys, o.hash into v_order, v_hash from naturecare_private.catalogue_order_of(p_kind, v_team, v_aud, v_order_team) o;
    perform pg_catalog.set_config('naturecare.catalogue_viewer', '', true);
    return pg_catalog.jsonb_build_object('schema', 2, 'order', pg_catalog.to_jsonb(v_order), 'order_hash', v_hash);
  end if;
  if pg_catalog.left(coalesce(p_page, ''), 6) = 'cards:' then
    begin
      v_ids := pg_catalog.string_to_array(pg_catalog.substr(p_page, 7), ',')::uuid[];
    exception when others then v_ids := '{}';
    end;
    v_fams := array(select distinct y.f from (select coalesce(q.family_id, q.id) f from public.products q where q.id = any(v_ids)
      union select x from pg_catalog.unnest(v_ids) x) y limit 300);
    v_doc := naturecare_private.catalogue_page(p_kind, v_fams, false);
    v_returned := array(select c.gkey from naturecare_private.catalogue_card_fams(v_doc) c);
    select o.keys, o.hash into v_order, v_hash from naturecare_private.catalogue_order_of(p_kind, v_team, v_aud, v_order_team) o;
    perform pg_catalog.set_config('naturecare.catalogue_viewer', '', true);
    return pg_catalog.jsonb_build_object('schema', 2, 'mode', 'delta', 'cards', coalesce(v_doc -> 'products', '[]'),
      'removed', pg_catalog.to_jsonb(array(select k.gkey from naturecare_private.catalogue_fam_keys(v_fams, false) k
        where not k.gkey = any(v_returned))),
      'after', coalesce((select pg_catalog.jsonb_object_agg(o.k, o.prev) from (
        select u.k, pg_catalog.lag(u.k) over (order by u.n) prev from pg_catalog.unnest(v_order) with ordinality u(k, n)) o
        where o.k = any(v_returned)), '{}'),
      'order_hash', v_hash);
  end if;

  -- The cursor and the page token. A malformed cursor means a complete set; a malformed page token is refused.
  begin
    v_parts := pg_catalog.string_to_array(p_cursor, '.');
    if pg_catalog.array_length(v_parts, 1) = 5 and v_parts[1] = 'c1' then
      v_t_old := 'epoch'::timestamptz + (v_parts[4]::bigint / 1000000) * interval '1 second' + (v_parts[4]::bigint % 1000000) * us;
      v_old := v_parts[5]::pg_snapshot;
      v_cview := v_parts[2]; v_ctop := v_parts[3];
    end if;
  exception when others then v_old := null;
  end;
  if p_page is not null then
    begin
      v_parts := pg_catalog.string_to_array(p_page, '.');
      if pg_catalog.array_length(v_parts, 1) <> 6 or v_parts[1] <> 'p1' then raise exception 'page'; end if;
      v_b := v_parts[2]::integer; v_nb := v_parts[3]::integer;
      v_t_first := 'epoch'::timestamptz + (v_parts[4]::bigint / 1000000) * interval '1 second' + (v_parts[4]::bigint % 1000000) * us;
      v_first := v_parts[5]::pg_snapshot; v_th := nullif(v_parts[6], '-');
      -- The token's time must lie between the cursor's and now: a later one would let a client store a wide patch
      -- computed before a boundary under that boundary's key (review finding).
      if v_b < 0 or v_nb < 1 or v_b >= v_nb or pg_catalog.pg_snapshot_xmax(v_first) > pg_catalog.pg_snapshot_xmax(v_now)
        or v_t_first > pg_catalog.now() or v_t_first < v_t_old then
        raise exception 'page';
      end if;
    exception when others then
      raise exception 'صفحة غير صالحة' using errcode = '22023';
    end;
  end if;

  if v_old is null then v_reason := 'first';
  elsif v_cview is distinct from v_view then v_reason := 'viewer';
  elsif pg_catalog.pg_snapshot_xmax(v_old) > pg_catalog.pg_snapshot_xmax(v_now) then v_reason := 'future';
  else
    v_w := naturecare_private.catalogue_changed(p_kind, v_team, v_aud, v_old, v_first, v_t_old, v_t_first);
    if (v_w ->> 'complete')::boolean then v_reason := 'global'; end if;
  end if;

  v_out := pg_catalog.jsonb_build_object('schema', 2, 'server_time', pg_catalog.now());
  if v_reason is not null then
    -- A complete set, paged by family hash; the top-level keys on the first page, the order on the last.
    if v_nb is null then v_nb := naturecare_private.catalogue_pages((select count(*) from naturecare_private.catalogue_base_fams())); end if;
    v_fams := array(select f from naturecare_private.catalogue_base_fams() f where naturecare_private.catalogue_bucket(f, v_nb) = v_b);
    v_doc := naturecare_private.catalogue_page(p_kind, v_fams, v_b = 0);
    v_out := v_out || pg_catalog.jsonb_build_object('mode', 'full', 'complete', true, 'reason', v_reason,
      'cards', coalesce(v_doc -> 'products', '[]'));
    if v_b = 0 then
      v_out := v_out || pg_catalog.jsonb_build_object('top', v_doc - 'products');
      v_th := naturecare_private.catalogue_top_ver(v_doc - 'products');
    end if;
    if v_b = v_nb - 1 then
      select o.keys, o.hash into v_order, v_hash from naturecare_private.catalogue_order_of(p_kind, v_team, v_aud, v_order_team) o;
      v_out := v_out || pg_catalog.jsonb_build_object('order', pg_catalog.to_jsonb(v_order), 'order_hash', v_hash);
    end if;
  else
    v_out := v_out || pg_catalog.jsonb_build_object('mode', 'delta');
    v_cards := array(select pg_catalog.jsonb_array_elements_text(v_w -> 'cards')::uuid);
    v_patch := array(select pg_catalog.jsonb_array_elements_text(v_w -> 'patches')::uuid);
    if v_nb is null then
      -- A wide patch's page count: the one its memo was computed with when the audience already has it (every viewer of
      -- the event then pages alike, and a memo hit reads no product: review finding, two counts of the base families
      -- per hit), otherwise the base families counted now.
      v_nb := case when (v_w ->> 'wide')::boolean
        then coalesce((select t.nb from naturecare_private.catalogue_team_patches t
            where t.aud = v_maud and t.mkey = v_mpre || (v_w ->> 'wide_key') order by t.at desc limit 1),
          naturecare_private.catalogue_pages((select count(*) from naturecare_private.catalogue_base_fams())))
        else naturecare_private.catalogue_pages(pg_catalog.cardinality(v_cards) + pg_catalog.cardinality(v_patch)) end;
    end if;
    -- A wide patch's page first (step 6): when it is not ready and this call cannot compute it, the viewer is told to
    -- come back (`mode: 'wait'`, `retry_ms`), with no cursor nor page token: hers stay as they were. The narrow part of
    -- the page still comes with it (review finding wide-geo-memo-2, §20.3: a limited offer that ran out, a hidden or
    -- recalled card, at the very next sync, not after the event's convergence): the cards and patches of the families
    -- changed for her, `removed`, the top-level keys and, on the first page, the lanes and the labels. The client
    -- applies them as it applies a delta and asks again; the answer that ends the wait sends them again with the rest.
    if (v_w ->> 'wide')::boolean then
      v_wide := naturecare_private.catalogue_wide_page(p_kind, v_maud, v_mpre || (v_w ->> 'wide_key'), v_w ->> 'wide_group', v_nb, v_b,
        p_page is not null);
      -- The last page also carries the order, which the event may have moved for the whole audience: one call of the
      -- audience recomputes it and the others wait for it (catalogue_order_of, under the order memo's try-lock and a
      -- wide slot), rather than every member at her last page computing the whole order at once (2 of 24,873 calls of a
      -- 5,200-SKU tier revision ran into the 8 s timeout there). Once it is computed, the memo answers the others
      -- without the lock (review finding wide-geo-memo-3: every last page took the lock, so a team's last pages ran one
      -- at a time).
      v_wait := v_wide is null;
      -- The order of a wide event's page comes before its narrow part (review finding, round 4): when it must wait for
      -- the order (every wide slot busy, or another call of the audience computing it), this answer is a wait too, and a
      -- wait carries the narrow part of every page, as any other wait does. Asked when the page holds full cards (their
      -- place) or is the last page (the order hash).
      if not v_wait and (v_w ->> 'ordish')::boolean and (v_b = v_nb - 1
          or exists (select 1 from pg_catalog.unnest(v_cards) f where naturecare_private.catalogue_bucket(f, v_nb) = v_b)) then
        perform pg_catalog.set_config('naturecare.catalogue_order_slot', 'on', true);
        select o.keys, o.hash into v_order, v_hash from naturecare_private.catalogue_order_of(p_kind, v_team, v_aud, v_order_team) o;
        perform pg_catalog.set_config('naturecare.catalogue_order_slot', '', true);
        v_ordered := true;
        v_wait := v_order is null;
      end if;
    end if;
    -- The narrow families of the whole window (every page): when they outnumber the card memo's cap, the narrow part is
    -- read from and kept in the audience's window memo (doc §27).
    v_nall := pg_catalog.cardinality(v_cards) + pg_catalog.cardinality(v_patch);
    -- The narrow part of this page; a wait answer carries that of every page (verifier, round 2: a wait on page 0 carried
    -- page 0's only, 1/16 of it at 5,200 SKUs, so a hide, a recall or a sold-out offer on another page still waited for
    -- the wide event). The pages that end the wait send their own again with the rest.
    if not v_wait then
      v_cards := array(select f from pg_catalog.unnest(v_cards) f where naturecare_private.catalogue_bucket(f, v_nb) = v_b);
      v_patch := array(select f from pg_catalog.unnest(v_patch) f where naturecare_private.catalogue_bucket(f, v_nb) = v_b);
    end if;
    v_both := v_cards || v_patch;
    -- The changed families of this page through the mirrored RPC: full cards where the content changed, field patches
    -- elsewhere; the top-level keys on the first page when anything but the lanes changed.
    v_top := v_b = 0 and (v_w ->> 'top')::boolean;
    if pg_catalog.cardinality(v_both) > 0 or v_top then
      -- The audience's card memo (gap plan step 3a): families whose kept cards nothing separates from this viewer's
      -- snapshot are taken from it; one catalogue_changed per distinct memo snapshot decides.
      v_hit := '{}'; v_miss := v_both;
      v_cap := coalesce(nullif(pg_catalog.current_setting('naturecare.catalogue_card_memo_cap', true), '')::integer, 300);
      v_win := v_team is not null and v_nall > v_cap;
      if v_win and pg_catalog.cardinality(v_both) > 0 then
        -- The audience's window memo (doc §27): the families whose kept body nothing separates from this viewer's
        -- snapshot, under the card memo's rule; one catalogue_changed per distinct snapshot of the memo decides.
        for v_mr in select * from naturecare_private.catalogue_window_memo_rows(v_team, p_kind, v_both, v_cards, v_old)
        loop
          v_msnap := v_mr.s::pg_snapshot;
          v_x := case
            when naturecare_private.catalogue_snap_within(v_msnap, v_first) and v_mr.at <= v_t_first
              then naturecare_private.catalogue_changed(p_kind, v_team, v_aud, v_msnap, v_first, v_mr.at, v_t_first)
            when naturecare_private.catalogue_snap_within(v_first, v_msnap) and v_t_first <= v_mr.at
              then naturecare_private.catalogue_changed(p_kind, v_team, v_aud, v_first, v_msnap, v_t_first, v_mr.at) end;
          continue when v_x is null or (v_x ->> 'complete')::boolean or (v_x ->> 'wide')::boolean;
          -- A lane of that window (an offer's remaining count, an option's stock) shown by a family's cards.
          v_lane := array(select pg_catalog.jsonb_array_elements_text(v_x -> 'u') union all select pg_catalog.jsonb_array_elements_text(v_x -> 'r')
            union all select pg_catalog.jsonb_array_elements_text(v_x -> 'a'));
          v_whit := v_whit || coalesce((select pg_catalog.jsonb_object_agg(e.key, e.value) from pg_catalog.jsonb_each(v_mr.bodies) e
            where not e.key in (select pg_catalog.jsonb_array_elements_text(v_x -> 'cards')
                union all select pg_catalog.jsonb_array_elements_text(v_x -> 'patches'))
              and (pg_catalog.cardinality(v_lane) = 0
                or not exists (select 1 from pg_catalog.jsonb_array_elements_text(e.value -> 'i') i where i = any(v_lane)))), '{}'::jsonb);
        end loop;
        v_miss := array(select f from pg_catalog.unnest(v_both) f where not v_whit ? f::text);
        -- The missing families are built by one call of the audience at a time, which keeps them (a try-lock per
        -- audience, held to the commit), and by at most a few calls of the server at a time (catalogue_window_slot).
        -- A call that gets neither builds nothing: it answers `wait` with the families it read back (its cursor and page
        -- token stay as they were), and its retry reads the rest back once they are kept. A read-only transaction,
        -- which cannot keep them, builds them for itself.
        if pg_catalog.cardinality(v_miss) > 0 and v_write then
          v_wlock := pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('naturecare-catalogue-memo|window|' || v_team::text || '|' || p_kind::text, 0))
            and naturecare_private.catalogue_window_slot();
          if not v_wlock then
            v_miss := '{}';
            if not v_wait then v_wait := true; v_wwait := true; end if;
          end if;
        end if;
      elsif v_team is not null and pg_catalog.cardinality(v_both) > 0 then
        for v_mr in select * from naturecare_private.catalogue_card_memo_rows(v_team, p_kind, v_both, v_old)
        loop
          v_msnap := v_mr.s::pg_snapshot;
          v_x := case
            when naturecare_private.catalogue_snap_within(v_msnap, v_first) and v_mr.at <= v_t_first
              then naturecare_private.catalogue_changed(p_kind, v_team, v_aud, v_msnap, v_first, v_mr.at, v_t_first)
            when naturecare_private.catalogue_snap_within(v_first, v_msnap) and v_t_first <= v_mr.at
              then naturecare_private.catalogue_changed(p_kind, v_team, v_aud, v_first, v_msnap, v_t_first, v_mr.at) end;
          continue when v_x is null or (v_x ->> 'complete')::boolean or (v_x ->> 'wide')::boolean;
          v_hit := v_hit || coalesce((select pg_catalog.jsonb_object_agg(e.key, e.value) from pg_catalog.jsonb_each(v_mr.cards) e
            where not e.key in (select pg_catalog.jsonb_array_elements_text(v_x -> 'cards')
                union all select pg_catalog.jsonb_array_elements_text(v_x -> 'patches'))
              -- A lane of that window (an offer's remaining count, an option's stock) shown by these cards.
              and not exists (select 1 from pg_catalog.jsonb_path_query(e.value, 'lax $.**.id') i
                where i #>> '{}' in (select pg_catalog.jsonb_array_elements_text(v_x -> 'u')
                  union all select pg_catalog.jsonb_array_elements_text(v_x -> 'r')
                  union all select pg_catalog.jsonb_array_elements_text(v_x -> 'a')))), '{}'::jsonb);
        end loop;
        v_miss := array(select f from pg_catalog.unnest(v_both) f where not v_hit ? f::text);
      end if;
      -- The top-level keys from the audience's top memo (gap plan step 3b), under the same rule with `top` in place of
      -- the family lists.
      v_topj := null;
      if v_top and v_team is not null then
        select m.snap, m.at, m.body into v_tm from naturecare_private.catalogue_top_memo m where m.maud = v_team and m.kind = p_kind
          and pg_catalog.pg_snapshot_xmin(m.snap) >= (select s.pruned_through from naturecare_private.catalogue_log_state s)
          and naturecare_private.catalogue_snap_within(v_old, m.snap);
        if v_tm.body is not null then
          v_x := case
            when naturecare_private.catalogue_snap_within(v_tm.snap, v_first) and v_tm.at <= v_t_first
              then naturecare_private.catalogue_changed(p_kind, v_team, v_aud, v_tm.snap, v_first, v_tm.at, v_t_first)
            when naturecare_private.catalogue_snap_within(v_first, v_tm.snap) and v_t_first <= v_tm.at
              then naturecare_private.catalogue_changed(p_kind, v_team, v_aud, v_first, v_tm.snap, v_t_first, v_tm.at) end;
          if v_x is not null and not (v_x ->> 'complete')::boolean and not (v_x ->> 'wide')::boolean and not (v_x ->> 'top')::boolean
            and not exists (select 1 from pg_catalog.jsonb_path_query(v_tm.body, 'lax $.**.id') i
              where i #>> '{}' in (select pg_catalog.jsonb_array_elements_text(v_x -> 'u')
                union all select pg_catalog.jsonb_array_elements_text(v_x -> 'r'))) then
            v_topj := v_tm.body;
          end if;
        end if;
      end if;
      -- The rest through the mirrored RPC, with the snapshot it read (the memo's), the top-level keys on page 0 if asked.
      v_doc := null;
      if pg_catalog.cardinality(v_miss) > 0 or (v_top and v_topj is null) then
        perform pg_catalog.set_config('naturecare.catalogue_fams', v_miss::text, true),
          pg_catalog.set_config('naturecare.catalogue_top', case when v_top and v_topj is null then 'on' else '' end, true);
        if p_kind = 's' then
          select public.supervisor_storefront_catalog(), pg_catalog.pg_current_snapshot() into v_doc, v_msnap;
        else
          select public.commerce_catalog(), pg_catalog.pg_current_snapshot() into v_doc, v_msnap;
        end if;
        perform pg_catalog.set_config('naturecare.catalogue_fams', '', true), pg_catalog.set_config('naturecare.catalogue_top', '', true);
        -- The window memo's families (doc §27): each family's body, kept by the call that holds the audience's lock.
        if v_win and pg_catalog.cardinality(v_miss) > 0 then
          v_wnew := coalesce((select pg_catalog.jsonb_object_agg(b.fam, b.body)
            from naturecare_private.catalogue_window_bodies(v_doc, v_miss, v_cards) b), '{}'::jsonb);
          if v_wlock then
            insert into naturecare_private.catalogue_window_memo as m (maud, kind, fam, snap, at, cards, body)
            select v_team, p_kind, e.key::uuid, v_msnap, pg_catalog.now(), e.value ? 'c', e.value from pg_catalog.jsonb_each(v_wnew) e
            on conflict (maud, kind, fam) do update set snap = excluded.snap, at = excluded.at, cards = excluded.cards, body = excluded.body
              where pg_catalog.pg_snapshot_xmax(m.snap) <= pg_catalog.pg_snapshot_xmax(excluded.snap);
            perform naturecare_private.catalogue_window_memo_trim();
          end if;
          v_whit := v_whit || v_wnew;
        end if;
        -- The memos are written only when no other call of the audience is writing them (a try-lock per audience and
        -- memo, held to the commit): a busy memo is skipped, never waited for (review finding M2).
        -- A write of more families than the audience's cap (a complete set, a catalogue-wide change) is not kept: the
        -- cap would evict most of it at once.
        if not v_win and v_team is not null and v_write and pg_catalog.cardinality(v_miss) > 0 and pg_catalog.cardinality(v_miss) <= v_cap
          and pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('naturecare-catalogue-memo|card|' || v_team::text || '|' || p_kind::text, 0)) then
          with w as (
            insert into naturecare_private.catalogue_card_memo as m (maud, kind, fam, snap, at, cards)
            select v_team, p_kind, f.f, v_msnap, pg_catalog.now(),
              coalesce((select pg_catalog.jsonb_agg(c.card order by c.gkey) from naturecare_private.catalogue_card_fams(v_doc) c where c.fam = f.f), '[]')
            from (select distinct x f from pg_catalog.unnest(v_miss) x order by 1) f
            on conflict (maud, kind, fam) do update set snap = excluded.snap, at = excluded.at, cards = excluded.cards
              where pg_catalog.pg_snapshot_xmax(m.snap) <= pg_catalog.pg_snapshot_xmax(excluded.snap)
            returning (m.xmax::text = '0') as added)
          select pg_catalog.count(*) filter (where w.added) into v_new from w;
          -- The audience's memo keeps its newest families only (owner's decision of 2026-12-20, bounded caps): at most
          -- naturecare.catalogue_card_memo_cap (default 300, one page of families), the oldest evicted under the same
          -- try-lock (at most an eighth more between batches). An evicted family is only computed again by the next
          -- viewer who needs it. The row count is kept in catalogue_card_memo_size, so a sync under the cap reads none of
          -- the audience's memo rows (catalogue-subset-work: one family's work must not grow with the catalogue).
          if v_new > 0 then
            insert into naturecare_private.catalogue_card_memo_size as s (maud, kind, n) values (v_team, p_kind, v_new)
            on conflict (maud, kind) do update set n = s.n + excluded.n
            returning s.n into v_cnt;
            -- Evicted in batches: only past an eighth over the cap, back down to the cap, so most writes evict nothing.
            if v_cnt > v_cap + v_cap / 8 then
              delete from naturecare_private.catalogue_card_memo m
              where m.maud = v_team and m.kind = p_kind and m.fam = any (array(select x.fam from naturecare_private.catalogue_card_memo x
                where x.maud = v_team and x.kind = p_kind order by x.at, x.fam limit v_cnt - v_cap));
              update naturecare_private.catalogue_card_memo_size s set n = v_cap where s.maud = v_team and s.kind = p_kind;
            end if;
            perform naturecare_private.catalogue_card_memo_trim();
          end if;
        end if;
        if v_top and v_topj is null then
          v_topj := v_doc - 'products';
          if v_team is not null and v_write and pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('naturecare-catalogue-memo|top|' || v_team::text || '|' || p_kind::text, 0)) then
            insert into naturecare_private.catalogue_top_memo as m (maud, kind, snap, at, body)
            values (v_team, p_kind, v_msnap, pg_catalog.now(), v_topj)
            on conflict (maud, kind) do update set snap = excluded.snap, at = excluded.at, body = excluded.body
              where pg_catalog.pg_snapshot_xmax(m.snap) <= pg_catalog.pg_snapshot_xmax(excluded.snap);
          end if;
        end if;
      end if;
      if v_top then
        -- Only the keys that changed when the cursor's version has the same key names (gap plan step 3b).
        v_th := naturecare_private.catalogue_top_ver(v_topj);
        if v_th is distinct from v_ctop then
          v_x := naturecare_private.catalogue_top_patch(v_topj, v_ctop);
          v_out := v_out || case when v_x is null then pg_catalog.jsonb_build_object('top', v_topj)
            else pg_catalog.jsonb_build_object('top_patch', v_x) end;
        end if;
      end if;
      if v_win then
        -- From the window memo's bodies (doc §27): the full cards of the families whose content changed, the patch rows
        -- of the others with their dictionary entries, in group key order as below; the removed keys of every family
        -- not returned by a card.
        with e as (
          select h.key::uuid fam, h.value b from pg_catalog.jsonb_each(v_whit) h
        ), ck as (
          select e.fam, k.k, k.n from e cross join lateral pg_catalog.jsonb_array_elements_text(e.b -> 'k') with ordinality k(k, n)
        )
        select coalesce((select pg_catalog.jsonb_agg(e.b -> 'c' -> (ck.n::integer - 1) order by ck.k) from ck join e on e.fam = ck.fam
            where ck.fam = any(v_cards)), '[]'),
          coalesce((select pg_catalog.jsonb_agg(e.b -> 'r' -> (ck.n::integer - 1) order by ck.k) from ck join e on e.fam = ck.fam
            where not ck.fam = any(v_cards)), '[]'),
          coalesce((select pg_catalog.jsonb_object_agg(d.key, d.value) from e cross join pg_catalog.jsonb_each(e.b -> 'd') d
            where not e.fam = any(v_cards)), '{}'),
          coalesce((select pg_catalog.array_agg(ck.k) from ck), '{}')
        into v_cardsj, v_rows, v_x, v_returned;
        if pg_catalog.jsonb_array_length(v_rows) > 0 then
          v_patches := pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('f', v_fields, 'r', v_rows));
          v_dict := v_x;
        end if;
        v_removed := array(select distinct m.m from pg_catalog.jsonb_each(v_whit) h
          cross join lateral pg_catalog.jsonb_array_elements_text(h.value -> 'm') m(m) where not m.m = any(v_returned));
      else
        with c as (
          select c.card, c.fam, c.gkey from naturecare_private.catalogue_card_fams(v_doc) c
          union all
          select e.card, h.key::uuid, naturecare_private.catalogue_gkey(e.card)
          from pg_catalog.jsonb_each(v_hit) h cross join pg_catalog.jsonb_array_elements(h.value) e(card)
        )
        select coalesce(pg_catalog.jsonb_agg(c.card order by c.gkey) filter (where c.fam = any(v_cards)), '[]'),
          coalesce(pg_catalog.jsonb_agg(naturecare_private.catalogue_patch_of(c.card, v_fields) order by c.gkey) filter (where not c.fam = any(v_cards)), '[]'),
          coalesce(pg_catalog.jsonb_agg(c.card order by c.gkey) filter (where not c.fam = any(v_cards)), '[]'),
          coalesce(pg_catalog.array_agg(c.gkey), '{}')
        into v_cardsj, v_rows, v_pcards, v_returned from c;
        if pg_catalog.jsonb_array_length(v_rows) > 0 then
          v_patches := pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('f', v_fields, 'r', v_rows));
          v_dict := naturecare_private.catalogue_dict(v_pcards, v_fields);
        end if;
        v_removed := array(select k.gkey from naturecare_private.catalogue_fam_keys(v_both, false) k where not k.gkey = any(v_returned));
      end if;
    end if;
    -- A wide patch (team margin, store-wide offer, wide tier revision): the team's memoised page, minus the families
    -- this answer computed now. Changed fields only when the viewer's copy is at the page's base: the base's snapshot
    -- is part of her cursor, the base's clock not after hers, and nothing wide reached her between them; then the
    -- families changed for her between the base and her cursor get their whole group, every other card only the
    -- fields that differ from the base (none: no row). Otherwise every card gets its whole group, as before.
    if (v_w ->> 'wide')::boolean and not v_wait then
      v_fa := array(select pg_catalog.jsonb_array_elements_text(v_wide -> 'fa'));
      v_gidx := array(select pg_catalog.array_position(v_fa, f.f) from pg_catalog.jsonb_array_elements_text(v_wide -> 'f') with ordinality f(f, o) order by f.o);
      v_forced := null;
      if v_wide ->> 'base' is not null and v_old is not null then
        v_bsnap := (v_wide ->> 'bsnap')::pg_snapshot; v_bt := (v_wide ->> 'bt')::timestamptz;
        -- What separates the base from the viewer's cursor, in whichever order they come (the base of a later page
        -- may be computed after the cursor of the sync that computed it).
        v_bw := case
          when naturecare_private.catalogue_snap_within(v_bsnap, v_old) and v_bt <= v_t_old
            then naturecare_private.catalogue_changed(p_kind, v_team, v_aud, v_bsnap, v_old, v_bt, v_t_old)
          when naturecare_private.catalogue_snap_within(v_old, v_bsnap) and v_t_old <= v_bt
            then naturecare_private.catalogue_changed(p_kind, v_team, v_aud, v_old, v_bsnap, v_t_old, v_bt) end;
        if v_bw is not null then
          if not (v_bw ->> 'complete')::boolean and not (v_bw ->> 'wide')::boolean then
            v_forced := array(select pg_catalog.jsonb_array_elements_text(v_bw -> 'cards')::uuid
              union select pg_catalog.jsonb_array_elements_text(v_bw -> 'patches')::uuid);
          end if;
        end if;
      end if;
      -- The page's pre-encoded answer when no narrow family of this answer overlaps it: every card's group, or at the
      -- base only what differs (catalogue_wide_build); otherwise it is cut from the items as before.
      if pg_catalog.cardinality(v_both) = 0 and (v_forced is null or pg_catalog.cardinality(v_forced) = 0)
        and v_wide -> (case when v_forced is null then 'va' else 'vb' end) is not null then
        v_x := v_wide -> (case when v_forced is null then 'va' else 'vb' end);
        v_patches := v_patches || (v_x -> 'rows');
        v_dict := v_dict || (v_x -> 'dict');
        v_removed := v_removed || array(select pg_catalog.jsonb_array_elements_text(v_x -> 'removed'));
      else
        with it as (
          select (i ->> 'f')::uuid fam, i ->> 'k' k, i -> 'p' p from pg_catalog.jsonb_array_elements(v_wide -> 'items') i
          where not (i ->> 'f')::uuid = any(v_both)
        ), sel as (
          select it.p, case when v_forced is null or it.fam = any(v_forced) then v_gidx
            else array(select pg_catalog.jsonb_array_elements_text(v_wide -> 'diff' -> it.k)::integer) end idx
          from it
        ), g as (
          select s.idx, pg_catalog.jsonb_agg(naturecare_private.catalogue_project(s.p, pg_catalog.cardinality(v_fa), s.idx)) r
          from sel s where pg_catalog.cardinality(s.idx) > 0 group by s.idx
        )
        select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('f',
            (select pg_catalog.jsonb_agg(v_fa[u.i] order by u.o) from pg_catalog.unnest(g.idx) with ordinality u(i, o)), 'r', g.r)), '[]')
        into v_rows from g;
        if pg_catalog.jsonb_array_length(v_rows) > 0 then
          v_patches := v_patches || v_rows;
          -- Only the dictionary entries these rows refer to.
          v_dict := v_dict || coalesce((select pg_catalog.jsonb_object_agg(h.h, v_wide -> 'dict' -> h.h) from (
            select distinct pg_catalog.jsonb_path_query(v_rows, 'lax $.**."$"') #>> '{}' h) h where v_wide -> 'dict' ? h.h), '{}'::jsonb);
        end if;
        -- Removed keys: at the base, only the cards the base had (and those of the families changed for her).
        v_removed := v_removed || array(select i ->> 'k' from pg_catalog.jsonb_array_elements(v_wide -> 'removed') i
          where not (i ->> 'f')::uuid = any(v_both)
            and (v_forced is null or (i ->> 'b')::boolean or (i ->> 'f')::uuid = any(v_forced)));
      end if;
    end if;
    if pg_catalog.jsonb_array_length(v_cardsj) > 0 then v_out := v_out || pg_catalog.jsonb_build_object('cards', v_cardsj); end if;
    if pg_catalog.jsonb_array_length(v_patches) > 0 then
      v_out := v_out || pg_catalog.jsonb_build_object('patches', v_patches)
        || case when v_dict <> '{}'::jsonb then pg_catalog.jsonb_build_object('dict', v_dict) else '{}'::jsonb end;
    end if;
    if pg_catalog.cardinality(v_removed) > 0 then v_out := v_out || pg_catalog.jsonb_build_object('removed', pg_catalog.to_jsonb(v_removed)); end if;
    -- The order, when a change may have moved, added or removed a card (§6.7): with full cards (their place), and after
    -- a wide patch (visibility may flip anywhere). A narrow field patch never rebuilds the whole order: the card order
    -- is by name, a card it hides is in `removed`, and one it shows is fetched with its place through `cards:`.
    -- A wait answer carries no order: its full cards are placed by the answer that ends the wait.
    if not v_wait and (v_w ->> 'ordish')::boolean and (pg_catalog.jsonb_array_length(v_cardsj) > 0
      or (v_b = v_nb - 1 and (v_w ->> 'wide')::boolean)) then
      -- A wide page's order was asked before its narrow part (above).
      if not v_ordered then
        perform pg_catalog.set_config('naturecare.catalogue_order_slot', case when (v_w ->> 'wide')::boolean then 'on' else '' end, true);
        select o.keys, o.hash into v_order, v_hash from naturecare_private.catalogue_order_of(p_kind, v_team, v_aud, v_order_team) o;
        perform pg_catalog.set_config('naturecare.catalogue_order_slot', '', true);
      end if;
      if v_order is null then
        -- Every wide slot is busy and the order must be computed again: the viewer comes back for this page.
        v_wait := true;
      elsif pg_catalog.jsonb_array_length(v_cardsj) > 0 then
        v_out := v_out || pg_catalog.jsonb_build_object('after', (select pg_catalog.jsonb_object_agg(o.k, o.prev) from (
          select u.k, pg_catalog.lag(u.k) over (order by u.n) prev from pg_catalog.unnest(v_order) with ordinality u(k, n)) o
          where o.k in (select naturecare_private.catalogue_gkey(x) from pg_catalog.jsonb_array_elements(v_cardsj) x)));
      end if;
      if v_b = v_nb - 1 and v_order is not null then v_out := v_out || pg_catalog.jsonb_build_object('order_hash', v_hash); end if;
    end if;
    -- The lanes, on the first page (§6.4): limited offers' remaining counts and the stock of the options a card can
    -- show (a hidden option's id never travels; its card is sent again without it).
    if v_b = 0 then
      v_lanes := array(select pg_catalog.jsonb_array_elements_text(v_w -> 'u')::uuid union
        select pg_catalog.jsonb_array_elements_text(v_w -> 'r')::uuid);
      if pg_catalog.cardinality(v_lanes) > 0 then
        v_out := v_out || coalesce((select pg_catalog.jsonb_build_object('remaining', pg_catalog.jsonb_object_agg(f.id, f.total_limit - naturecare_private.offer_used(f.id)))
          from public.product_offers f where f.id = any(v_lanes) and f.total_limit is not null and f.kind <> 'delivery' having count(*) > 0), '{}');
      end if;
      v_lanes := array(select pg_catalog.jsonb_array_elements_text(v_w -> 'a')::uuid);
      if pg_catalog.cardinality(v_lanes) > 0 then
        v_out := v_out || coalesce((select pg_catalog.jsonb_build_object('stock', pg_catalog.jsonb_object_agg(p.id,
            (select coalesce(sum(s.qty), 0) from public.stock s where s.product_id = p.id)
            - (select coalesce(sum(r.qty), 0) from public.stock_reservations r where r.product_id = p.id) > 0))
          from public.products p where p.id = any(v_lanes) and p.option_value is not null and p.active and p.app_published
            and p.archived_at is null having count(*) > 0), '{}');
      end if;
    end if;
  end if;

  if v_wait then
    perform pg_catalog.set_config('naturecare.catalogue_viewer', '', true);
    -- A wait for the window memo alone (doc §27) comes back after about a second (±25%), the time of one build.
    return v_out || pg_catalog.jsonb_build_object('mode', 'wait',
      'retry_ms', case when v_wwait and not (v_w ->> 'wide')::boolean
        then (coalesce(nullif(pg_catalog.current_setting('naturecare.catalogue_window_retry_ms', true), '')::integer, 1000)
          * (0.75 + pg_catalog.random() / 2))::integer
        else naturecare_private.catalogue_wide_retry_ms(v_maud, v_mpre || (v_w ->> 'wide_key'), v_nb) end);
  end if;
  if v_b = 0 then
    v_out := v_out || pg_catalog.jsonb_build_object('next_change_at', (select min(y.x) from (
      select f.starts_at x from public.product_offers f where f.active and f.starts_at > pg_catalog.now()
      union all select f.ends_at from public.product_offers f where f.active and f.ends_at > pg_catalog.now()
      union all select m.starts_at from public.marketer_point_campaigns m
        where m.active and (m.team_id is null or m.team_id = v_team) and m.starts_at > pg_catalog.now()
      union all select m.ends_at from public.marketer_point_campaigns m
        where m.active and (m.team_id is null or m.team_id = v_team) and m.ends_at > pg_catalog.now()
      union all select c.starts_at from public.product_collections c where c.active and c.starts_at > pg_catalog.now()
      union all select c.ends_at from public.product_collections c where c.active and c.ends_at > pg_catalog.now()) y));
  end if;
  if v_b < v_nb - 1 then
    v_out := v_out || pg_catalog.jsonb_build_object('page', 'p1.' || (v_b + 1) || '.' || v_nb || '.'
      || (extract(epoch from v_t_first) * 1000000)::bigint || '.' || v_first::text || '.' || coalesce(v_th, '-'));
  else
    v_out := v_out || pg_catalog.jsonb_build_object('cursor', 'c1.' || v_view || '.' || coalesce(v_th, v_ctop, '') || '.'
      || (extract(epoch from v_t_first) * 1000000)::bigint || '.' || v_first::text);
  end if;
  perform pg_catalog.set_config('naturecare.catalogue_viewer', '', true);
  return v_out;
end $$;

-- The public RPCs: the mirrored RPC's gate, once, then the core with its answer.
create function public.catalogue_sync(p_cursor text, p_page text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_member uuid := naturecare_private.member_id();
begin
  if v_member is null then raise exception 'يتطلب موافقة المشرفة وعضوية فعالة'; end if;
  return naturecare_private.catalogue_sync_core('m', p_cursor, p_page, v_member);
end $$;

create function public.supervisor_catalogue_sync(p_cursor text, p_page text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  return naturecare_private.catalogue_sync_core('s', p_cursor, p_page, (naturecare_private.supervisor_sale_team()).id);
end $$;

comment on function public.catalogue_sync(text, text) is
  'Change-only marketer catalogue (catalogue-delta spec §6). Runs on the primary only: the cursor is a snapshot.';
comment on function public.supervisor_catalogue_sync(text, text) is
  'Change-only supervisor storefront catalogue (catalogue-delta spec §6). Runs on the primary only: the cursor is a snapshot.';

revoke all on function public.catalogue_sync(text, text), public.supervisor_catalogue_sync(text, text) from public, anon;
grant execute on function public.catalogue_sync(text, text), public.supervisor_catalogue_sync(text, text) to authenticated;

revoke all on function naturecare_private.catalogue_bucket(uuid, integer), naturecare_private.catalogue_pages(bigint),
  naturecare_private.catalogue_base_fams(), naturecare_private.catalogue_fam_keys(uuid[], boolean),
  naturecare_private.catalogue_patch_fields(text), naturecare_private.catalogue_patch_value(jsonb, text),
  naturecare_private.catalogue_patch_of(jsonb, text[]), naturecare_private.catalogue_dict(jsonb, text[]),
  naturecare_private.catalogue_project(jsonb, integer, integer[]), naturecare_private.catalogue_snap_within(pg_snapshot, pg_snapshot),
  naturecare_private.catalogue_page("char", uuid[], boolean), naturecare_private.catalogue_card_fams(jsonb),
  naturecare_private.catalogue_card_memo_rows(uuid, "char", uuid[], pg_snapshot), naturecare_private.catalogue_card_memo_trim(),
  naturecare_private.catalogue_window_memo_rows(uuid, "char", uuid[], uuid[], pg_snapshot),
  naturecare_private.catalogue_window_bodies(jsonb, uuid[], uuid[]), naturecare_private.catalogue_window_memo_trim(),
  naturecare_private.catalogue_window_slot(),
  naturecare_private.catalogue_top_products(), naturecare_private.catalogue_top_ver(jsonb),
  naturecare_private.catalogue_top_patch(jsonb, text),
  naturecare_private.catalogue_changed("char", uuid, uuid, pg_snapshot, pg_snapshot, timestamptz, timestamptz),
  naturecare_private.catalogue_wide_page("char", uuid, text, text, integer, integer, boolean),
  naturecare_private.catalogue_wide_build("char", uuid, text, text, integer, integer[], boolean),
  naturecare_private.catalogue_wide_retry_ms(uuid, text, integer), naturecare_private.catalogue_wide_slot(uuid, "char"),
  naturecare_private.catalogue_wide_event("char", uuid), naturecare_private.catalogue_dict_of(jsonb, jsonb),
  naturecare_private.catalogue_order(uuid), naturecare_private.catalogue_order_memo_trim(),
  naturecare_private.catalogue_order_of("char", uuid, uuid, uuid), naturecare_private.catalogue_card_order_keys(uuid, uuid[]),
  naturecare_private.catalogue_sync_core("char", text, text, uuid)
  from public, anon, authenticated;
