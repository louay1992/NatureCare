-- Current and future monthly activities accept a supervisor on exactly the same
-- enrollment, capacity, choice, evidence and claim rules as a marketer. Never create
-- a membership or infer the owner of an entry from a nullable membership ID.
alter table naturecare_private.monthly_activity_members
 alter column member_id drop not null,
 add column supervisor_auth_id uuid references auth.users(id),
 add constraint monthly_entry_one_seller check (num_nonnulls(member_id,supervisor_auth_id)=1);
create unique index monthly_one_entry_per_supervisor
 on naturecare_private.monthly_activity_members(supervisor_auth_id,campaign_id)
 where supervisor_auth_id is not null;
create index monthly_supervisor_history
 on naturecare_private.monthly_activity_members(supervisor_auth_id,started_at desc)
 where supervisor_auth_id is not null;

-- Share the existing product, value, offers, refund, exchange and COD computations.
-- The overload receives the entry's two typed, mutually exclusive ownership keys.
do $patch$
declare src text;
begin
 src:=pg_get_functiondef('naturecare_private.monthly_activity_candidates(uuid,naturecare_private.monthly_activity_steps,timestamptz,timestamptz,timestamptz,uuid[],boolean,uuid[])'::regprocedure);
 if strpos(src,'p_pinned uuid[])')=0 or strpos(src,'where o.membership_id = p_member')=0
 then raise exception 'Unexpected monthly evidence query'; end if;
 src:=replace(src,'p_pinned uuid[])','p_pinned uuid[], p_supervisor uuid)');
 src:=replace(src,'where o.membership_id = p_member',
   'where (o.membership_id=p_member or (p_member is null and o.seller_auth_id=p_supervisor
      and naturecare_private.supervisor_owns_sale(o,p_supervisor)))');
 execute src;

 src:=pg_get_functiondef('naturecare_private.monthly_activity_evaluate(naturecare_private.monthly_activities,naturecare_private.monthly_activity_members,timestamptz,uuid[])'::regprocedure);
 if strpos(src,'p_now,used,live,p_pinned')=0 then raise exception 'Unexpected monthly evaluation'; end if;
 execute replace(src,'p_now,used,live,p_pinned','p_now,used,live,p_pinned,p_entry.supervisor_auth_id');
end $patch$;
revoke all on function naturecare_private.monthly_activity_candidates(uuid,naturecare_private.monthly_activity_steps,
 timestamptz,timestamptz,timestamptz,uuid[],boolean,uuid[],uuid) from public,anon,authenticated,service_role;

-- Preserve the existing eight-argument internal contract with a single implementation.
create or replace function naturecare_private.monthly_activity_candidates(p_member uuid,
 p_step naturecare_private.monthly_activity_steps,p_opened timestamptz,p_cutoff timestamptz,p_now timestamptz,
 p_used uuid[],p_live boolean,p_pinned uuid[])
returns table(order_id uuid,at timestamptz,confirmed boolean,amount numeric)
language sql stable set search_path='' as $$
 select * from naturecare_private.monthly_activity_candidates(
  p_member,p_step,p_opened,p_cutoff,p_now,p_used,p_live,p_pinned,null::uuid)
$$;

-- If a selected product sells out, verify the alternative against her personal
-- catalogue (admin price). The markup limits still apply to every marketer.
do $patch$
declare src text:=pg_get_functiondef('naturecare_private.monthly_activity_rescue(naturecare_private.monthly_activity_open_steps,uuid,boolean)'::regprocedure);
  team_join text:='from public.marketer_memberships m
    join public.sales_teams t on t.id = m.team_id';
  available text:=$a$where m.id = p_member and m.status = 'approved'
      and coalesce(margin.margin,t.default_margin) between cfg.supervisor_min and cfg.supervisor_max$a$;
begin
 if strpos(src,team_join)=0 or strpos(src,available)=0 then raise exception 'Unexpected activity alternative stock query'; end if;
 src:=replace(src,team_join,'from naturecare_private.monthly_activity_members e
    left join public.marketer_memberships m on m.id=e.member_id
    join public.sales_teams t on t.id=coalesce(m.team_id,(naturecare_private.my_primary_team(e.supervisor_auth_id)).id)');
 execute replace(src,available,$a$where e.id=opened.entry_id and (
      (m.id=p_member and m.status='approved'
       and coalesce(margin.margin,t.default_margin) between cfg.supervisor_min and cfg.supervisor_max)
      or (p_member is null and e.supervisor_auth_id=naturecare_private.supervisor_storefront_user()
         and t.supervisor_auth_id=e.supervisor_auth_id and t.active))$a$);
end $patch$;

-- Called only while the shared claim routine holds the campaign, entry and evidence
-- locks. Link each voucher or ledger entry to that exact enrollment and account.
create or replace function naturecare_private.monthly_reward_issue(a naturecare_private.monthly_activities,
 e naturecare_private.monthly_activity_members) returns void
language plpgsql security definer set search_path='' as $$
declare u uuid; key text:='monthly-reward:'||e.id; owner_role text; message text;
begin
 if e.campaign_id is distinct from a.id or e.claimed_at is not null then raise exception 'استحقاق غير صالح'; end if;
 if e.supervisor_auth_id is not null then
   u:=naturecare_private.supervisor_storefront_user();
   if e.supervisor_auth_id is distinct from u or e.member_id is not null then raise exception 'استحقاق غير صالح'; end if;
   owner_role:='supervisor';
 else
   if e.member_id is null or e.member_id is distinct from naturecare_private.member_id() then raise exception 'استحقاق غير صالح'; end if;
   select auth_user_id into strict u from public.marketer_memberships where id=e.member_id and status='approved';
   owner_role:='marketer';
 end if;
 if a.reward_kind='cash' then
   if not naturecare_private.ledger_add(u,owner_role,'admin_reward',a.reward_value,null,e.id,
        'جائزة النشاط الشهري · '||a.reward_label,null,key)
      and not exists(select 1 from naturecare_private.ledger_entries where dedupe_key=key and user_id=u
        and role=owner_role and ref_id=e.id and amount=a.reward_value and kind='admin_reward')
   then raise exception 'تعذر مطابقة قيد جائزة النشاط'; end if;
   message:='أُضيفت الجائزة إلى رصيدك المالي.';
 else
   insert into naturecare_private.reward_vouchers(id,member_id,supervisor_auth_id,kind,title,value,terms,expires_at,monthly_entry_id)
   values(e.id,e.member_id,e.supervisor_auth_id,a.reward_kind,a.reward_label,a.reward_value,a.reward_terms,
     clock_timestamp()+make_interval(days=>(a.reward_terms->>'valid_days')::integer),e.id);
   message:='جائزتك متاحة في Plus ← قسائمي، وفق شروطها وصلاحيتها.';
 end if;
 if e.supervisor_auth_id is not null then
   perform naturecare_private.leader_notify(u,'points','جائزة النشاط الشهري',message,null,e.id,null,key);
 else
   insert into naturecare_private.marketer_notices(member_id,kind,title,body) values(e.member_id,'points','جائزة النشاط الشهري',message);
 end if;
end $$;

-- Preserve the exact same start, reveal, rescue, retry and historical-claim gates.
-- Re-check the entry key on every path including claimed entries from a prior month.
do $patch$
declare src text; entry_filter text:='where campaign_id = campaign.id and member_id = member';
begin
 src:=pg_get_functiondef('naturecare_private.monthly_activity_prizes_core(text,uuid,integer)'::regprocedure);
 if strpos(src,'member uuid := naturecare_private.member_id();')=0 or strpos(src,'if member is null then')=0
   or strpos(src,'where e.member_id = member')=0 or strpos(src,entry_filter)=0
   or strpos(src,'monthly_activity_members(campaign_id,member_id,started_at)')=0
   or strpos(src,'values(campaign.id,member,record_at)')=0 or strpos(src,'where o.membership_id = member')=0
   or strpos(src,'hashtext(member::text)')=0 or strpos(src,$a$if campaign.reward_kind='points' then$a$)=0
 then raise exception 'Unexpected monthly activity entry or claim contract'; end if;
 src:=replace(src,'member uuid := naturecare_private.member_id();',
   'member uuid := naturecare_private.member_id();
  seller uuid := case when member is null then naturecare_private.supervisor_storefront_user() end;');
 src:=replace(src,'if member is null then','if member is null and seller is null then');
 src:=replace(src,'where e.member_id = member','where (e.member_id=member or e.supervisor_auth_id=seller)');
 src:=replace(src,entry_filter,'where campaign_id=campaign.id and (member_id=member or supervisor_auth_id=seller)');
 src:=replace(src,'monthly_activity_members(campaign_id,member_id,started_at)',
    'monthly_activity_members(campaign_id,member_id,supervisor_auth_id,started_at)');
 src:=replace(src,'values(campaign.id,member,record_at)','values(campaign.id,member,seller,record_at)');
 src:=replace(src,'where o.membership_id = member',
    'where (o.membership_id=member or (o.seller_auth_id=seller and naturecare_private.supervisor_owns_sale(o,seller)))');
 src:=replace(src,'hashtext(member::text)','hashtext(coalesce(member,seller)::text)');
 src:=replace(src,$a$if campaign.reward_kind='points' then$a$,$a$if campaign.reward_kind='points' and seller is not null then
          perform naturecare_private.supervisor_bonus_points(seller,'monthly',entry.id::text,campaign.reward_points,point_expiry);
          perform naturecare_private.leader_notify(seller,'points','مكافأة النشاط الشهري','أُضيفت نقاط النشاط إلى كشف نقاطكِ.',
            null,entry.id,null,'monthly-reward:'||entry.id);
        elsif campaign.reward_kind='points' then$a$);
 execute src;

 -- Retain the old points-only client contract. Its non-points upgrade guard stays intact.
 src:=pg_get_functiondef('public.marketer_monthly_activity(text,uuid,integer)'::regprocedure);
 if strpos(src,'if naturecare_private.member_id() is null then')=0 then raise exception 'Unexpected monthly compatibility gate'; end if;
 execute replace(src,'if naturecare_private.member_id() is null then',
   'if naturecare_private.member_id() is null and naturecare_private.supervisor_storefront_user() is null then');
end $patch$;
notify pgrst,'reload schema';
