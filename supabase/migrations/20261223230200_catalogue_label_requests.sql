-- A label left stale is always asked for (acceptance, 23 December 2026).
--
-- A sync that finds a stale label whose row another call holds asks for it by name (catalogue_label_requests), so that
-- the next writable sync computes it (20261222103500_catalogue_labels.sql). It did not ask when a request for the same
-- product stood already. But the holder may be the very call that took that request (catalogue_label_advance deletes it
-- and commits with the label): until it commits, the request still shows to everyone else. When the stock moved after
-- the holder computed, the holder kept the label of before the move, its commit removed the request, and nothing asked
-- for the label again: a device kept «available» for a product that had run out (or the other way round) until another
-- change touched the product.
--
-- Now a standing request counts only when no other call has taken it: it is read FOR KEY SHARE SKIP LOCKED, which skips
-- a row being deleted and one deleted since this statement's snapshot. The request is then written again, which costs
-- one row that a later sync deletes. Nothing waits, as before, and no answer changes otherwise.
--
-- Many syncs at once can each write a request for the same held product, and catalogue_label_advance took 200 requests
-- at a time, repeated ones included: past 200, a product's only request could wait for one more sync while the step went
-- to the repeated ones of a few others (it could before this migration too). It now takes up to 200 products, each with
-- its repeated requests (of the first 10,000 free ones). More than 200 different held products still need several syncs.
--
-- Both functions are patched in place, as 20261222100000 does: an unexpected body stops the migration. The last
-- statement asks for one lap over the kept labels, which the syncs run in small steps: it computes any label the gap
-- left stale before this migration, and each flip reaches the devices as usual.
-- Rollback: docs/verification/catalogue-label-requests-rollback.sql.
do $patch$
declare
  fn constant regprocedure := 'naturecare_private.catalogue_label_map(uuid[])'::regprocedure;
  marker constant text := $old$      and not exists (select 1 from naturecare_private.catalogue_label_requests r where r.product_id = x);$old$;
  replacement constant text := $new$      -- A request another call has taken goes with its commit, whatever changed since it computed (20261223230200).
      and not exists (select 1 from naturecare_private.catalogue_label_requests r where r.product_id = x
        for key share skip locked);$new$;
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
  marker constant text := $old$    with taken as (
      delete from naturecare_private.catalogue_label_requests r where r.ctid = any(array(
        select q.ctid from naturecare_private.catalogue_label_requests q where q.product_id is not null
        limit v_max for update skip locked))
      returning r.product_id)
$old$;
  replacement constant text := $new$    -- The limit counts products, and a product's requests go together, however many calls wrote one (20261223230200).
    with free as materialized (
      select q.ctid as at, q.product_id from naturecare_private.catalogue_label_requests q where q.product_id is not null
      limit v_max * 50 for update skip locked),
    chosen as materialized (select distinct f.product_id from free f limit v_max),
    taken as (
      delete from naturecare_private.catalogue_label_requests r where r.ctid = any(array(
        select f.at from free f join chosen h on h.product_id = f.product_id))
      returning r.product_id)
$new$;
  src text := pg_catalog.pg_get_functiondef(fn);
begin
  if length(src) - length(replace(src, marker, '')) <> length(marker) then
    raise exception 'Unexpected catalogue definition %', fn;
  end if;
  execute replace(src, marker, replacement);
end $patch$;

insert into naturecare_private.catalogue_label_requests default values;
