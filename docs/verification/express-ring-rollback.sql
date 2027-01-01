-- The way back from supabase/migrations/20261231113000_express_ring.sql: an offer of a fast order is one ordinary notice again.
-- What is lost: which phones said they can ring (the app says it again after the migration returns) and when each one rang.
-- send-push and native-device can stay as they are: without these functions the first sends the ordinary notice, and the second
-- tells a phone that its answer was not recorded. Accepting and declining inside the app are untouched. It can be run twice.

-- Taking the trigger off waits for whoever reads the contracts, and everybody waits behind it: better to give up and try again.
set local lock_timeout = '800ms';

drop trigger if exists nc_express_offer_ended on naturecare_private.express_contract;

do $migration$
declare src text := pg_get_functiondef('naturecare_private.express_offer(uuid,uuid[])'::regprocedure);
  new text := $q$perform public.notify('captain',candidate.cap_id,'new_order','info','⚡ Express$q$;
  old text := $q$perform naturecare_private.express_offer_notice(candidate.cap_id,'⚡ Express$q$;
begin
  if position(new in src) > 0 then return; end if;
  if length(src) - length(replace(src, old, '')) <> length(old) then raise exception 'unexpected definition of express_offer'; end if;
  execute replace(src, old, new);
end $migration$;

drop function if exists public.express_ring_answer(uuid, text, uuid, uuid, bigint, text);
drop function if exists public.express_ring_reach(uuid, uuid);
drop function if exists naturecare_private.express_offer_ended();
drop function if exists public.express_ring_devices(uuid, uuid);
drop function if exists public.captain_enable_ring(uuid, uuid);
drop function if exists naturecare_private.express_offer_state(uuid, bigint, uuid, uuid);
drop function if exists naturecare_private.express_offer_notice(uuid, text, text, uuid);
drop function if exists naturecare_private.queue_push(jsonb);
drop function if exists naturecare_private.ring_phones(uuid);
drop function if exists naturecare_private.ring_claims(uuid);
drop function if exists naturecare_private.epoch_ms(timestamptz);
drop table if exists naturecare_private.express_rings;
drop table if exists naturecare_private.ring_devices;

notify pgrst, 'reload schema';
