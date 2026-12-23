-- Rollback of 20261223230200_catalogue_label_requests.sql alone: catalogue_label_map gets its body of 20261222103500
-- back, and with it the gap that migration closed (a label may stay stale until its product changes again). It changes
-- no data and no answer. The whole stage's rollback is docs/verification/catalogue-delta-rollback.sql. It stops when the
-- body is not the one the migration left.
begin;
set local lock_timeout = '3s';
do $patch$
declare
  fn constant regprocedure := 'naturecare_private.catalogue_label_map(uuid[])'::regprocedure;
  marker constant text := $new$      -- A request another call has taken goes with its commit, whatever changed since it computed (20261223230200).
      and not exists (select 1 from naturecare_private.catalogue_label_requests r where r.product_id = x
        for key share skip locked);$new$;
  replacement constant text := $old$      and not exists (select 1 from naturecare_private.catalogue_label_requests r where r.product_id = x);$old$;
  src text := pg_catalog.pg_get_functiondef(fn);
begin
  if length(src) - length(replace(src, marker, '')) <> length(marker) then
    raise exception 'Unexpected catalogue definition %', fn;
  end if;
  execute replace(src, marker, replacement);
end $patch$;
commit;
