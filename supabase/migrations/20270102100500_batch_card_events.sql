-- Replay only the phone's bounded backlog, without one call per event. As in
-- marketer_card_event, an invisible card or a replay is a successful no-op.
begin;
create function public.marketer_card_events_batch(p_events jsonb, p_owner uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare member uuid; me uuid; processed integer;
begin
  if jsonb_typeof(p_events) is distinct from 'array' or jsonb_array_length(p_events) > 100 then
    raise sqlstate 'PT400' using message = 'تتسع الدفعة لمئة حدث';
  end if;
  -- A stale session must not clear a different account's local queue.
  if p_owner is null or p_owner is distinct from public.current_business_auth_id() then return 0; end if;
  member := naturecare_private.member_id();
  if member is null then
    me := naturecare_private.supervisor_storefront_user();
  end if;
  -- Like the original sequential uploader, acknowledge only the valid prefix.
  -- Never drop the first malformed UUID or the entries that followed it.
  select coalesce(min(ord) - 1, jsonb_array_length(p_events))::int into processed
    from jsonb_array_elements(p_events) with ordinality as event(e, ord)
    where jsonb_typeof(e) <> 'object' or not (e ?& array['id','card','kind'])
      or not pg_input_is_valid(coalesce(e->>'id', ''), 'uuid')
      or not pg_input_is_valid(coalesce(e->>'card', ''), 'uuid');
  -- For the correct account, the old single endpoint acknowledged an inactive
  -- sales role as a successful no-op. Never acknowledge a different account.
  if processed = 0 or (member is null and me is null) then return processed; end if;

  with accepted as materialized (
    select e, ord from jsonb_array_elements(p_events) with ordinality as event(e, ord)
    where ord <= processed and e->>'kind' in ('open', 'click')
  ), cards as materialized (
    select id from naturecare_private.marketer_live_cards()
  )
  insert into naturecare_private.marketer_card_events(id, member_id, supervisor_auth_id, card_id, kind)
    select (x.e->>'id')::uuid, member, me, c.id, x.e->>'kind'
    from accepted x join cards c on c.id = (x.e->>'card')::uuid
    order by x.ord
    on conflict(id) do nothing;
  return processed;
end $$;
revoke all on function public.marketer_card_events_batch(jsonb,uuid) from public, anon, authenticated;
grant execute on function public.marketer_card_events_batch(jsonb,uuid) to authenticated;
commit;
