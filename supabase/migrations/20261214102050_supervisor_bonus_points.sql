-- A personal prize is not a sale. Keep a separate source, but one redemption
-- ledger and one expiry/debt rule for sales, the wheel and monthly activity.
create table naturecare_private.supervisor_bonus_lots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  kind text not null check (kind in ('wheel','monthly')),
  ref_id text not null check (length(btrim(ref_id)) between 1 and 200),
  points bigint not null check (points>0),
  earned_at timestamptz not null default now(),
  expires_at timestamptz check (expires_at>earned_at),
  unique (kind,ref_id)
);
create index supervisor_bonus_owner on naturecare_private.supervisor_bonus_lots(user_id,earned_at desc);
alter table naturecare_private.supervisor_bonus_lots enable row level security;
revoke all on naturecare_private.supervisor_bonus_lots from public, anon, authenticated;

alter table naturecare_private.supervisor_point_uses
  drop constraint supervisor_point_uses_pkey, alter column order_id drop not null,
  add column bonus_id uuid references naturecare_private.supervisor_bonus_lots(id),
  add constraint supervisor_point_source check (num_nonnulls(order_id,bonus_id)=1),
  add unique (claim_id,order_id), add unique (claim_id,bonus_id);
create index supervisor_point_uses_bonus on naturecare_private.supervisor_point_uses(bonus_id)
  where bonus_id is not null and released_at is null;

create function naturecare_private.supervisor_point_credits(p_user uuid)
returns table(order_id uuid,bonus_id uuid,points bigint,used bigint,earned_at timestamptz,expires_at timestamptz,state text)
language sql stable security definer set search_path = '' as $$
  select r.order_id,null::uuid,r.points,r.used,r.earned_at,r.expires_at,r.state
  from naturecare_private.supervisor_point_rows(p_user) r
  union all
  select null::uuid,b.id,b.points,(select coalesce(sum(u.points),0)::bigint
    from naturecare_private.supervisor_point_uses u where u.bonus_id=b.id and u.released_at is null),
    b.earned_at,b.expires_at,case when b.expires_at<=now() then 'expired' else 'active' end
  from naturecare_private.supervisor_bonus_lots b where b.user_id=p_user
$$;

create or replace function naturecare_private.supervisor_point_balance(p_user uuid)
returns table(available bigint, used bigint, debt bigint, expiring bigint, next_expiry timestamptz)
language sql stable security definer set search_path = '' as $$
  select greatest(0,coalesce(sum(free),0)-coalesce(sum(owed),0))::bigint,
    coalesce(sum(used),0)::bigint,coalesce(sum(owed),0)::bigint,
    coalesce(sum(free) filter(where expires_at<=now()+interval '30 days'),0)::bigint,
    min(expires_at) filter(where free>0)
  from (select r.used,r.expires_at,greatest(0,r.used-r.points) owed,
    case when r.state in ('active','partly_returned') then greatest(0,r.points-r.used) else 0 end free
    from naturecare_private.supervisor_point_credits(p_user) r) credits
$$;

-- Caller holds lock 61374 for this account. The same allocation serves a
-- purchase and a reallocation of spent points after a return.
create function naturecare_private.supervisor_point_take(p_user uuid,p_claim uuid,p_needed bigint)
returns bigint language plpgsql security definer set search_path = '' as $$
declare credit record; step bigint; taken bigint:=0;
begin
  if p_needed is null or p_needed<=0 or not exists(select from naturecare_private.marketer_reward_claims
      where id=p_claim and leader_auth_id=p_user and state<>'rejected') then
    raise exception 'مرجع استبدال غير صالح';
  end if;
  for credit in select c.* from naturecare_private.supervisor_point_credits(p_user) c
    where c.state in ('active','partly_returned') and c.points>c.used
    order by c.expires_at nulls last,c.earned_at,c.order_id,c.bonus_id
  loop
    step:=least(p_needed-taken,credit.points-credit.used);
    if credit.order_id is not null then
      insert into naturecare_private.supervisor_point_uses(claim_id,order_id,points)
      values(p_claim,credit.order_id,step)
      on conflict (claim_id,order_id) do update set points=naturecare_private.supervisor_point_uses.points+excluded.points;
    else
      insert into naturecare_private.supervisor_point_uses(claim_id,bonus_id,points)
      values(p_claim,credit.bonus_id,step)
      on conflict (claim_id,bonus_id) do update set points=naturecare_private.supervisor_point_uses.points+excluded.points;
    end if;
    taken:=taken+step;
    exit when taken=p_needed;
  end loop;
  return taken;
end $$;

create or replace function naturecare_private.supervisor_point_settle(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare over record; u record; excess bigint; moved bigint;
begin
  if p_user is null then return; end if;
  perform pg_advisory_xact_lock(61374,hashtext(p_user::text));
  -- Only sales can be returned. Spending an awarded lot never makes it debt
  -- when it expires, and a declined claim releases either type of source.
  for over in select r.order_id,r.used-r.points owed from naturecare_private.supervisor_point_rows(p_user) r
    where r.used>r.points order by r.earned_at,r.order_id loop
    excess:=over.owed;
    for u in select x.claim_id,x.points from naturecare_private.supervisor_point_uses x
      join naturecare_private.marketer_reward_claims c on c.id=x.claim_id
      where x.order_id=over.order_id and x.released_at is null order by c.created_at desc,x.claim_id loop
      moved:=naturecare_private.supervisor_point_take(p_user,u.claim_id,least(excess,u.points));
      if moved=0 then return; end if;
      if moved=u.points then
        delete from naturecare_private.supervisor_point_uses where claim_id=u.claim_id and order_id=over.order_id;
      else
        update naturecare_private.supervisor_point_uses set points=points-moved where claim_id=u.claim_id and order_id=over.order_id;
      end if;
      excess:=excess-moved;
      exit when excess=0;
    end loop;
  end loop;
end $$;

create function naturecare_private.supervisor_bonus_points(p_user uuid,p_kind text,p_ref text,p_points bigint,
  p_expires_at timestamptz default null) returns uuid language plpgsql security definer set search_path = '' as $$
declare lot naturecare_private.supervisor_bonus_lots; expiry timestamptz:=p_expires_at;
begin
  if not naturecare_private.supervisor_storefront_enabled(p_user) then raise exception 'غير مسموح'; end if;
  perform pg_advisory_xact_lock(61374,hashtext(p_user::text));
  if expiry is null then
    select now()+make_interval(days=>validity_days) into expiry from public.marketer_programme_settings where id;
  end if;
  insert into naturecare_private.supervisor_bonus_lots(user_id,kind,ref_id,points,expires_at)
  values(p_user,p_kind,p_ref,p_points,expiry)
  on conflict(kind,ref_id) do nothing returning * into lot;
  if lot.id is null then
    select * into lot from naturecare_private.supervisor_bonus_lots where kind=p_kind and ref_id=p_ref;
    if lot.id is null or lot.user_id is distinct from p_user or lot.points is distinct from p_points then
      raise exception 'تعذر مطابقة قيد نقاط الجائزة';
    end if;
    return lot.id;
  end if;
  perform naturecare_private.supervisor_point_settle(p_user);
  return lot.id;
end $$;
revoke all on function naturecare_private.supervisor_point_credits(uuid),
  naturecare_private.supervisor_point_take(uuid,uuid,bigint),
  naturecare_private.supervisor_bonus_points(uuid,text,text,bigint,timestamptz) from public, anon, authenticated;

-- The level window includes personal awards just like marketer adjustments.
-- The old supervisor screen still receives order-only history and counts.
do $$
declare src text:=pg_get_functiondef('public.supervisor_points(timestamptz,uuid,int)'::regprocedure); changed text;
begin
  changed:=replace(src,$old$'level_points', coalesce(sum(r.points)$old$,
    $new$'level_points', coalesce((select sum(l.points) from naturecare_private.supervisor_bonus_lots l
        where l.user_id=me and l.earned_at>=v_since),0)+coalesce(sum(r.points)$new$);
  if changed=src then raise exception 'Unknown supervisor level contract'; end if;
  execute changed;
end $$;

-- Same crossing rule as club_tier_crossing, anchored by a server event so
-- the live app celebrates once per crossing, even across a device restart.
create table naturecare_private.supervisor_tier_ups (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id),
  tier_id integer not null,
  created_at timestamptz not null default now(),
  unique(user_id,tier_id,created_at)
);
create index supervisor_tier_latest on naturecare_private.supervisor_tier_ups(user_id,id desc);
alter table naturecare_private.supervisor_tier_ups enable row level security;
revoke all on naturecare_private.supervisor_tier_ups from public, anon, authenticated;

create function naturecare_private.supervisor_tier_crossing() returns trigger
language plpgsql security definer set search_path = '' as $$
declare since_at timestamptz; total bigint; delta bigint; tier public.marketer_club_tiers; event_id bigint;
begin
  perform pg_advisory_xact_lock(61374,hashtext(new.user_id::text));
  since_at:=now()-make_interval(days=>coalesce((select level_days from public.marketer_programme_settings where id),30));
  if new.earned_at<since_at then return null; end if;
  if tg_table_name='supervisor_bonus_lots' then delta:=new.points;
  else
    select r.points into delta from naturecare_private.supervisor_point_rows(new.user_id) r where r.order_id=new.order_id;
  end if;
  if coalesce(delta,0)<=0 then return null; end if;
  select coalesce(sum(r.points),0) into total from naturecare_private.supervisor_point_credits(new.user_id) r
    where r.earned_at>=since_at and r.state not in ('waiting','returned');
  select * into tier from public.marketer_club_tiers where threshold<=total order by threshold desc,id desc limit 1;
  if tier.id is null or tier.threshold<=greatest(0,total-delta) then return null; end if;
  insert into naturecare_private.supervisor_tier_ups(user_id,tier_id)
    values(new.user_id,tier.id) on conflict do nothing returning id into event_id;
  if event_id is not null then
    perform naturecare_private.leader_notify(new.user_id,'club_tier','أزهر مستوى جديد',
      'وصلتِ إلى مستوى '||tier.title||' في نادي NatureCare.',null,null,null,'supervisor-tier:'||event_id);
  end if;
  return null;
end $$;
revoke all on function naturecare_private.supervisor_tier_crossing() from public, anon, authenticated;
create trigger supervisor_sale_tier after insert on naturecare_private.supervisor_point_terms
  for each row execute function naturecare_private.supervisor_tier_crossing();
create trigger supervisor_bonus_tier after insert on naturecare_private.supervisor_bonus_lots
  for each row execute function naturecare_private.supervisor_tier_crossing();
