-- Records every catalogue answer the app asks for, on the disposable acceptance server only (catalogue-5200 parts of
-- .github/workflows/marketer-acceptance.yml). It never runs on a shared database: the workflow applies it to the server
-- it started on its own runner, after tests/acceptance/catalogue_5200_seed.sql.
--   psql "$DB_URL" -f tests/acceptance/catalogue_5200_probe.sql
-- The four catalogue RPCs keep their bodies and grants; each moves to naturecare_private under an «acceptance_…_inner»
-- name and a wrapper with the same signature, volatility and security takes its place:
-- - catalogue_sync / supervisor_catalogue_sync: one row per answer (whether the cursor was empty, the page asked,
--   whether the answer is a complete set, its cards, patch rows, removed ids and bytes, and how many catalogue
--   documents the server computed inside it: commerce_catalog() or supervisor_storefront_catalog() called by the sync,
--   each limited to the families of that page or delta (naturecare.catalogue_fams, catalogue_page), so full_docs counts
--   computations, not full catalogues);
-- - commerce_catalog / supervisor_storefront_catalog called by the app itself (the old full read, service.catalog): one
--   row each, marked complete. Called inside a sync they only count towards that sync's full_docs.
-- The checks read naturecare_private.acceptance_catalogue_calls (tests/acceptance/android_catalogue_5200.py,
-- tests/acceptance/web_catalogue_5200.mjs): a second open must show no complete answer and no old full read.
\set ON_ERROR_STOP on
begin;
create table naturecare_private.acceptance_catalogue_calls (
  id bigserial primary key,
  at timestamptz not null default pg_catalog.clock_timestamp(),
  rpc text not null,
  cursor_null boolean,
  page_kind text,
  page_ids integer,
  complete boolean not null default false,
  mode text,
  has_cursor boolean,
  next_page boolean,
  cards integer,
  patch_rows integer,
  removed integer,
  labels boolean,
  full_docs integer not null default 0,
  bytes integer,
  ms numeric
);
revoke all on naturecare_private.acceptance_catalogue_calls from public, anon, authenticated;
revoke all on sequence naturecare_private.acceptance_catalogue_calls_id_seq from public, anon, authenticated;

create function naturecare_private.acceptance_catalogue_record(p_rpc text, p_cursor text, p_page text, p_answer jsonb,
  p_started timestamptz, p_full_docs integer) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_ms numeric := extract(epoch from pg_catalog.clock_timestamp() - p_started) * 1000;
begin
  insert into naturecare_private.acceptance_catalogue_calls(rpc, cursor_null, page_kind, page_ids, complete, mode, has_cursor, next_page,
    cards, patch_rows, removed, labels, full_docs, bytes, ms)
  values (p_rpc, p_cursor is null,
    case when p_page is null then 'first' when p_page like 'cards:%' then 'cards' when p_page = 'order' then 'order' else 'page' end,
    case when p_page like 'cards:%' then pg_catalog.array_length(pg_catalog.string_to_array(pg_catalog.substr(p_page, 7), ','), 1) end,
    coalesce(p_answer -> 'complete' = 'true'::jsonb, false), p_answer ->> 'mode', p_answer ? 'cursor', p_answer ? 'page',
    case when pg_catalog.jsonb_typeof(p_answer -> 'cards') = 'array' then pg_catalog.jsonb_array_length(p_answer -> 'cards') end,
    (select coalesce(sum(case when pg_catalog.jsonb_typeof(b -> 'r') = 'array' then pg_catalog.jsonb_array_length(b -> 'r') else 0 end), 0)::integer
       from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(p_answer -> 'patches') = 'array' then p_answer -> 'patches' else '[]'::jsonb end) b),
    case when pg_catalog.jsonb_typeof(p_answer -> 'removed') = 'array' then pg_catalog.jsonb_array_length(p_answer -> 'removed') end,
    p_answer ? 'labels', coalesce(p_full_docs, 0), pg_catalog.octet_length(p_answer::text), v_ms);
exception when others then
  -- A shape this probe does not know is still one call: counted, never a failed request.
  insert into naturecare_private.acceptance_catalogue_calls(rpc, cursor_null, mode, full_docs, ms)
  values (p_rpc, p_cursor is null, 'probe:' || sqlstate, coalesce(p_full_docs, 0), v_ms);
end $$;

-- A catalogue document computed by the server: inside a sync (limited to that answer's families) it counts towards that
-- sync's row; called by the app (the old full read, the whole catalogue) it is a row of its own.
create function naturecare_private.acceptance_catalogue_full_doc(p_rpc text, p_answer jsonb, p_started timestamptz) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if pg_catalog.current_setting('naturecare.acceptance_in_sync', true) = 'on' then
    perform pg_catalog.set_config('naturecare.acceptance_full_docs',
      (coalesce(nullif(pg_catalog.current_setting('naturecare.acceptance_full_docs', true), ''), '0')::integer + 1)::text, true);
    return;
  end if;
  insert into naturecare_private.acceptance_catalogue_calls(rpc, cursor_null, page_kind, complete, mode, cards, full_docs, bytes, ms)
  values (p_rpc, true, 'legacy', true, 'legacy',
    case when pg_catalog.jsonb_typeof(p_answer -> 'products') = 'array' then pg_catalog.jsonb_array_length(p_answer -> 'products') end,
    1, pg_catalog.octet_length(p_answer::text), extract(epoch from pg_catalog.clock_timestamp() - p_started) * 1000);
end $$;
revoke all on function naturecare_private.acceptance_catalogue_record(text, text, text, jsonb, timestamptz, integer),
  naturecare_private.acceptance_catalogue_full_doc(text, jsonb, timestamptz) from public, anon, authenticated;

alter function public.catalogue_sync(text, text) rename to acceptance_catalogue_sync_inner;
alter function public.acceptance_catalogue_sync_inner(text, text) set schema naturecare_private;
alter function public.supervisor_catalogue_sync(text, text) rename to acceptance_supervisor_catalogue_sync_inner;
alter function public.acceptance_supervisor_catalogue_sync_inner(text, text) set schema naturecare_private;
alter function public.commerce_catalog() rename to acceptance_commerce_catalog_inner;
alter function public.acceptance_commerce_catalog_inner() set schema naturecare_private;
alter function public.supervisor_storefront_catalog() rename to acceptance_supervisor_storefront_catalog_inner;
alter function public.acceptance_supervisor_storefront_catalog_inner() set schema naturecare_private;

create function public.catalogue_sync(p_cursor text, p_page text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v jsonb; v_started timestamptz := pg_catalog.clock_timestamp(); v_docs integer;
begin
  perform pg_catalog.set_config('naturecare.acceptance_in_sync', 'on', true);
  perform pg_catalog.set_config('naturecare.acceptance_full_docs', '0', true);
  v := naturecare_private.acceptance_catalogue_sync_inner(p_cursor, p_page);
  v_docs := coalesce(nullif(pg_catalog.current_setting('naturecare.acceptance_full_docs', true), ''), '0')::integer;
  perform pg_catalog.set_config('naturecare.acceptance_in_sync', '', true);
  perform naturecare_private.acceptance_catalogue_record('catalogue_sync', p_cursor, p_page, v, v_started, v_docs);
  return v;
end $$;

create function public.supervisor_catalogue_sync(p_cursor text, p_page text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v jsonb; v_started timestamptz := pg_catalog.clock_timestamp(); v_docs integer;
begin
  perform pg_catalog.set_config('naturecare.acceptance_in_sync', 'on', true);
  perform pg_catalog.set_config('naturecare.acceptance_full_docs', '0', true);
  v := naturecare_private.acceptance_supervisor_catalogue_sync_inner(p_cursor, p_page);
  v_docs := coalesce(nullif(pg_catalog.current_setting('naturecare.acceptance_full_docs', true), ''), '0')::integer;
  perform pg_catalog.set_config('naturecare.acceptance_in_sync', '', true);
  perform naturecare_private.acceptance_catalogue_record('supervisor_catalogue_sync', p_cursor, p_page, v, v_started, v_docs);
  return v;
end $$;

-- Stable, as the originals: the sync takes a full document and its snapshot in one statement, and that stays as it was.
create function public.commerce_catalog() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb; v_started timestamptz := pg_catalog.clock_timestamp();
begin
  v := naturecare_private.acceptance_commerce_catalog_inner();
  perform naturecare_private.acceptance_catalogue_full_doc('commerce_catalog', v, v_started);
  return v;
end $$;

create function public.supervisor_storefront_catalog() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb; v_started timestamptz := pg_catalog.clock_timestamp();
begin
  v := naturecare_private.acceptance_supervisor_storefront_catalog_inner();
  perform naturecare_private.acceptance_catalogue_full_doc('supervisor_storefront_catalog', v, v_started);
  return v;
end $$;

revoke all on function public.catalogue_sync(text, text), public.supervisor_catalogue_sync(text, text),
  public.commerce_catalog(), public.supervisor_storefront_catalog() from public, anon;
grant execute on function public.catalogue_sync(text, text), public.supervisor_catalogue_sync(text, text),
  public.commerce_catalog(), public.supervisor_storefront_catalog() to authenticated;
commit;
notify pgrst, 'reload schema';
