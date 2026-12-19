-- Rollback of the team chat Realtime migrations (PR C1): 20261220100000_live_signal_core.sql and the C1 migrations
-- after it. Run only on the owner's decision, through the normal md5-guarded path; tested on PGlite by
-- tests/chat/team-chat-realtime-rollback.test.cjs. Sections run newest migration first; each later C1 migration adds its
-- section above the signal core's.
--
-- After it, apps find no live channel rule and fall back to their earlier polling; the captain's Realtime is exactly as
-- its own migration (20261219180000) left it: its two restrictive policies are put back with their original text.
-- Nothing in the supabase_realtime publication is touched (C1 added nothing to it).
begin;

-- 20261220100000_live_signal_core.sql
do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists nc_live_presence on realtime.messages';
    execute 'drop policy if exists nc_live_receive on realtime.messages';
    execute 'drop policy if exists live_receive_only_allowed on realtime.messages';
    execute 'drop policy if exists live_no_client_broadcast on realtime.messages';
    -- The captain's restrictive policies, as 20261219180000 created them, only while its receive policy is there.
    if exists (select 1 from pg_catalog.pg_policies where schemaname = 'realtime' and tablename = 'messages'
        and policyname = 'captain_live_receive') then
      execute 'drop policy if exists captain_live_receive_only_own on realtime.messages';
      execute $p$create policy captain_live_receive_only_own on realtime.messages as restrictive for select to anon, authenticated
    using ((select realtime.topic()) not like 'captain:%'
      or (select realtime.topic()) = 'captain:' || (select public.my_captain_id())::text)$p$;
      execute 'drop policy if exists captain_live_no_client_send on realtime.messages';
      execute $p$create policy captain_live_no_client_send on realtime.messages as restrictive for insert to anon, authenticated
    with check ((select realtime.topic()) not like 'captain:%')$p$;
    end if;
  end if;
end $$;

drop function if exists public.live_presence_allowed();
drop function if exists public.live_topic_allowed();
drop function if exists naturecare_private.team_room_allowed(text);
drop trigger if exists live_flush_commit on naturecare_private.live_flush;
drop function if exists naturecare_private.live_flush_commit();
drop function if exists naturecare_private.live_enqueue(text, text, uuid, bigint);
drop table if exists naturecare_private.live_flush;
drop function if exists naturecare_private.live_signals_off();

notify pgrst, 'reload schema';
commit;
