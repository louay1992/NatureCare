-- Rollback of 20261223230200_catalogue_label_requests.sql alone: catalogue_label_map and catalogue_label_advance
-- get their bodies of 20261222103500 back, and with them the gaps that migration closed (a label may stay stale until its
-- product changes again, or for one more sync). It changes no data and no answer. The whole stage's rollback is
-- docs/verification/catalogue-delta-rollback.sql. It stops when a body is not the one the migration left.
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
do $patch$
declare
  fn constant regprocedure := 'naturecare_private.catalogue_label_advance(integer)'::regprocedure;
  marker constant text := $new$    -- The limit counts products, and a product's requests go together, however many calls wrote one (20261223230200).
    with free as materialized (
      select q.ctid as at, q.product_id from naturecare_private.catalogue_label_requests q where q.product_id is not null
      limit v_max * 50 for update skip locked),
    chosen as materialized (select distinct f.product_id from free f limit v_max),
    taken as (
      delete from naturecare_private.catalogue_label_requests r where r.ctid = any(array(
        select f.at from free f join chosen h on h.product_id = f.product_id))
      returning r.product_id)
$new$;
  replacement constant text := $old$    with taken as (
      delete from naturecare_private.catalogue_label_requests r where r.ctid = any(array(
        select q.ctid from naturecare_private.catalogue_label_requests q where q.product_id is not null
        limit v_max for update skip locked))
      returning r.product_id)
$old$;
  src text := pg_catalog.pg_get_functiondef(fn);
begin
  if length(src) - length(replace(src, marker, '')) <> length(marker) then
    raise exception 'Unexpected catalogue definition %', fn;
  end if;
  execute replace(src, marker, replacement);
end $patch$;
commit;
