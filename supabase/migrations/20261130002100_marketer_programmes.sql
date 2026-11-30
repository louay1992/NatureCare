begin;

alter table public.marketer_home_cards
  add column starts_at timestamptz, add column ends_at timestamptz,
  add column team_id uuid references public.sales_teams(id),
  add column province_id uuid references public.delivery_provinces(id),
  add check (starts_at is null or ends_at is null or starts_at < ends_at);

create table public.marketer_programme_settings (
  id boolean primary key default true check(id),
  validity_days integer check (validity_days between 1 and 1825)
);
insert into public.marketer_programme_settings(id) values(true);
create table public.marketer_rewards (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  description text not null default '' check(length(description)<=600),
  kind text not null check (kind in ('cash','product','gift')),
  points integer not null check (points > 0),
  cash numeric(14,2) not null default 0 check(cash>=0),
  product_id uuid references public.products(id),
  quantity integer not null check(quantity>=0),
  starts_at timestamptz, ends_at timestamptz,
  active boolean not null default false,
  check ((kind='cash')=(cash>0)),
  check ((kind='product')=(product_id is not null)),
  check (starts_at is null or ends_at is null or starts_at<ends_at)
);
create table public.marketer_sales_goals (
  id uuid primary key default gen_random_uuid(),
  title text not null check(length(btrim(title)) between 1 and 120),
  reward text not null check (length(btrim(reward)) between 1 and 240),
  team_id uuid references public.sales_teams(id),
  product_id uuid references public.products(id),
  target integer not null check (target>0),
  starts_at timestamptz not null, ends_at timestamptz not null check(ends_at>starts_at),
  active boolean not null default false
);

do $$declare name text;
begin
  foreach name in array array['marketer_programme_settings','marketer_rewards','marketer_sales_goals'] loop
    execute format('alter table public.%I enable row level security',name);
    execute format('revoke all on public.%I from public,anon,authenticated',name);
    execute format('grant select,insert,update on public.%I to authenticated',name);
    execute format('create policy programme_admin on public.%I for all to authenticated using((select public.is_admin())) with check((select public.is_admin()))',name);
    execute format('create policy subscription_required on public.%I as restrictive to authenticated using((select public.subscription_is_current())) with check((select public.subscription_is_current()))',name);
    execute format('create policy owner_runtime_required on public.%I as restrictive to authenticated using((select public.owner_runtime_available())) with check((select public.owner_runtime_available()))',name);
    execute format('create trigger commerce_audit after insert or update on public.%I for each row execute function naturecare_private.audit_commerce_change()',name);
  end loop;
end $$;

create table naturecare_private.marketer_point_lots (
  order_id uuid primary key references public.orders(id) on delete restrict,
  member_id uuid not null references public.marketer_memberships(id),
  earned bigint not null check(earned>0),
  remaining bigint not null check(remaining>=0 and remaining<=earned),
  debt_payment bigint not null default 0 check(debt_payment>=0),
  earned_at timestamptz not null,
  expires_at timestamptz,
  reversed_at timestamptz
);
create index marketer_point_lots_member on naturecare_private.marketer_point_lots(member_id,expires_at,earned_at);
create table naturecare_private.marketer_point_debts (
  member_id uuid primary key references public.marketer_memberships(id),
  points bigint not null check(points>=0)
);
create table naturecare_private.marketer_reward_claims (
  id uuid primary key,
  member_id uuid not null references public.marketer_memberships(id),
  reward_id uuid not null references public.marketer_rewards(id),
  reward_name text not null, kind text not null, cost bigint not null,
  state text not null check(state in ('pending','fulfilled','rejected')),
  note text, created_at timestamptz not null default now(), decided_at timestamptz
);
create table naturecare_private.marketer_point_uses (
  claim_id uuid not null references naturecare_private.marketer_reward_claims(id),
  order_id uuid not null references naturecare_private.marketer_point_lots(order_id),
  points bigint not null check(points>0),
  primary key(claim_id,order_id)
);
create table naturecare_private.marketer_card_events (
  id uuid primary key,
  member_id uuid not null references public.marketer_memberships(id),
  card_id uuid not null references public.marketer_home_cards(id),
  kind text not null check(kind in ('open','click')),
  at timestamptz not null default now()
);
create index marketer_card_events_card on naturecare_private.marketer_card_events(card_id,kind);
create table naturecare_private.marketer_installations (
  member_id uuid not null references public.marketer_memberships(id),
  installation uuid not null,
  version text not null,
  build integer not null check(build>0),
  seen_at timestamptz not null default now(),
  primary key(member_id,installation)
);
do $$declare name text;
begin
 foreach name in array array['marketer_point_lots','marketer_point_debts','marketer_reward_claims','marketer_point_uses','marketer_card_events','marketer_installations'] loop
  execute format('alter table naturecare_private.%I enable row level security',name);
  execute format('revoke all on naturecare_private.%I from public,anon,authenticated',name);
 end loop;
end $$;

create function naturecare_private.marketer_settle_debt(p_member uuid) returns void
language plpgsql security definer set search_path='' as $$
declare debt bigint; lot record; used bigint;
begin
 select points into debt from naturecare_private.marketer_point_debts where member_id=p_member for update;
 if coalesce(debt,0)=0 then return; end if;
 for lot in select * from naturecare_private.marketer_point_lots where member_id=p_member and reversed_at is null
   and remaining>0 and (expires_at is null or expires_at>now())
   order by expires_at nulls last,earned_at,order_id loop
   used:=least(debt,lot.remaining);
   update naturecare_private.marketer_point_lots set remaining=remaining-used,debt_payment=debt_payment+used where order_id=lot.order_id;
   debt:=debt-used;
   exit when debt=0;
 end loop;
 update naturecare_private.marketer_point_debts set points=debt where member_id=p_member;
end $$;

-- Amount and expiry are taken from the delivered order snapshot and the settings effective at delivery.
create function naturecare_private.marketer_apply_delivery_points() returns trigger
language plpgsql security definer set search_path='' as $$
declare n bigint; days integer; lot naturecare_private.marketer_point_lots; ts timestamptz;
begin
   if new.membership_id is null or new.status is not distinct from old.status or new.status not in ('delivered','returned') then return null; end if;
   perform pg_advisory_xact_lock(61374,hashtext(new.membership_id::text));
   if new.status='delivered' then
     select coalesce(sum(i.qty::bigint*c.marketer_points),0) into n from public.order_items i
       join public.order_item_capital c on c.item_id=i.id where i.order_id=new.id;
     if n<=0 then return null; end if;
     ts:=coalesce(new.delivered_at,now());
     select validity_days into days from public.marketer_programme_settings where id;
     insert into naturecare_private.marketer_point_lots(order_id,member_id,earned,remaining,earned_at,expires_at)
       values(new.id,new.membership_id,n,n,ts,ts+make_interval(days=>days)) on conflict (order_id) do nothing;
   else
     update naturecare_private.marketer_point_lots set reversed_at=now() where order_id=new.id and reversed_at is null returning * into lot;
     if found and lot.earned>lot.remaining then
       insert into naturecare_private.marketer_point_debts(member_id,points) values(lot.member_id,lot.earned-lot.remaining)
         on conflict(member_id) do update set points=marketer_point_debts.points+excluded.points;
     end if;
   end if;
   perform naturecare_private.marketer_settle_debt(new.membership_id);
   return null;
end $$;
-- Older delivered orders have no dated award policy. Preserve their earned points without assigning new expiries.
insert into naturecare_private.marketer_point_lots(order_id,member_id,earned,remaining,earned_at)
select o.id,o.membership_id,sum(i.qty::bigint*c.marketer_points),sum(i.qty::bigint*c.marketer_points),coalesce(o.delivered_at,o.created_at)
from public.orders o join public.order_items i on i.order_id=o.id join public.order_item_capital c on c.item_id=i.id
where o.status='delivered' and o.membership_id is not null
group by o.id having sum(i.qty::bigint*c.marketer_points)>0;
create trigger nc_marketer_points after update of status on public.orders
for each row execute function naturecare_private.marketer_apply_delivery_points();

create function public.marketer_programme() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare member uuid:=naturecare_private.member_id(); team uuid;
begin
 if member is null then raise exception 'يتطلب عضوية فعالة'; end if;
 select team_id into team from public.marketer_memberships where id=member;
 return jsonb_build_object(
 'available',coalesce((select sum(remaining) from naturecare_private.marketer_point_lots where member_id=member
   and reversed_at is null and (expires_at is null or expires_at>now())),0),
 'expiring',coalesce((select sum(remaining) from naturecare_private.marketer_point_lots where member_id=member
   and reversed_at is null and expires_at>now() and expires_at<=now()+interval '30 days'),0),
 'debt',coalesce((select points from naturecare_private.marketer_point_debts where member_id=member),0),
 'lots',coalesce((select jsonb_agg(to_jsonb(x)-'member_id' order by x.earned_at desc) from
   (select l.*,o.order_no from naturecare_private.marketer_point_lots l join public.orders o on o.id=l.order_id
    where l.member_id=member order by l.earned_at desc limit 100) x),'[]'::jsonb),
 'rewards',coalesce((select jsonb_agg(to_jsonb(r) order by r.points,r.id) from public.marketer_rewards r where r.active
   and (r.starts_at is null or r.starts_at<=now()) and (r.ends_at is null or r.ends_at>now())),'[]'::jsonb),
 'claims',coalesce((select jsonb_agg(to_jsonb(x)-'member_id' order by x.created_at desc) from
   (select * from naturecare_private.marketer_reward_claims where member_id=member order by created_at desc limit 50) x),'[]'::jsonb),
 'goals',coalesce((select jsonb_agg(to_jsonb(g)||jsonb_build_object('progress',(
     select coalesce(sum(i.qty),0) from public.orders o join public.order_items i on i.order_id=o.id
     where o.membership_id=member and o.status='delivered' and o.delivered_at>=g.starts_at and o.delivered_at<g.ends_at
       and (g.product_id is null or i.product_id=g.product_id))) order by g.ends_at)
   from public.marketer_sales_goals g where g.active and g.starts_at<=now() and (g.team_id is null or g.team_id=team)),'[]'::jsonb));
end $$;

create function public.marketer_redeem(p_claim uuid,p_reward uuid,p_expected integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare member uuid:=naturecare_private.member_id(); actor uuid:=public.current_business_auth_id();
  reward public.marketer_rewards; prior naturecare_private.marketer_reward_claims; lot record; needed bigint; used bigint;
begin
 if member is null or p_claim is null then raise exception 'يتطلب عضوية فعالة'; end if;
 perform pg_advisory_xact_lock(61372,hashtext(actor::text));
 perform pg_advisory_xact_lock(61374,hashtext(member::text));
 select * into prior from naturecare_private.marketer_reward_claims where id=p_claim;
 if found then
  if prior.member_id<>member or prior.reward_id<>p_reward then raise exception 'مرجع استبدال غير صالح'; end if;
  return public.marketer_programme();
 end if;
 select * into reward from public.marketer_rewards where id=p_reward for update;
 if not found or not reward.active or reward.quantity<=0 or reward.starts_at>now() or reward.ends_at<=now() then
  raise exception 'العرض غير متاح حالياً';
 end if;
 if reward.points is distinct from p_expected then raise exception 'تغيّرت تكلفة العرض؛ راجعي النقاط من جديد'; end if;
 perform naturecare_private.marketer_settle_debt(member);
 if coalesce((select sum(remaining) from naturecare_private.marketer_point_lots where member_id=member and reversed_at is null
  and (expires_at is null or expires_at>now())),0)<reward.points then raise exception 'النقاط المتاحة لا تكفي'; end if;
 insert into naturecare_private.marketer_reward_claims(id,member_id,reward_id,reward_name,kind,cost,state,decided_at)
   values(p_claim,member,p_reward,reward.name,reward.kind,reward.points,
     case when reward.kind='cash' then 'fulfilled' else 'pending' end,case when reward.kind='cash' then now() end);
 needed:=reward.points;
 for lot in select * from naturecare_private.marketer_point_lots where member_id=member and reversed_at is null
  and remaining>0 and (expires_at is null or expires_at>now()) order by expires_at nulls last,earned_at,order_id loop
   used:=least(needed,lot.remaining);
   update naturecare_private.marketer_point_lots set remaining=remaining-used where order_id=lot.order_id;
   insert into naturecare_private.marketer_point_uses values(p_claim,lot.order_id,used);
   needed:=needed-used;
   exit when needed=0;
 end loop;
 update public.marketer_rewards set quantity=quantity-1 where id=p_reward;
 if reward.kind='cash' then
  perform naturecare_private.ledger_add(actor,'marketer','admin_reward',reward.cash,null,null,'استبدال نقاط · '||reward.name,actor,'marketer-redemption:'||p_claim);
 end if;
 insert into naturecare_private.marketer_notices(member_id,kind,title,body)
   values(member,'points','استبدال النقاط',case when reward.kind='cash' then 'أُضيف رصيد العرض إلى محفظتك.' else 'سُجّل طلب الجائزة للمتابعة.' end);
 return public.marketer_programme();
end $$;

create function public.admin_marketer_reward_decision(p_claim uuid,p_accept boolean,p_note text) returns void
language plpgsql security definer set search_path='' as $$
declare c naturecare_private.marketer_reward_claims; used record; lot record; outstanding bigint; refunded bigint; debt bigint;
begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 if p_accept is null or char_length(coalesce(p_note,''))>300 then raise exception 'راجعي قرار الجائزة'; end if;
 select * into c from naturecare_private.marketer_reward_claims where id=p_claim;
 if not found then raise exception 'طلب الجائزة غير موجود'; end if;
 perform pg_advisory_xact_lock(61374,hashtext(c.member_id::text));
 select * into c from naturecare_private.marketer_reward_claims where id=p_claim for update;
 if c.state<>'pending' then return; end if;
 if not p_accept then
  for used in select u.*,l.reversed_at from naturecare_private.marketer_point_uses u
     join naturecare_private.marketer_point_lots l on l.order_id=u.order_id where u.claim_id=c.id loop
   if used.reversed_at is null then
    update naturecare_private.marketer_point_lots set remaining=remaining+used.points where order_id=used.order_id;
   else
    select points into debt from naturecare_private.marketer_point_debts where member_id=c.member_id;
    outstanding:=least(used.points,coalesce(debt,0));
    update naturecare_private.marketer_point_debts set points=points-outstanding where member_id=c.member_id;
    refunded:=used.points-outstanding;
    for lot in select order_id,debt_payment from naturecare_private.marketer_point_lots where member_id=c.member_id
       and reversed_at is null and debt_payment>0 order by earned_at desc,order_id loop
     exit when refunded=0;
     outstanding:=least(refunded,lot.debt_payment);
     update naturecare_private.marketer_point_lots set remaining=remaining+outstanding,debt_payment=debt_payment-outstanding where order_id=lot.order_id;
     refunded:=refunded-outstanding;
    end loop;
   end if;
  end loop;
  update public.marketer_rewards set quantity=quantity+1 where id=c.reward_id;
  perform naturecare_private.marketer_settle_debt(c.member_id);
 end if;
 update naturecare_private.marketer_reward_claims set state=case when p_accept then 'fulfilled' else 'rejected' end,
    decided_at=now(),note=nullif(btrim(p_note),'') where id=c.id;
 insert into naturecare_private.marketer_notices(member_id,kind,title,body)
   values(c.member_id,'points','تحديث طلب الجائزة',case when p_accept then 'سُجّل تسليم جائزتك.' else 'أُلغي طلب الجائزة وأُعيدت نقاطه وفق صلاحيتها.' end);
end $$;

create function naturecare_private.marketer_live_cards()
returns setof public.marketer_home_cards
language sql stable security definer set search_path='' as $$
 select c.* from public.marketer_home_cards c
 join public.marketer_memberships m on m.id=naturecare_private.member_id()
 where c.published and (c.starts_at is null or c.starts_at<=now()) and (c.ends_at is null or c.ends_at>now())
   and (c.team_id is null or c.team_id=m.team_id) and (c.province_id is null or c.province_id=m.province_id)
 order by c.position,c.id limit 12
$$;
create or replace function public.marketer_home_card_feed()
returns table (id uuid,name text,description text,image_url text,target_type text,target_value text)
language sql stable security definer set search_path='' as $$
  select c.id,c.name,c.description,c.image_url,c.target_type,c.target_value from naturecare_private.marketer_live_cards() c
$$;
create function public.marketer_scheduled_cards()
returns table (id uuid,name text,description text,image_url text,target_type text,target_value text,ends_at timestamptz)
language sql stable security definer set search_path='' as $$
  select c.id,c.name,c.description,c.image_url,c.target_type,c.target_value,c.ends_at from naturecare_private.marketer_live_cards() c
$$;
create function public.marketer_card_event(p_id uuid,p_card uuid,p_kind text,p_owner uuid) returns void
language plpgsql security definer set search_path='' as $$
declare member uuid:=naturecare_private.member_id();
begin
 if member is null or p_owner is distinct from public.current_business_auth_id() or p_id is null or p_kind not in ('open','click') then return; end if;
 if not exists(select 1 from naturecare_private.marketer_live_cards() where id=p_card) then return; end if;
 insert into naturecare_private.marketer_card_events(id,member_id,card_id,kind) values(p_id,member,p_card,p_kind) on conflict (id) do nothing;
end $$;

create function public.marketer_report_installation(p_installation uuid,p_version text,p_build integer) returns void
language plpgsql security definer set search_path='' as $$
declare member uuid:=naturecare_private.member_id();
begin
 if member is null or p_installation is null or p_version !~ '^[1-9][0-9]{0,3}\.[0-9]{1,2}\.[0-9]{1,2}$'
   or p_build is null or p_build<>split_part(p_version,'.',1)::int*10000+split_part(p_version,'.',2)::int*100+split_part(p_version,'.',3)::int then return; end if;
 insert into naturecare_private.marketer_installations(member_id,installation,version,build)
 values(member,p_installation,p_version,p_build) on conflict (member_id,installation)
 do update set version=excluded.version,build=excluded.build,seen_at=now();
end $$;

create function public.admin_marketer_programme() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 return jsonb_build_object(
 'claims',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
  select c.*,m.name as marketer,r.product_id,p.name as product from naturecare_private.marketer_reward_claims c
   join public.marketer_memberships m on m.id=c.member_id join public.marketer_rewards r on r.id=c.reward_id
   left join public.products p on p.id=r.product_id order by c.created_at desc limit 200) x),'[]'::jsonb),
 'cards',coalesce((select jsonb_agg(to_jsonb(x)) from (
   select card_id,count(*) filter(where kind='open') as opens,count(*) filter(where kind='click') as clicks
   from naturecare_private.marketer_card_events group by card_id) x),'[]'::jsonb),
 'devices',coalesce((select jsonb_agg(to_jsonb(x) order by x.marketer,x.seen_at desc nulls last) from (
   select m.id,m.name as marketer,d.installation,d.version,d.build,d.seen_at
   from public.marketer_memberships m left join naturecare_private.marketer_installations d on d.member_id=m.id
   where m.status='approved' limit 1000) x),'[]'::jsonb));
end $$;

revoke all on function naturecare_private.marketer_live_cards(),naturecare_private.marketer_settle_debt(uuid),
 naturecare_private.marketer_apply_delivery_points() from public,anon,authenticated;
revoke all on function public.marketer_programme(),public.marketer_redeem(uuid,uuid,integer),public.admin_marketer_reward_decision(uuid,boolean,text),
 public.marketer_scheduled_cards(),public.marketer_card_event(uuid,uuid,text,uuid),public.marketer_report_installation(uuid,text,integer),
 public.admin_marketer_programme() from public,anon;
grant execute on function public.marketer_programme(),public.marketer_redeem(uuid,uuid,integer),public.admin_marketer_reward_decision(uuid,boolean,text),
 public.marketer_scheduled_cards(),public.marketer_card_event(uuid,uuid,text,uuid),public.marketer_report_installation(uuid,text,integer),
 public.admin_marketer_programme() to authenticated;
-- Shared applications discover their real team relationships through the account, not a client-selected role.
create function public.sales_workspace_scope() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid := naturecare_private.sales_actor(); role_name text; member uuid;
begin
 if actor is null or not public.subscription_is_current() or not public.owner_runtime_available() then return null; end if;
 select role into role_name from naturecare_private.staff_accounts where user_id=actor;
 if role_name is null or role_name not in ('marketer','supervisor','deputy','manager') then return null; end if;
 member:=naturecare_private.member_id();
 return jsonb_build_object('role',role_name,'member_id',member,
  'teams',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,
      'supervises',t.supervisor_auth_id is not distinct from actor,'manages',t.manager_id is not distinct from actor,
      'deputizes',t.deputy_id is not distinct from actor) order by t.name,t.id)
   from public.sales_teams t where t.active and
    ((role_name in ('supervisor','deputy') and t.supervisor_auth_id=actor) or
     (role_name='manager' and t.manager_id=actor) or (role_name='deputy' and t.deputy_id=actor) or
     (role_name='marketer' and exists(select 1 from public.marketer_memberships m where m.id=member and m.team_id=t.id)))),'[]'::jsonb));
end $$;
revoke all on function public.sales_workspace_scope() from public,anon;
grant execute on function public.sales_workspace_scope() to authenticated;

notify pgrst, 'reload schema';
commit;
