-- A product shown again during a store-wide event comes back at once (acceptance, 22 December 2026).
--
-- While a store-wide event's pages are being computed, the sync answers `mode: 'wait'` with the narrow part of every
-- page (20261222103000_catalogue_sync.sql). It carried no place for its cards, because the whole order is computed under
-- a wide slot by the pages themselves: a card the phone did not hold (a product hidden and shown again, shown for the
-- first time, or moved to another family) had nowhere to go and stayed missing until the event ended. And a product a
-- price, a margin or an offer had hidden came back as a field patch, which a phone without the card cannot use.
--
-- A wait answer now also carries:
-- - `place: {<group key>: [<the nearest group keys before it>, …]}` for its cards whose family may have appeared,
--   vanished or moved: up to five keys, the nearest first, then null when the list reaches the start. The app puts the
--   card after the first of them it holds (some may be waiting for the event themselves);
-- - full cards, not patches, for the families a price, a margin or an offer may have hidden or shown, at most
--   naturecare.catalogue_wait_cards_cap of them (default 100), the logged changes first; the rest stay patches.
--
-- The place is read from the audience's order memo (catalogue_order_memo: the order with each entry's sort key), with the
-- entries of the families changed since then read again: no whole order is computed and no wide slot is taken. Without
-- a usable memo the order is asked for as a wide page asks for it (one call of the audience, under a slot), and an
-- answer that gets neither carries no `place`: the card then waits, as before, for the next retry.
--
-- An app of an earlier version ignores `place` and replaces a card it holds by the full card, as it always could. No
-- answer but a wait changes, and no old RPC. The two functions below are patched in place, as 20261222100000 does: an
-- unexpected body stops the migration. Rollback: docs/verification/catalogue-wait-cards-rollback.sql.

-- The place of some cards in a viewer's order: {group key: [the nearest keys before it, …, null at the start]}.
-- p_kind, p_team, p_aud and p_order_team as in catalogue_order_of. Null when no order can be read now.
create function naturecare_private.catalogue_wait_places(p_kind "char", p_team uuid, p_aud uuid, p_order_team uuid, p_fams uuid[])
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  near constant integer := 5;
  v_m record; v_x jsonb; v_cur pg_snapshot := pg_catalog.pg_current_snapshot(); v_fams uuid[]; v_keys text[]; v_out jsonb;
begin
  if p_team is not null then
    select m.snap, m.at, m.keys, m.sk_name, m.sk_id, m.sk_own_name, m.sk_own_id into v_m
    from naturecare_private.catalogue_order_memo m
    where m.maud = p_team and m.kind = p_kind and m.sk_name is not null and m.at <= pg_catalog.now()
      and pg_catalog.pg_snapshot_xmin(m.snap) >= (select s.pruned_through from naturecare_private.catalogue_log_state s)
      and naturecare_private.catalogue_snap_within(m.snap, v_cur);
  end if;
  if v_m.keys is not null then
    v_x := naturecare_private.catalogue_changed(p_kind, p_team, p_aud, v_m.snap, v_cur, v_m.at, pg_catalog.now());
    -- The families that may have appeared, vanished or moved since the memo, read again with these ones. A card the
    -- store-wide event itself hides or shows is left as the memo has it: the phone's order does not have that yet either.
    v_fams := array(select pg_catalog.jsonb_array_elements_text(v_x -> 'ord')::uuid
      union select pg_catalog.jsonb_array_elements_text(v_x -> 'pos')::uuid union select f from pg_catalog.unnest(p_fams) f);
    if not (v_x ->> 'complete')::boolean and pg_catalog.cardinality(v_fams) <= 1000 then
      with fresh as materialized (
        select * from naturecare_private.catalogue_card_order_keys(p_order_team, v_fams)
      ), gone as materialized (
        select 'f:' || x::text k from pg_catalog.unnest(v_fams) x
        union select 's:' || x::text from pg_catalog.unnest(v_fams) x
        union select 's:' || q.id::text from public.products q where q.id = any(v_fams) or q.family_id = any(v_fams)
      ), entries as (
        select u.k, u.n, u.i, u.on_, u.oi, false mine
        from rows from (pg_catalog.unnest(v_m.keys), pg_catalog.unnest(v_m.sk_name), pg_catalog.unnest(v_m.sk_id),
          pg_catalog.unnest(v_m.sk_own_name), pg_catalog.unnest(v_m.sk_own_id)) u(k, n, i, on_, oi)
        where not exists (select 1 from gone g where g.k = u.k)
        union all
        select f.gkey, f.sk_name, f.sk_id, f.sk_own_name, f.sk_own_id, true from fresh f
      )
      select coalesce(pg_catalog.array_agg(e.k order by e.n, e.i, e.on_, e.oi), '{}') into v_keys from entries e;
    end if;
  end if;
  if v_keys is null then
    perform pg_catalog.set_config('naturecare.catalogue_order_slot', 'on', true);
    select o.keys into v_keys from naturecare_private.catalogue_order_of(p_kind, p_team, p_aud, p_order_team) o;
    perform pg_catalog.set_config('naturecare.catalogue_order_slot', '', true);
    if v_keys is null then return null; end if;
  end if;
  with mine as materialized (
    select u.k, u.n from pg_catalog.unnest(v_keys) with ordinality u(k, n)
    where u.k in (select 'f:' || x::text from pg_catalog.unnest(p_fams) x union select 's:' || x::text from pg_catalog.unnest(p_fams) x
      union select 's:' || q.id::text from public.products q where q.id = any(p_fams) or q.family_id = any(p_fams))
  )
  select pg_catalog.jsonb_object_agg(m.k, (
      select pg_catalog.jsonb_agg(case when g.n > 0 then v_keys[g.n::integer] end order by g.n desc)
      from pg_catalog.generate_series(greatest(m.n - near, 0), m.n - 1) g(n)))
  into v_out from mine m;
  return v_out;
end $$;
revoke all on function naturecare_private.catalogue_wait_places("char", uuid, uuid, uuid, uuid[]) from public, anon, authenticated;

do $patch$
declare a record; src text;
begin
  for a in select * from (values
    -- What may have appeared or vanished: the logged families first, then those an offer's window or exhaustion covers.
    (1, 'naturecare_private.catalogue_changed("char", uuid, uuid, pg_snapshot, pg_snapshot, timestamptz, timestamptz)'::regprocedure,
      $old$    'ordf', pg_catalog.cardinality(v_ord) > 0, 'pos', pg_catalog.to_jsonb(v_pos),$old$,
      $new$    'ordf', pg_catalog.cardinality(v_ord) > 0, 'pos', pg_catalog.to_jsonb(v_pos), 'ord', pg_catalog.to_jsonb(v_ord),$new$),
    (2, 'naturecare_private.catalogue_sync_core_before_labels("char", text, text, uuid)'::regprocedure,
      $old$    -- The narrow families of the whole window (every page): when they outnumber the card memo's cap, the narrow part is$old$,
      $new$    -- A wait answer sends the whole card of a family a price, a margin or an offer may have hidden or shown: a phone
    -- without that card cannot use a patch, and nothing else would bring it before the event ends (20261222120000).
    if v_wait then
      v_both := array(select x.f from (
          select o.f::uuid f, pg_catalog.min(o.n) n from pg_catalog.jsonb_array_elements_text(v_w -> 'ord') with ordinality o(f, n) group by 1) x
        where x.f = any(v_patch) order by x.n
        limit coalesce(nullif(pg_catalog.current_setting('naturecare.catalogue_wait_cards_cap', true), '')::integer, 100));
      v_cards := v_cards || v_both;
      v_patch := array(select f from pg_catalog.unnest(v_patch) f where not f = any(v_both));
    end if;
    -- The narrow families of the whole window (every page): when they outnumber the card memo's cap, the narrow part is$new$),
    (3, 'naturecare_private.catalogue_sync_core_before_labels("char", text, text, uuid)'::regprocedure,
      $old$  if v_wait then
    perform pg_catalog.set_config('naturecare.catalogue_viewer', '', true);$old$,
      $new$  if v_wait then
    -- The place of its cards that may have appeared or moved (20261222120000): the phone may not hold them.
    if pg_catalog.jsonb_array_length(v_cardsj) > 0 then
      v_both := array(select f from pg_catalog.unnest(v_cards) f
        where f::text in (select pg_catalog.jsonb_array_elements_text(v_w -> 'ord') union all select pg_catalog.jsonb_array_elements_text(v_w -> 'pos')));
      if pg_catalog.cardinality(v_both) > 0 then
        v_x := naturecare_private.catalogue_wait_places(p_kind, v_team, v_aud, v_order_team, v_both);
        if v_x is not null then v_out := v_out || pg_catalog.jsonb_build_object('place', v_x); end if;
      end if;
    end if;
    perform pg_catalog.set_config('naturecare.catalogue_viewer', '', true);$new$)
  ) p(n, fn, marker, replacement) order by p.n loop
    src := pg_catalog.pg_get_functiondef(a.fn);
    if length(src) - length(replace(src, a.marker, '')) <> length(a.marker) then
      raise exception 'Unexpected catalogue definition % (%)', a.fn, a.n;
    end if;
    execute replace(src, a.marker, a.replacement);
  end loop;
end $patch$;
