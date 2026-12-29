-- Accept a company prize without spending its voucher, charging points,
-- placing a delivery request or reserving additional stock / winner slots.
-- The old redemption and fulfilment RPCs remain authoritative for use.
begin;
set local lock_timeout = '5s';

-- goal_voucher_public already projects this row for either seller, without
-- private owner columns. NULL denotes an unopened voucher on a capable server.
alter table naturecare_private.marketer_goal_vouchers add column received_at timestamptz;

-- A store prize has no issued voucher row. Track acknowledgement separately
-- from the award (which only exists after a real fulfilment request). A new
-- reward attached to the same goal must not inherit the previous receipt.
create table naturecare_private.goal_prize_receipts (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.marketer_sales_goals(id) on delete cascade,
  reward_id uuid not null references public.marketer_rewards(id) on delete cascade,
  member_id uuid references public.marketer_memberships(id) on delete cascade,
  supervisor_auth_id uuid references auth.users(id) on delete cascade,
  received_at timestamptz not null default clock_timestamp(),
  check (num_nonnulls(member_id,supervisor_auth_id)=1),
  unique (goal_id,reward_id,member_id),
  unique (goal_id,reward_id,supervisor_auth_id)
);
alter table naturecare_private.goal_prize_receipts enable row level security;
revoke all on naturecare_private.goal_prize_receipts from public,anon,authenticated,service_role;

-- Club history survives a snapshot restore. A receipt must not point
-- at a membership that did not yet exist in the restored business data.
create or replace function naturecare_private.goal_voucher_restore_repair() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from naturecare_private.goal_prize_receipts a
    where (a.member_id is not null and not exists(select from public.marketer_memberships m where m.id=a.member_id))
       or (a.supervisor_auth_id is not null and not exists(select from auth.users u where u.id=a.supervisor_auth_id));
  delete from naturecare_private.marketer_goal_vouchers v
    where (v.member_id is not null and not exists(select from public.marketer_memberships m where m.id=v.member_id))
       or (v.supervisor_auth_id is not null and not exists(select from auth.users u where u.id=v.supervisor_auth_id));
  update naturecare_private.marketer_goal_vouchers v set order_id=null
    where order_id is not null and not exists(select from public.orders o where o.id=v.order_id);
end $$;

-- Preserve the existing owner-specific programme on every read and write.
-- Keep the 14-day claims window in data, even when active cards hide a goal.
create or replace function public.marketer_programme() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid:=naturecare_private.member_id(); me uuid; doc jsonb; goals jsonb; extra jsonb;
begin
  if member is null then
    me:=naturecare_private.supervisor_storefront_user();
    if me is null then raise exception 'يتطلب عضوية فعالة'; end if;
    doc:=naturecare_private.supervisor_programme(me,public.supervisor_points())
      || jsonb_build_object('goals',naturecare_private.supervisor_company_goals(me))
      || naturecare_private.supervisor_goal_vouchers(me);
  else
    doc:=public.marketer_programme_before_tier_push()
      || jsonb_build_object('tier_up',(select jsonb_build_object('id',u.id,'tier_id',u.tier_id,'at',u.created_at)
        from naturecare_private.marketer_club_tier_ups u where u.member_id=member order by u.id desc limit 1));
  end if;
  select jsonb_agg(item || jsonb_build_object('prize_received_at',a.received_at)
    || case when member is not null and item->>'max_winners' is not null then
        jsonb_build_object('winner_available',naturecare_private.goal_winner_available((item->>'id')::uuid,member,null))
       else '{}'::jsonb end
    || case when r.id is not null then
        jsonb_build_object('prize',(item->'prize') || jsonb_build_object(
          'revision',naturecare_private.club_reward_revision(r),
          'available_now',r.kind<>'cash' and r.active and r.archived_at is null and r.quantity>0
            and (r.starts_at is null or r.starts_at<=now()) and (r.ends_at is null or r.ends_at>now())))
       else '{}'::jsonb end
    order by n) into goals
  from jsonb_array_elements(doc->'goals') with ordinality as x(item,n)
  left join public.marketer_rewards r on r.id=(item#>>'{prize,id}')::uuid
  left join naturecare_private.goal_prize_receipts a on a.goal_id=(item->>'id')::uuid
    and a.reward_id=r.id and (a.member_id=member or a.supervisor_auth_id=me);
  -- Both legacy projections return the latest 100 vouchers. Never let a
  -- batch of newer offers hide a still-valid goal voucher or the receipt of
  -- an active goal. Keep recent redemption replies visible on a lost response.
  if jsonb_array_length(doc->'vouchers')>=100 then
    select jsonb_agg(naturecare_private.goal_voucher_public(v) order by v.issued_at desc,v.id)
      into extra
      from naturecare_private.marketer_goal_vouchers v
      where (v.member_id=member or v.supervisor_auth_id=me) and v.source='goal'
        and v.id not in (select (x->>'id')::uuid from jsonb_array_elements(doc->'vouchers') x)
        and ((v.state='active' and v.expires_at>now()) or v.used_at>=now()-interval '1 day'
          or v.goal_id in (select (x->>'id')::uuid from jsonb_array_elements(goals) x));
    if extra is not null then doc:=jsonb_set(doc,'{vouchers}',(doc->'vouchers') || extra); end if;
  end if;
  return doc || jsonb_build_object('goals',coalesce(goals,'[]'::jsonb));
end $$;

create function public.marketer_receive_goal_prize(p_goal uuid,p_voucher uuid,p_reward uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  member uuid:=naturecare_private.member_id(); me uuid; actor uuid:=public.current_business_auth_id();
  g public.marketer_sales_goals; v naturecare_private.marketer_goal_vouchers; r public.marketer_rewards;
begin
  if member is null then me:=naturecare_private.supervisor_storefront_user(); end if;
  -- A team/store read projection cannot acknowledge another seller's prize.
  if actor is null or (member is null and me is distinct from actor)
    or (member is not null and not exists(select from public.marketer_memberships m
      where m.id=member and m.auth_user_id=actor and m.status='approved')) then
    raise exception 'يتطلب عضوية فعالة';
  end if;
  if p_goal is null or num_nonnulls(p_voucher,p_reward)<>1 then raise exception 'اختاري جائزة واحدة'; end if;

  if p_voucher is not null then
    -- Reject manual, unrelated and foreign vouchers before looking up a goal.
    select * into v from naturecare_private.marketer_goal_vouchers
      where id=p_voucher and goal_id=p_goal and source='goal' and (member_id=member or supervisor_auth_id=me);
    if not found then raise exception 'القسيمة غير موجودة'; end if;
    if v.received_at is not null or v.state='used' then return public.marketer_programme(); end if;
  end if;

  select * into g from public.marketer_sales_goals where id=p_goal for share;
  if not found or (p_reward is not null and g.reward_id is distinct from p_reward) then
    raise exception 'الجائزة غير متاحة';
  end if;
  if p_reward is not null and exists(select from naturecare_private.goal_prize_receipts
    where goal_id=p_goal and reward_id=p_reward and (member_id=member or supervisor_auth_id=me)) then
    return public.marketer_programme();
  end if;
  -- Same ordering as the existing redemption and claim paths. Returns and
  -- exchanges must finish before the qualification evidence is read.
  if naturecare_private.goal_prize_qualified(g,member,me) is not true then
    raise exception 'لم تكتمل شروط استحقاق الجائزة';
  end if;
  if p_voucher is not null then
    -- An issued voucher has its own expiry, independent of the goal's end.
    perform pg_advisory_xact_lock(61374,hashtext(coalesce(member,me)::text));
    select * into v from naturecare_private.marketer_goal_vouchers
      where id=p_voucher and goal_id=p_goal and source='goal' and (member_id=member or supervisor_auth_id=me) for update;
    if not found then raise exception 'القسيمة غير موجودة'; end if;
    if v.received_at is not null or v.state='used' then return public.marketer_programme(); end if;
    if v.state<>'active' then raise exception 'أُلغيت هذه القسيمة'; end if;
    if v.expires_at<=clock_timestamp() then raise exception 'انتهت صلاحية القسيمة'; end if;
    update naturecare_private.marketer_goal_vouchers set received_at=clock_timestamp() where id=v.id;
  else
    perform pg_advisory_xact_lock(61375,hashtext(p_goal::text));
    if exists(select from naturecare_private.marketer_club_goal_awards
      where goal_id=p_goal and (member_id=member or supervisor_auth_id=me)) then
      return public.marketer_programme();
    end if;
    if naturecare_private.goal_winner_available(p_goal,member,me) is not true then
      raise exception 'اكتمل عدد الفائزات في هذا الهدف';
    end if;
    select * into r from public.marketer_rewards where id=p_reward for share;
    if not g.active or g.starts_at>clock_timestamp() or g.ends_at+interval '14 days'<=clock_timestamp()
      or r.id is null or r.kind='cash' or not r.active or r.archived_at is not null or r.quantity<=0
      or r.starts_at>clock_timestamp() or r.ends_at<=clock_timestamp() then
      raise exception 'الجائزة غير متاحة حالياً';
    end if;
    insert into naturecare_private.goal_prize_receipts(goal_id,reward_id,member_id,supervisor_auth_id)
      values(p_goal,p_reward,member,me) on conflict do nothing;
  end if;
  return public.marketer_programme();
end $$;
revoke all on function public.marketer_receive_goal_prize(uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.marketer_receive_goal_prize(uuid,uuid,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
