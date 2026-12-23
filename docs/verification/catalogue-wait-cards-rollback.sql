-- Rollback of 20261223230000_catalogue_wait_cards.sql alone: the three functions it patched get their bodies of
-- 20261222103000 and 20261222103500 back, and its helper is dropped. The whole stage's rollback is
-- docs/verification/catalogue-delta-rollback.sql. Apps are unaffected: a wait answer has no `place` nor `since` again, a card
-- the phone lacks waits for the event to end, and an app that gives a `since` back is refused once (22023), then asks
-- as before. It stops when a body is not the one the migration left.
-- tests/catalogue-wait-cards.test.cjs runs it and checks both bodies and the migration applied again.
begin;
set local lock_timeout = '3s';
do $patch$
declare a record; src text;
begin
  for a in select * from (values
    (1, 'naturecare_private.catalogue_sync_core_before_labels("char", text, text, uuid)'::regprocedure,
      $from$    -- A wait goes on where the device's last one ended$from$, $to$    -- The narrow families of the whole window (every page)$to$),
    (2, 'naturecare_private.catalogue_sync_core_before_labels("char", text, text, uuid)'::regprocedure,
      $from$    -- Where its narrow part ends (20261223230000)$from$, $to$    perform pg_catalog.set_config('naturecare.catalogue_viewer', '', true);$to$),
    (3, 'naturecare_private.catalogue_changed("char", uuid, uuid, pg_snapshot, pg_snapshot, timestamptz, timestamptz)'::regprocedure,
      $from$ 'ord', pg_catalog.to_jsonb(v_ord),$from$, $to$
$to$),
    (4, 'naturecare_private.catalogue_sync_core_before_labels("char", text, text, uuid)'::regprocedure,
      $from$    if v_ssnap is not null then v_nall := v_nwin; end if;$from$, $to$    -- The narrow part of this page; a wait answer$to$),
    (5, 'naturecare_private.catalogue_sync_core_before_labels("char", text, text, uuid)'::regprocedure,
      $from$
  v_ssnap pg_snapshot;$from$, $to$
begin$to$),
    (6, 'naturecare_private.catalogue_sync_core("char", text, text, uuid)'::regprocedure,
      $from$  -- A wait that goes on: `<page token>|<since>`$from$, $to$  -- The lane's own marks ride$to$),
    (7, 'naturecare_private.catalogue_sync_core("char", text, text, uuid)'::regprocedure,
      $from$  if v_lane is not null and v_out ->> 'mode' = 'wait' and$from$,
      $to$  if v_lane is not null then v_out := v_out || pg_catalog.jsonb_build_object('labels', v_lane); end if;$to$)
  ) p(n, fn, start, stop) order by p.n loop
    src := pg_catalog.pg_get_functiondef(a.fn);
    if length(src) - length(replace(src, a.start, '')) <> length(a.start) then
      raise exception 'Unexpected catalogue definition % (%)', a.fn, a.n;
    end if;
    -- The added text runs from `start` to the first `stop` after it, which was there before and stays.
    execute pg_catalog.left(src, strpos(src, a.start) - 1)
      || pg_catalog.substr(src, strpos(src, a.start) + strpos(pg_catalog.substr(src, strpos(src, a.start)), a.stop) - 1);
  end loop;
end $patch$;
drop function naturecare_private.catalogue_wait_places("char", uuid, uuid, uuid, uuid[], integer);
commit;
