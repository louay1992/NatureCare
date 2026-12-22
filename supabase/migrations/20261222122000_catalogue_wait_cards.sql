-- A product shown again during a store-wide event comes back at once (acceptance, 22 December 2026).
--
-- While a store-wide event's pages are being computed, the sync answers `mode: 'wait'` with the narrow part of every
-- page (20261222103000_catalogue_sync.sql). It carried no place for its cards, because the whole order is computed under
-- a wide slot by the pages themselves: a card the phone did not hold (a product hidden and shown again, shown for the
-- first time, or moved to another family) had nowhere to go and stayed missing until the event ended. And a product a
-- price, a margin or an offer had hidden came back as a field patch, which a phone without the card cannot use. Each
-- retry also sent the whole window again, from the cursor, to every viewer.
--
-- A wait answer now also carries:
-- - `place: {<group key>: [<the nearest group keys before it>, …]}` for its cards whose family may have appeared,
--   vanished or moved: up to five keys, the nearest first, then null when the list reaches the start. The app puts the
--   card after the first of them it holds (some may be waiting for the event themselves);
-- - `since: 'w1.<time in µs>.<snapshot>'`: its narrow part is complete up to there (absent when it is not).
-- The app gives `since` back after the page of its next ask, with the ids of the cards it lacks (1,000 at most):
-- `p_page: '<page token or nothing>|<since>[.<id>,<id>,…]'`. A wait answer to it carries only what changed after `since`,
-- and the first 100 of those cards whole, in the catalogue's order, with their places: each finds the ones before it on
-- the screen already. So all of them come before the event ends, a hundred an answer, and none is sent on every retry; nor
-- are the availability labels when none may have moved after `since`.
-- An answer that is not a wait does not look at it.
--
-- Exact: the app's screen has every narrow change up to `since` (it gives it back only then), a family changed after it
-- is sent again with the values of now, and a card asked by name is sent only when its family changed since her cursor.
-- A `since` that is not between her cursor and this answer, or that cannot be read, is ignored: everything is sent.
--
-- The place is read from the audience's order memo (catalogue_order_memo: the order with each entry's sort key), with the
-- entries of the families changed since then read again: no whole order is computed and no wide slot is taken. Without
-- a usable memo the order is asked for as a wide page asks for it (one call of the audience, under a slot), and an
-- answer that gets neither carries no `place`: the card then waits, as before, for the next retry.
--
-- An app of an earlier version ignores both and never gives `since` back: its answers are what they were. No answer but
-- a wait changes, and no old RPC. The three functions below are patched in place, as 20261222100000 does: an
-- unexpected body stops the migration. Rollback: docs/verification/catalogue-wait-cards-rollback.sql.

-- The place of some cards in a viewer's order: {group key: [the nearest keys before it, …, null at the start]}.
-- p_kind, p_team, p_aud and p_order_team as in catalogue_order_of. With p_first, instead: the first so many of the families,
-- in that order. Null when no order can be read now.
create function naturecare_private.catalogue_wait_places(p_kind "char", p_team uuid, p_aud uuid, p_order_team uuid, p_fams uuid[], p_first integer)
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
  if p_first is not null then
    select coalesce(pg_catalog.jsonb_agg(z.fam order by z.n), '[]') into v_out from (
      select x.fam, min(u.n) n from pg_catalog.unnest(v_keys) with ordinality u(k, n)
        join (select 'f:' || f::text k, f fam from pg_catalog.unnest(p_fams) f union select 's:' || f::text, f from pg_catalog.unnest(p_fams) f
          union select 's:' || q.id::text, q.family_id from public.products q where q.family_id = any(p_fams)) x on x.k = u.k
      group by x.fam order by min(u.n) limit p_first) z;
    return v_out;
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
revoke all on function naturecare_private.catalogue_wait_places("char", uuid, uuid, uuid, uuid[], integer) from public, anon, authenticated;

do $patch$
declare a record; src text;
begin
  for a in select * from (values
    -- What may have appeared or vanished: the logged families first, then those an offer's window or exhaustion covers.
    (1, 'naturecare_private.catalogue_changed("char", uuid, uuid, pg_snapshot, pg_snapshot, timestamptz, timestamptz)'::regprocedure,
      $old$    'ordf', pg_catalog.cardinality(v_ord) > 0, 'pos', pg_catalog.to_jsonb(v_pos),$old$,
      $new$    'ordf', pg_catalog.cardinality(v_ord) > 0, 'pos', pg_catalog.to_jsonb(v_pos), 'ord', pg_catalog.to_jsonb(v_ord),$new$),
    -- The variables first: each body is checked as it is created.
    (2, 'naturecare_private.catalogue_sync_core_before_labels("char", text, text, uuid)'::regprocedure,
      $old$  v_ordered boolean := false; v_wwait boolean := false;$old$,
      $new$  v_ordered boolean := false; v_wwait boolean := false;
  v_ssnap pg_snapshot; v_sat timestamptz; v_asked uuid[] := '{}'; v_nwin integer; -- a wait that goes on (20261222122000)$new$),
    (3, 'naturecare_private.catalogue_sync_core_before_labels("char", text, text, uuid)'::regprocedure,
      $old$    -- The narrow families of the whole window (every page): when they outnumber the card memo's cap, the narrow part is$old$,
      $new$    -- A wait goes on where the device's last one ended, with the cards it lacks by name (20261222122000).
    if v_wait and pg_catalog.current_setting('naturecare.catalogue_since', true) <> '' then
      begin
        v_parts := pg_catalog.string_to_array(pg_catalog.current_setting('naturecare.catalogue_since', true), '.');
        v_sat := 'epoch'::timestamptz + (v_parts[2]::bigint / 1000000) * interval '1 second' + (v_parts[2]::bigint % 1000000) * us;
        v_ssnap := v_parts[3]::pg_snapshot;
        v_ids := (pg_catalog.string_to_array(v_parts[4], ','))[1:1000]::uuid[];
        if v_parts[1] <> 'w1' or v_sat < v_t_old or v_sat > v_t_first or not naturecare_private.catalogue_snap_within(v_old, v_ssnap)
          or not naturecare_private.catalogue_snap_within(v_ssnap, v_first) then v_ssnap := null; end if;
      exception when others then v_ssnap := null;
      end;
      if v_ssnap is not null then
        v_x := naturecare_private.catalogue_changed(p_kind, v_team, v_aud, v_ssnap, v_first, v_sat, v_t_first);
        if (v_x ->> 'wide')::boolean or (v_x ->> 'complete')::boolean then
          -- The event was edited or ended after it, or another began: what was sent under the earlier one may be wrong
          -- now, and the log names the event, not the cards. All of them once more.
          v_fams := v_cards || v_patch;
        else
          perform pg_catalog.set_config('naturecare.catalogue_since_snap', v_ssnap::text, true);
          v_fams := array(select pg_catalog.jsonb_array_elements_text(v_x -> 'cards')::uuid
            union select pg_catalog.jsonb_array_elements_text(v_x -> 'patches')::uuid);
          -- The top-level keys and the lanes too, only when they may have changed after it.
          v_w := v_w || pg_catalog.jsonb_build_object('top', v_x -> 'top', 'u', v_x -> 'u', 'r', v_x -> 'r', 'a', v_x -> 'a');
        end if;
        -- A large window's cards stay in the audience's window memo (doc §27), whatever part of it this answer takes.
        v_nwin := pg_catalog.cardinality(v_cards) + pg_catalog.cardinality(v_patch);
        -- By name: only what changed since her cursor, and past a hundred the first of them in the catalogue's order.
        v_asked := array(select f from pg_catalog.unnest(v_cards || v_patch) f where f = any(v_ids)
          or f in (select q.family_id from public.products q where q.id = any(v_ids) and q.family_id is not null));
        if pg_catalog.cardinality(v_asked) > 100 then
          v_asked := array(select x::uuid from pg_catalog.jsonb_array_elements_text(coalesce(
            naturecare_private.catalogue_wait_places(p_kind, v_team, v_aud, v_order_team, v_asked, 100), '[]')) x);
        end if;
        v_patch := array(select f from pg_catalog.unnest(v_patch) f where f = any(v_fams) and not f = any(v_asked));
        v_cards := array(select f from pg_catalog.unnest(v_cards) f where f = any(v_fams) and not f = any(v_asked)) || v_asked;
      end if;
    end if;
    -- The narrow families of the whole window (every page): when they outnumber the card memo's cap, the narrow part is$new$),
    (4, 'naturecare_private.catalogue_sync_core_before_labels("char", text, text, uuid)'::regprocedure,
      $old$  if v_wait then
    perform pg_catalog.set_config('naturecare.catalogue_viewer', '', true);$old$,
      $new$  if v_wait then
    -- Where its narrow part ends (20261222122000): not when it holds one page's families only, or when the window memo
    -- was busy and some are left out.
    if not v_wwait and (not v_win or not exists (select 1 from pg_catalog.unnest(v_cards || v_patch) f where not v_whit ? f::text)) then
      v_out := v_out || pg_catalog.jsonb_build_object('since', 'w1.' || (extract(epoch from v_t_first) * 1000000)::bigint || '.' || v_first::text);
    end if;
    -- The place of its cards that may have appeared or moved: the phone may not hold them.
    if pg_catalog.jsonb_array_length(v_cardsj) > 0 then
      v_both := array(select f from pg_catalog.unnest(v_cards) f where f = any(v_asked)
        or f::text in (select pg_catalog.jsonb_array_elements_text(v_w -> 'ord') union all select pg_catalog.jsonb_array_elements_text(v_w -> 'pos')));
      if pg_catalog.cardinality(v_both) > 0 then
        v_x := naturecare_private.catalogue_wait_places(p_kind, v_team, v_aud, v_order_team, v_both, null);
        if v_x is not null then
          v_out := v_out || pg_catalog.jsonb_build_object('place', v_x);
        elsif pg_catalog.cardinality(v_asked) > 0 then
          -- No order can be read now: the cards asked by name could not be placed, and are asked again.
          v_cardsj := coalesce((select pg_catalog.jsonb_agg(c.card order by c.gkey)
            from naturecare_private.catalogue_card_fams(pg_catalog.jsonb_build_object('products', v_cardsj)) c where not c.fam = any(v_asked)), '[]');
          v_out := (v_out - 'cards') || case when v_cardsj = '[]'::jsonb then '{}'::jsonb else pg_catalog.jsonb_build_object('cards', v_cardsj) end;
        end if;
      end if;
    end if;
    perform pg_catalog.set_config('naturecare.catalogue_viewer', '', true);$new$),
    (5, 'naturecare_private.catalogue_sync_core_before_labels("char", text, text, uuid)'::regprocedure,
      $old$    v_nall := pg_catalog.cardinality(v_cards) + pg_catalog.cardinality(v_patch);
    -- The narrow part of this page; a wait answer$old$,
      $new$    v_nall := pg_catalog.cardinality(v_cards) + pg_catalog.cardinality(v_patch);
    if v_ssnap is not null then v_nall := v_nwin; end if;
    -- The narrow part of this page; a wait answer$new$),
    -- What follows the page token, for the core: kept in a setting of this transaction, empty for every other call.
    (6, 'naturecare_private.catalogue_sync_core("char", text, text, uuid)'::regprocedure,
      $old$  -- The lane's own marks ride after the top-level hash$old$,
      $new$  -- A wait that goes on: `<page token>|<since>` (20261222122000).
  perform pg_catalog.set_config('naturecare.catalogue_since', coalesce(pg_catalog.split_part(p_page, '|', 2), ''), true);
  perform pg_catalog.set_config('naturecare.catalogue_since_snap', '', true);
  if pg_catalog.strpos(p_page, '|') > 0 then p_page := nullif(pg_catalog.split_part(p_page, '|', 1), ''); end if;
  -- The lane's own marks ride after the top-level hash$new$),
    -- The labels of a wait that goes on: the device has them all when nothing that moves one was logged after its
    -- `since`, and none was computed or left to compute by this very call.
    (7, 'naturecare_private.catalogue_sync_core("char", text, text, uuid)'::regprocedure,
      $old$  if v_lane is not null then v_out := v_out || pg_catalog.jsonb_build_object('labels', v_lane); end if;$old$,
      $new$  if v_lane is not null and v_out ->> 'mode' = 'wait' and pg_catalog.current_setting('naturecare.catalogue_since_snap', true) <> ''
    and pg_catalog.cardinality(v_lap) = 0 and pg_catalog.current_setting('naturecare.catalogue_label_unkept', true) is distinct from 'on'
    and not exists (select 1 from naturecare_private.catalogue_changes c
      where c.xid >= pg_catalog.pg_snapshot_xmin(nullif(pg_catalog.current_setting('naturecare.catalogue_since_snap', true), '')::pg_snapshot)
        and not pg_catalog.pg_visible_in_snapshot(c.xid, nullif(pg_catalog.current_setting('naturecare.catalogue_since_snap', true), '')::pg_snapshot)
        and (c.kind in ('a', 'A', 'L') or (c.kind = 'p' and not c.patch)))
    and not exists (select 1 from naturecare_private.catalogue_compact k
      where pg_catalog.pg_snapshot_xmin(nullif(pg_catalog.current_setting('naturecare.catalogue_since_snap', true), '')::pg_snapshot)
          < (select s.pruned_through from naturecare_private.catalogue_log_state s)
        and k.max_xid >= pg_catalog.pg_snapshot_xmin(nullif(pg_catalog.current_setting('naturecare.catalogue_since_snap', true), '')::pg_snapshot)
        and (k.kind in ('a', 'A', 'L') or (k.kind = 'p' and not k.patch))) then
    v_lane := null;
  end if;
  if v_lane is not null then v_out := v_out || pg_catalog.jsonb_build_object('labels', v_lane); end if;$new$)
  ) p(n, fn, marker, replacement) order by p.n loop
    src := pg_catalog.pg_get_functiondef(a.fn);
    if length(src) - length(replace(src, a.marker, '')) <> length(a.marker) then
      raise exception 'Unexpected catalogue definition % (%)', a.fn, a.n;
    end if;
    execute replace(src, a.marker, a.replacement);
  end loop;
end $patch$;
