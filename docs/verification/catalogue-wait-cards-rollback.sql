-- Rollback of 20261222120000_catalogue_wait_cards.sql alone: the two functions it patched get their bodies of
-- 20261222103000 and 20261222103500 back, and its helper is dropped. The whole stage's rollback is
-- docs/verification/catalogue-delta-rollback.sql. Apps are unaffected: a wait answer has no `place` again, and a card the
-- phone lacks waits for the event to end. It stops when a body is not the one the migration left.
-- tests/catalogue-wait-cards.test.cjs runs it and checks both bodies and the migration applied again.
begin;
do $patch$
declare a record; src text;
begin
  for a in select * from (values
    (1, 'naturecare_private.catalogue_sync_core_before_labels("char", text, text, uuid)'::regprocedure,
      $from$    -- A wait answer sends the whole card of a family a price, $from$, $to$    -- The narrow families of the whole window (every page)$to$),
    (2, 'naturecare_private.catalogue_sync_core_before_labels("char", text, text, uuid)'::regprocedure,
      $from$    -- The place of its cards that may have appeared or moved (20261222120000)$from$, $to$    perform pg_catalog.set_config('naturecare.catalogue_viewer', '', true);$to$),
    (3, 'naturecare_private.catalogue_changed("char", uuid, uuid, pg_snapshot, pg_snapshot, timestamptz, timestamptz)'::regprocedure,
      $from$ 'ord', pg_catalog.to_jsonb(v_ord),$from$, $to$
$to$)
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
drop function naturecare_private.catalogue_wait_places("char", uuid, uuid, uuid, uuid[]);
commit;
