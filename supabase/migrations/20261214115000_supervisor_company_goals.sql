-- The shared Plus screen reads the same programme after refresh, a claim, a
-- redemption or a preference change. Keep member payloads and private team
-- challenges unchanged. Only the supervisor projection carries the seller role.
begin;
set local lock_timeout = '5s';

create function naturecare_private.supervisor_company_goals(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare team uuid;
begin
  if not naturecare_private.supervisor_storefront_enabled(p_user) then raise exception 'غير مسموح'; end if;
  team:=(naturecare_private.my_primary_team(p_user)).id;
  return coalesce((select jsonb_agg(
    to_jsonb(g) || naturecare_private.supervisor_goal_metric_progress(g,p_user)
    || jsonb_build_object(
      'seller_role','supervisor',
      'prize',(select (to_jsonb(r)-'company_cost') || jsonb_build_object('revision',naturecare_private.club_reward_revision(r))
        from public.marketer_rewards r where r.id=g.reward_id),
      'claim_id',(select a.claim_id from naturecare_private.marketer_club_goal_awards a
        where a.supervisor_auth_id=p_user and a.goal_id=g.id))
    -- Minimum contribution and the number of funded places are separate
    -- conditions. A past winner keeps access to her existing claim or voucher.
    || case when g.max_winners is not null then
        jsonb_build_object('winner_available',naturecare_private.goal_winner_available(g.id,null,p_user))
       else '{}'::jsonb end
    order by g.ends_at,g.id)
    from public.marketer_sales_goals g
    where g.active and g.target is not null and g.starts_at<=now() and g.ends_at>now()-interval '14 days'
      and g.ends_at>(select activated_at from naturecare_private.supervisor_goal_rollout)
      and (g.team_id is null or g.team_id=team)),'[]'::jsonb);
end $$;
revoke all on function naturecare_private.supervisor_company_goals(uuid)
  from public, anon, authenticated, service_role;

create or replace function public.marketer_programme() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid:=naturecare_private.member_id(); me uuid; doc jsonb;
begin
  if member is null then
    me:=naturecare_private.supervisor_storefront_user();
    if me is null then raise exception 'يتطلب عضوية فعالة'; end if;
    return naturecare_private.supervisor_programme(me,public.supervisor_points())
      || jsonb_build_object('goals',naturecare_private.supervisor_company_goals(me))
      || naturecare_private.supervisor_goal_vouchers(me);
  end if;
  doc:=public.marketer_programme_before_tier_push();
  return doc || jsonb_build_object('tier_up',(select jsonb_build_object('id',u.id,'tier_id',u.tier_id,'at',u.created_at)
    from naturecare_private.marketer_club_tier_ups u where u.member_id=member order by u.id desc limit 1));
end $$;

create or replace function public.marketer_club_refresh() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare member uuid:=naturecare_private.member_id(); me uuid; days integer; n bigint; deadline timestamptz;
begin
  if member is not null then
    perform naturecare_private.club_expiry_notice(member);
    perform naturecare_private.goal_voucher_sweep(member);
  else
    me:=naturecare_private.supervisor_storefront_user();
    if me is null then raise exception 'يتطلب عضوية فعالة'; end if;
    -- A goal can be published after the qualifying sales. Opening Plus checks
    -- the same awards as delivery, without issuing anything on the read RPC.
    perform naturecare_private.supervisor_goal_voucher_sweep(me);
    select case when p.expiry_reminders then p.remind_days else 0 end into days
      from naturecare_private.supervisor_club_preferences p where p.user_id=me;
    if coalesce(days,7)>0 then
      select sum(points-used),min(expires_at) into n,deadline from naturecare_private.supervisor_point_credits(me)
      where state in ('active','partly_returned') and points>used and expires_at<=now()+make_interval(days=>coalesce(days,7));
      if n>0 then
        perform naturecare_private.leader_notify(me,'club_expiry','استفيدي من نقاطك',
          n||' نقطة قريبة الانتهاء، أقرب موعد '||to_char(deadline at time zone 'Asia/Damascus','DD/MM/YYYY'),
          null,null,null,'supervisor-club-expiry:'||me||':'||(now() at time zone 'Asia/Damascus')::date);
      end if;
    end if;
  end if;
  return public.marketer_programme();
end $$;

commit;
