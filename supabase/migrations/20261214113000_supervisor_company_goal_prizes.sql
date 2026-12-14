-- A winner has a real membership OR a supervisor account. The same goal, stock
-- pool, reward catalogue and fulfilment record serve both. A team challenge is
-- never an input to this path.
begin;
set local lock_timeout='5s';

alter table naturecare_private.marketer_club_goal_awards
 drop constraint marketer_club_goal_awards_pkey,
 drop constraint marketer_club_goal_awards_claim_id_key;
alter table naturecare_private.marketer_club_goal_awards
 alter column member_id drop not null,
 add column supervisor_auth_id uuid references auth.users(id),
 add constraint goal_award_one_owner check (num_nonnulls(member_id,supervisor_auth_id)=1),
 add primary key (claim_id),
 add unique (goal_id,member_id),
 add unique (goal_id,supervisor_auth_id);

-- The writer holds 61375 for this goal. UNION counts a woman who receives both
-- rewards only once. An existing winner can still claim the other part of the prize.
create function naturecare_private.goal_winner_available(p_goal uuid,p_member uuid,p_supervisor uuid)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare maximum integer;
begin
 if num_nonnulls(p_member,p_supervisor)<>1 then return false; end if;
 select max_winners into maximum from public.marketer_sales_goals where id=p_goal;
 if not found then return false; end if;
 if maximum is null then return true; end if;
 return (with winners as (
   select a.member_id,a.supervisor_auth_id from naturecare_private.marketer_club_goal_awards a where a.goal_id=p_goal
   union
   select v.member_id,v.supervisor_auth_id from naturecare_private.marketer_goal_vouchers v where v.goal_id=p_goal)
   select count(*)<maximum or coalesce(bool_or(w.member_id=p_member or w.supervisor_auth_id=p_supervisor),false)
   from winners w);
end $$;

-- Pin delivered sales before taking any reward locks. Returns and exchanges
-- update the same order rows. A prior period also matters for improvement and
-- a prior customer delivery can establish a repeat customer.
create function naturecare_private.goal_prize_qualified(g public.marketer_sales_goals,p_member uuid,p_supervisor uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare since_at timestamptz; progress jsonb; team uuid;
begin
 if g.id is null or num_nonnulls(p_member,p_supervisor)<>1 then return false; end if;
 since_at:=case g.metric when 'repeat' then '-infinity'::timestamptz
   when 'improvement' then g.starts_at-(g.ends_at-g.starts_at) else g.starts_at end;
 if p_supervisor is not null then
   -- Keep the same active assignment throughout the evidence check and payout.
   perform 1 from public.sales_teams t where t.supervisor_auth_id=p_supervisor order by t.id for share;
   perform 1 from naturecare_private.supervisor_profiles p where p.user_id=p_supervisor for share;
   team:=(naturecare_private.my_primary_team(p_supervisor)).id;
   if team is null then return false; end if;
   perform 1 from public.orders o where o.seller_auth_id=p_supervisor and o.seller_role='supervisor'
    and o.membership_id is null and o.origin_team_id=team and o.order_source='marketer_app'
    and o.status='delivered' and o.delivered_at>=since_at and o.delivered_at<g.ends_at
    order by o.id for share of o;
   return naturecare_private.supervisor_goal_qualified(g.id,p_supervisor);
 end if;
 select team_id into team from public.marketer_memberships where id=p_member and status='approved' for share;
 if team is null then return false; end if;
 perform 1 from public.orders o where (o.membership_id=p_member or
    (g.metric='team_orders' and exists(select from public.marketer_memberships m where m.id=o.membership_id and m.team_id=team)))
    and o.status='delivered' and o.delivered_at>=since_at and o.delivered_at<g.ends_at
    order by o.id for share of o;
 progress:=naturecare_private.club_goal_progress(g.id,p_member);
 return coalesce((progress->>'progress')::bigint>=g.target and (progress->>'eligible')::boolean,false);
end $$;

-- Use the same entry point for legacy claims and routed product deliveries.
-- Replays return the original result, without ever routing an unrelated pending
-- claim, changing its recipient or deducting stock a second time.
create function naturecare_private.claim_company_goal(p_claim uuid,p_goal uuid,p_recipient jsonb,p_route boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare member uuid:=naturecare_private.member_id(); seller uuid:=naturecare_private.supervisor_storefront_user();
 g public.marketer_sales_goals; r public.marketer_rewards; recipient jsonb:=coalesce(p_recipient,'{}');
 prior uuid; qualified boolean;
begin
 if num_nonnulls(member,seller)<>1 or p_claim is null then raise exception 'يتطلب عضوية فعالة'; end if;
 select * into g from public.marketer_sales_goals where id=p_goal for share;
 if not found then raise exception 'لم تكتمل شروط استحقاق جائزة التحدي'; end if;
 qualified:=naturecare_private.goal_prize_qualified(g,member,seller);
 perform pg_advisory_xact_lock(61375,hashtext(p_goal::text));
 select a.claim_id into prior from naturecare_private.marketer_club_goal_awards a
  where a.goal_id=p_goal and (a.member_id=member or a.supervisor_auth_id=seller);
 if p_claim is distinct from prior and exists(select 1 from naturecare_private.marketer_reward_claims where id=p_claim)
   then raise exception 'مرجع استبدال غير صالح'; end if;
 if prior is not null then return public.marketer_programme(); end if;
 if not g.active or g.starts_at>clock_timestamp() or g.ends_at+interval '14 days'<=clock_timestamp()
   or qualified is not true then raise exception 'لم تكتمل شروط استحقاق جائزة التحدي'; end if;
 if not naturecare_private.goal_winner_available(g.id,member,seller) then raise exception 'اكتمل عدد الفائزات في هذا الهدف'; end if;

 -- A cash goal is paid by redeeming its issued fixed/percent goal voucher.
 -- Store cash redemptions cannot be turned into free awards by passing a goal ID.
 select * into r from public.marketer_rewards where id=g.reward_id for update;
 if g.ends_at+interval '14 days'<=clock_timestamp() then raise exception 'لم تكتمل شروط استحقاق جائزة التحدي'; end if;
 if r.id is null or r.kind='cash' or not r.active or r.archived_at is not null or r.quantity<=0
    or r.starts_at>clock_timestamp() or r.ends_at<=clock_timestamp() then raise exception 'جائزة التحدي العينية غير متاحة حالياً'; end if;
 if recipient->>'expected_revision' is not null and recipient->>'expected_revision'<>naturecare_private.club_reward_revision(r)
    then raise exception 'تغيّرت شروط الجائزة؛ راجعيها مجدداً'; end if;
 if r.kind='voucher' then
   if recipient->'expected_voucher' is distinct from jsonb_build_object('kind',r.voucher_kind,'value',r.voucher_value,'terms',r.voucher_terms)
    then raise exception 'تغيّرت شروط القسيمة؛ راجعيها مجدداً'; end if;
 else
   if jsonb_typeof(recipient->'phone')='string' then
     recipient:=jsonb_set(recipient,'{phone}',to_jsonb(translate(recipient->>'phone','٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789')));
   end if;
   perform naturecare_private.club_validate_recipient(recipient);
 end if;

 insert into naturecare_private.marketer_reward_claims(id,member_id,leader_auth_id,reward_id,reward_name,kind,cost,state)
 values(p_claim,member,seller,r.id,g.title||' · '||r.name,r.kind,0,'pending');
 insert into naturecare_private.marketer_club_goal_awards(member_id,supervisor_auth_id,goal_id,claim_id)
 values(member,seller,g.id,p_claim);
 update public.marketer_rewards set quantity=quantity-1 where id=r.id;
 if r.kind<>'voucher' then
   update naturecare_private.marketer_reward_fulfilment set recipient_name=btrim(recipient->>'name'),phone=recipient->>'phone',
     address=btrim(recipient->>'address') where claim_id=p_claim;
   if p_route and r.kind='product' then perform naturecare_private.route_reward_delivery(p_claim,recipient); end if;
 end if;
 if seller is not null then
   perform naturecare_private.leader_notify(seller,'club_reward','مبارك إنجاز التحدي','سُجل طلب جائزتك دون خصم نقاط.',
     null,p_claim,null,'goal-prize:'||p_claim);
 else
   insert into naturecare_private.marketer_notices(member_id,kind,title,body)
    values(member,'points','مبارك إنجاز التحدي','سُجل طلب جائزتك دون خصم نقاط.');
 end if;
 return public.marketer_programme();
end $$;

create or replace function naturecare_private.marketer_claim_goal_before_delivery(p_claim uuid,p_goal uuid,p_recipient jsonb)
returns jsonb language sql security definer set search_path='' as $$
 select naturecare_private.claim_company_goal(p_claim,p_goal,p_recipient,false)
$$;
create or replace function public.marketer_claim_goal(p_claim uuid,p_goal uuid,p_recipient jsonb)
returns jsonb language sql security definer set search_path='' as $$
 select naturecare_private.claim_company_goal(p_claim,p_goal,p_recipient,true)
$$;

-- Recheck eligibility just before irreversible fulfilment, including an admin's
-- direct approval of a gift. A return can invalidate a pending prize. Approval
-- of an already earned prize may occur after its initial claim window.
create function naturecare_private.lock_club_claim(p_claim uuid,p_recheck boolean)
returns void language plpgsql security definer set search_path='' as $$
declare c naturecare_private.marketer_reward_claims; a naturecare_private.marketer_club_goal_awards; g public.marketer_sales_goals;
begin
 select * into c from naturecare_private.marketer_reward_claims where id=p_claim;
 if not found then raise exception 'طلب الجائزة غير موجود'; end if;
 if p_recheck and c.state='pending' and (public.is_admin() or exists(
    select 1 from naturecare_private.marketer_reward_fulfilment f where f.claim_id=p_claim and f.captain_id=public.my_captain_id())) then
   select * into a from naturecare_private.marketer_club_goal_awards where claim_id=p_claim;
   if found then
     select * into g from public.marketer_sales_goals where id=a.goal_id for share;
     if a.member_id is distinct from c.member_id or a.supervisor_auth_id is distinct from c.leader_auth_id
       or naturecare_private.goal_prize_qualified(g,a.member_id,a.supervisor_auth_id) is not true
       or not naturecare_private.goal_winner_available(g.id,a.member_id,a.supervisor_auth_id)
       then raise exception 'تغير استحقاق جائزة التحدي بعد المرتجعات؛ راجعي الإدارة'; end if;
   end if;
 end if;
 perform pg_advisory_xact_lock(61374,hashtext(coalesce(c.member_id,c.leader_auth_id)::text));
end $$;
revoke all on function naturecare_private.goal_winner_available(uuid,uuid,uuid),
 naturecare_private.goal_prize_qualified(public.marketer_sales_goals,uuid,uuid),
 naturecare_private.claim_company_goal(uuid,uuid,jsonb,boolean),
 naturecare_private.marketer_claim_goal_before_delivery(uuid,uuid,jsonb),
 naturecare_private.lock_club_claim(uuid,boolean) from public,anon,authenticated,service_role;

-- Preserve the existing fulfilment, delivery fee, inventory, rejection and
-- replay machinery. Both acceptance routes must check the same seller's proof.
do $patch$
declare src text;
 actor_lock text:='perform pg_advisory_xact_lock(61374,hashtext(c.member_id::text));';
 admin_lock text:='perform pg_advisory_xact_lock(61374,hashtext((select member_id::text from naturecare_private.marketer_reward_claims where id=p_claim)));';
 old_gate text:=$a$if p_action in('prepare','dispatch','deliver') and exists(select 1 from naturecare_private.marketer_club_goal_awards a join public.marketer_sales_goals g on g.id=a.goal_id where a.claim_id=c.id and((naturecare_private.club_goal_progress(a.goal_id,a.member_id)->>'progress')::bigint<g.target or not(naturecare_private.club_goal_progress(a.goal_id,a.member_id)->>'eligible')::boolean)) then raise exception 'تغير استحقاق جائزة التحدي بعد المرتجعات؛ راجعي الإدارة';end if;$a$;
begin
 src:=pg_get_functiondef('public.club_reward_action(uuid,integer,text,uuid,text,jsonb)'::regprocedure);
 if strpos(src,old_gate)=0 or strpos(src,actor_lock)=0 or strpos(src,'length(btrim(p_note))<3')=0
 then raise exception 'Unexpected reward fulfilment gate'; end if;
 src:=replace(src,old_gate,'');
 src:=replace(src,actor_lock,$a$perform naturecare_private.lock_club_claim(p_claim,p_action in ('prepare','dispatch','deliver'));
 select * into strict c from naturecare_private.marketer_reward_claims where id=p_claim;$a$);
 src:=replace(src,'length(btrim(p_note))<3',$a$length(btrim(coalesce(p_note,'')))<3$a$);
 src:=replace(src,$a$'هدية للمسوّقة #'$a$,$a$case when c.leader_auth_id is not null then 'هدية للمشرفة #' else 'هدية للمسوّقة #' end$a$);
 execute src;

 src:=pg_get_functiondef('public.admin_marketer_reward_decision(uuid,boolean,text)'::regprocedure);
 if strpos(src,admin_lock)=0 then raise exception 'Unexpected admin reward gate'; end if;
 execute replace(src,admin_lock,'perform naturecare_private.lock_club_claim(p_claim,p_accept);');

 src:=pg_get_functiondef('naturecare_private.route_reward_delivery(uuid,jsonb)'::regprocedure);
 if strpos(src,'c.member_id is distinct from naturecare_private.member_id()')=0 then raise exception 'Unexpected gift routing gate'; end if;
 execute replace(src,'c.member_id is distinct from naturecare_private.member_id()',
  '(c.member_id is distinct from naturecare_private.member_id() or
   (c.member_id is null and c.leader_auth_id is distinct from public.current_business_auth_id()))');

 src:=pg_get_functiondef('naturecare_private.leader_reward_stage()'::regprocedure);
 execute replace(src,$a$when 'rejected' then 'أُلغي الطلب وعادت نقاطه'$a$,
    $a$when 'rejected' then case when c.cost=0 then 'أُلغي طلب الجائزة' else 'أُلغي الطلب وعادت نقاطه' end$a$);
end $patch$;
notify pgrst,'reload schema';
commit;
