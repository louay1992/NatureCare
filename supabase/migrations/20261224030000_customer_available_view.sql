-- Phase 4.2b of the customer store: her order says whether she already told the captain she is available for the
-- current attempt. customer_order_view gains 'available': {requested_at, suits} while the order is at a missed attempt
-- (missed_call, phone_off, address_closed) and she asked for that very attempt (keyed on attempt_at), otherwise null.
-- The screen then shows «أبلغنا الكابتن» and the time that suits her instead of the button, after a reload too; a newer
-- attempt has a new attempt_at, so it asks again. Nothing else in the view changes, and nothing is written.
--
-- To undo: create public.customer_order_view(uuid) again as 20261223235000 leaves it (its body from 20261222195000 with
-- that migration's patches), then drop naturecare_private.customer_available_view(public.orders).
-- No begin/commit: the chain test (catalogue-sync-compat) runs every migration after 20261222100000 in one transaction,
-- and the apply wraps each in one.

create function naturecare_private.customer_available_view(o public.orders) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.customer_available_answer(f) - 'status'
    from naturecare_private.order_followups f
   where f.order_id = o.id and f.requested_by = 'customer' and f.attempt_key = o.attempt_at
     and naturecare_private.customer_order_stage(o) in ('missed_call', 'phone_off', 'address_closed')
   order by f.requested_at desc limit 1
$$;
revoke all on function naturecare_private.customer_available_view(public.orders) from public, anon, authenticated;

do $patch$
declare fn regprocedure := 'public.customer_order_view(uuid)'::regprocedure;
  src text := pg_get_functiondef('public.customer_order_view(uuid)'::regprocedure);
  needle text := $$'public_note', case when o.status not in ('delivered', 'cancelled', 'returned') then o.public_note end));$$;
begin
 if strpos(src, needle) = 0 then raise exception 'Missing available-view anchor %: %', fn, needle; end if;
 execute replace(src, needle,
   $$'public_note', case when o.status not in ('delivered', 'cancelled', 'returned') then o.public_note end,
      'available', naturecare_private.customer_available_view(o)));$$);
end $patch$;
