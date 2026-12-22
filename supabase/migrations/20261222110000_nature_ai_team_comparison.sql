-- Keep the existing function, grants, consent, team checks and small-team suppression.
-- The second window belongs to the same authorised team and request. Never return
-- historical names, item rows, or activity from an ended membership.
do $migration$
declare
  set_timeout boolean := current_setting('lock_timeout') = '0';
  target regprocedure := 'public.nature_ai_expand(text,jsonb,jsonb)'::regprocedure;
  definition text := pg_get_functiondef(target);
  marker text := $old$return jsonb_build_object('ok',true,'summary',report,'at',now(),'end',boundary);$old$;
  replacement text := $new$
   if not warda then return '{"ok":false,"code":"forbidden"}'; end if;
   -- Compare current approved members with those whose uninterrupted membership
   -- already covered the previous window's end. Keep the prior group private if small.
   with limits as (
     select (today-2*term)::timestamp at time zone 'Asia/Damascus' lo,
            (today-term)::timestamp at time zone 'Asia/Damascus' hi
   ), eligible as materialized (
     select m.id, v.started_at from public.marketer_memberships m
      join naturecare_private.membership_periods v on v.member_id=m.id and v.team_id=team
      cross join limits w
      where m.team_id=team and m.status='approved' and v.ended_at is null and v.started_at<w.hi
   ), size_check as (
     select count(*) members from eligible having count(*)>=5
   )
   select jsonb_build_object('start',w.lo,'end',w.hi,'members',g.members,
     'active',count(distinct o.membership_id),'orders',count(o.id))
   into dates from limits w cross join size_check g cross join eligible m
   left join public.orders o on o.membership_id=m.id and o.created_at>=greatest(m.started_at,w.lo)
     and o.created_at<w.hi and o.order_source is distinct from 'personal_wallet'
   group by w.lo,w.hi,g.members;
   return jsonb_build_object('ok',true,'summary',report,'at',now(),'end',boundary,
     'start',(today-term)::timestamp at time zone 'Asia/Damascus',
     'teamId',team,'period',term,'previous',dates);
  $new$;
begin
  if array_length(string_to_array(definition,marker),1) is distinct from 2 then
    raise exception 'unexpected team summary implementation in %',target;
  end if;
  -- Keep the caller's transaction and any existing deployment timeout intact.
  if set_timeout then perform set_config('lock_timeout','5s',true); end if;
  execute replace(definition,marker,replacement);
  if set_timeout then perform set_config('lock_timeout','0',true); end if;
end;
$migration$;
