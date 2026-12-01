begin;
-- NatureCare Club fixes from the 1 December 2026 review (docs/agent-handoff.ar.md).
-- 1. Marketers and captains never receive company cost, stock routing or staff identities.
-- 2. The admin can enter the recipient while preparing a claim that has no delivery address.
-- 3. Owner restore repairs club rows instead of failing, and short gift stock returns the gift to the queue.
-- 4. A gift handled by a captain no longer blocks removing that captain.
-- 5. A cancelled or rejected challenge prize can be claimed again.
-- 6. Replaying "returned" is idempotent like "cancel".
-- 7. Ended challenges leave the marketer screen and the admin programme load after their 14-day claim window.
-- 8. Deleting a product collection used by the club gives a clear message.

-- 4. Same rule as 20261201000100_captain_ledger_restore.sql for private captain references.
do $$declare k text;begin
 for k in select conname from pg_constraint where conrelid='naturecare_private.marketer_reward_fulfilment'::regclass and contype='f'
   and confrelid='public.captains'::regclass loop
  execute format('alter table naturecare_private.marketer_reward_fulfilment drop constraint %I',k);
 end loop;
end $$;
alter table naturecare_private.marketer_reward_fulfilment add constraint marketer_reward_fulfilment_captain_id_fkey
 foreign key(captain_id) references public.captains(id) on delete set null;

-- 1. Public projection of a fulfilment row: no cost, routing or staff identities.
create function naturecare_private.club_fulfilment_public(f naturecare_private.marketer_reward_fulfilment) returns jsonb
language sql stable set search_path='' as $$
 select (to_jsonb(f)-'company_cost'-'captain_id'-'warehouse_id')
  ||jsonb_build_object('events',coalesce((select jsonb_agg(e-'actor' order by n) from jsonb_array_elements(f.events) with ordinality x(e,n)),'[]'::jsonb))
$$;

create or replace function public.marketer_programme() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare member uuid:=naturecare_private.member_id();team uuid;doc jsonb;prefs jsonb;days int;net bigint;begin
 if member is null then raise exception 'يتطلب عضوية فعالة';end if;
 doc:=public.marketer_programme_before_club();select team_id into team from public.marketer_memberships where id=member;select level_days into days from public.marketer_programme_settings where id;
 doc:=jsonb_set(doc,'{rewards}',coalesce((select jsonb_agg(x-'company_cost' order by n) from jsonb_array_elements(doc->'rewards') with ordinality t(x,n)),'[]'::jsonb));
 select coalesce(sum(earned) filter(where reversed_at is null),0) into net from naturecare_private.marketer_point_lots where member_id=member and earned_at>=now()-make_interval(days=>days);
 select to_jsonb(p)-'member_id' into prefs from naturecare_private.marketer_club_preferences p where member_id=member;
 return doc||jsonb_build_object('club_schema',1,'level_days',days,'level_points',net,'preferences',coalesce(prefs,jsonb_build_object('target_reward',null,'garden','compact','account_target',false,'expiry_reminders',true,'remind_days',7)),
 'tiers',(select jsonb_agg(t order by t.threshold,t.id) from public.marketer_club_tiers t),'favourites',coalesce((select jsonb_agg(reward_id) from naturecare_private.marketer_reward_favourites where member_id=member),'[]'),
 'expected',coalesce((select sum(i.qty::bigint*c.marketer_points) from public.orders o join public.order_items i on i.order_id=o.id join public.order_item_capital c on c.item_id=i.id where o.membership_id=member and o.status not in('delivered','returned','cancelled')),0),
 'reserved',coalesce((select sum(cost) from naturecare_private.marketer_reward_claims where member_id=member and state='pending'),0),
 'next_expiry',(select min(expires_at) from naturecare_private.marketer_point_lots where member_id=member and remaining>0 and reversed_at is null and expires_at>now()),
 'target',(select (to_jsonb(r)-'company_cost')||jsonb_build_object('available_now',r.active and r.quantity>0 and(r.starts_at is null or r.starts_at<=now()) and(r.ends_at is null or r.ends_at>now())) from public.marketer_rewards r join naturecare_private.marketer_club_preferences p on p.target_reward=r.id where p.member_id=member),
 'claims',coalesce((select jsonb_agg(to_jsonb(c)-'member_id'||(naturecare_private.club_fulfilment_public(f)-'claim_id') order by c.created_at desc) from(select * from naturecare_private.marketer_reward_claims where member_id=member order by created_at desc limit 100)c join naturecare_private.marketer_reward_fulfilment f on f.claim_id=c.id),'[]'),
 'goals',coalesce((select jsonb_agg(to_jsonb(g)||naturecare_private.club_goal_progress(g.id,member)||jsonb_build_object('prize',(select to_jsonb(r)-'company_cost' from public.marketer_rewards r where r.id=g.reward_id),'claim_id',(select claim_id from naturecare_private.marketer_club_goal_awards where member_id=member and goal_id=g.id)) order by g.ends_at) from public.marketer_sales_goals g where g.active and g.starts_at<=now() and g.ends_at>now()-interval '14 days' and(g.team_id is null or g.team_id=team)),'[]'));
end $$;

create or replace function public.captain_club_rewards() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare me uuid:=public.my_captain_id();begin if me is null then raise exception 'غير مسموح';end if;
 return coalesce((select jsonb_agg(naturecare_private.club_fulfilment_public(f)||jsonb_build_object('reward_name',c.reward_name) order by f.updated_at desc) from(select * from naturecare_private.marketer_reward_fulfilment where captain_id=me order by updated_at desc limit 100)f join naturecare_private.marketer_reward_claims c on c.id=f.claim_id),'[]');end $$;

-- 5. Rejecting a challenge prize releases the award so the marketer may claim it again.
create or replace function public.admin_marketer_reward_decision(p_claim uuid,p_accept boolean,p_note text) returns void language plpgsql security definer set search_path='' as $$
declare f naturecare_private.marketer_reward_fulfilment;begin
 if not public.is_admin() then raise exception 'غير مسموح';end if;perform pg_advisory_xact_lock(61374,hashtext((select member_id::text from naturecare_private.marketer_reward_claims where id=p_claim)));
 select * into f from naturecare_private.marketer_reward_fulfilment where claim_id=p_claim for update;
 if f.stage in('preparing','with_captain') or(f.product_id is not null and p_accept) then raise exception 'استخدمي مسار تجهيز وتسليم الجائزة';end if;
 perform public.admin_marketer_reward_decision_before_club(p_claim,p_accept,p_note);update naturecare_private.marketer_reward_fulfilment set stage=case when p_accept then 'fulfilled' else 'rejected' end,revision=revision+1,updated_at=now() where claim_id=p_claim and stage='pending';
 if not p_accept and exists(select 1 from naturecare_private.marketer_reward_claims where id=p_claim and state='rejected') then delete from naturecare_private.marketer_club_goal_awards where claim_id=p_claim;end if;
end $$;

-- 2, 5 and 6. p_recipient lets the admin complete a claim that has no delivery address.
drop function public.club_reward_action(uuid,int,text,uuid,text);
create function public.club_reward_action(p_claim uuid,p_revision int,p_action text,p_captain uuid default null,p_note text default '',p_recipient jsonb default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare c naturecare_private.marketer_reward_claims;f naturecare_private.marketer_reward_fulfilment;admin boolean:=public.is_admin();me uuid:=public.my_captain_id();wh uuid;changed int;begin
 if not admin and me is null then raise exception 'غير مسموح';end if;if length(coalesce(p_note,''))>300 then raise exception 'الملاحظة طويلة';end if;
 select * into c from naturecare_private.marketer_reward_claims where id=p_claim;if not found then raise exception 'طلب الجائزة غير موجود';end if;perform pg_advisory_xact_lock(61374,hashtext(c.member_id::text));
 select * into f from naturecare_private.marketer_reward_fulfilment where claim_id=p_claim for update;if not admin and f.captain_id is distinct from me then raise exception 'طلب الجائزة ليس معك';end if;
 if f.revision is distinct from p_revision then
  if(p_action='deliver' and f.stage='fulfilled') or(p_action in('cancel','returned') and f.stage='rejected') then return case when admin then to_jsonb(f) else naturecare_private.club_fulfilment_public(f) end;end if;
  raise exception 'تغير طلب الجائزة؛ حدّثي البيانات وراجعيه مجدداً';
 end if;
 if c.state<>'pending' then return case when admin then to_jsonb(f) else naturecare_private.club_fulfilment_public(f) end;end if;
 if p_action in('prepare','dispatch','deliver') and exists(select 1 from naturecare_private.marketer_club_goal_awards a join public.marketer_sales_goals g on g.id=a.goal_id where a.claim_id=c.id and((naturecare_private.club_goal_progress(a.goal_id,a.member_id)->>'progress')::bigint<g.target or not(naturecare_private.club_goal_progress(a.goal_id,a.member_id)->>'eligible')::boolean)) then raise exception 'تغير استحقاق جائزة التحدي بعد المرتجعات؛ راجعي الإدارة';end if;
 if p_action='prepare' and admin and f.stage='pending' then
  if p_recipient is not null then
   perform naturecare_private.club_validate_recipient(p_recipient);
   update naturecare_private.marketer_reward_fulfilment set recipient_name=btrim(p_recipient->>'name'),phone=p_recipient->>'phone',address=btrim(p_recipient->>'address') where claim_id=c.id returning * into f;
  end if;
  select warehouse_id into wh from public.captains where id=p_captain and active;if wh is null or btrim(f.address)='' then raise exception 'حددي كابتناً بمستودع وعنوان استلام واضح';end if;
  if f.product_id is not null then perform 1 from public.stock where warehouse_id=wh and product_id=f.product_id for update;
   if coalesce((select qty from public.stock where warehouse_id=wh and product_id=f.product_id),0)-coalesce((select sum(qty) from public.stock_reservations where warehouse_id=wh and product_id=f.product_id),0)<1 then raise exception 'مخزون الجائزة لا يكفي';end if;
   insert into public.stock_reservations(warehouse_id,product_id,qty,club_claim_id) values(wh,f.product_id,1,c.id);end if;
  update naturecare_private.marketer_reward_fulfilment set stage='preparing',captain_id=p_captain,warehouse_id=wh where claim_id=c.id;
 elsif p_action='dispatch' and admin and f.stage='preparing' then update naturecare_private.marketer_reward_fulfilment set stage='with_captain' where claim_id=c.id;
 elsif p_action='deliver' and not admin and f.stage='with_captain' then
  if f.product_id is not null then perform 1 from public.stock where warehouse_id=f.warehouse_id and product_id=f.product_id for update;delete from public.stock_reservations where club_claim_id=c.id;
   update public.stock set qty=qty-1 where warehouse_id=f.warehouse_id and product_id=f.product_id and qty>=1;get diagnostics changed=row_count;if changed<>1 then raise exception 'تعذر مطابقة مخزون الجائزة';end if;
   insert into public.stock_movements(warehouse_id,product_id,qty,kind,note) values(f.warehouse_id,f.product_id,-1,'adjust','تسليم جائزة النادي #'||f.request_no);end if;
  update naturecare_private.marketer_reward_claims set state='fulfilled',decided_at=now(),note=nullif(btrim(p_note),'') where id=c.id;update naturecare_private.marketer_reward_fulfilment set stage='fulfilled' where claim_id=c.id;
 elsif p_action in('cancel','returned') and admin then
  if f.stage='with_captain' and(p_action<>'returned' or length(btrim(p_note))<3) then raise exception 'يلزم إثبات استلام الهدية من الكابتن قبل الإلغاء';end if;
  delete from public.stock_reservations where club_claim_id=c.id;perform public.admin_marketer_reward_decision_before_club(c.id,false,p_note);update naturecare_private.marketer_reward_fulfilment set stage='rejected' where claim_id=c.id;
  delete from naturecare_private.marketer_club_goal_awards where claim_id=c.id;
 else raise exception 'الإجراء غير متاح في حالة الجائزة الحالية';end if;
 update naturecare_private.marketer_reward_fulfilment set revision=revision+1,updated_at=now(),events=events||jsonb_build_array(jsonb_build_object('stage',stage,'at',now(),'actor',public.current_business_auth_id())) where claim_id=c.id returning * into f;
 insert into naturecare_private.marketer_notices(member_id,kind,title,body) values(c.member_id,'points','تحديث جائزتك #'||f.request_no,c.reward_name||' · '||case f.stage when 'preparing' then 'قيد التجهيز' when 'with_captain' then 'مع الكابتن' when 'fulfilled' then 'تم الاستلام' else 'ألغي الاستبدال وفق سياسة النقاط' end);
 if p_action='dispatch' then perform public.notify('captain',f.captain_id,'info','info','هدية للمسوّقة #'||f.request_no,'افتح جوائز المسوّقات لمراجعة التسليم',null);end if;
 return case when admin then to_jsonb(f) else naturecare_private.club_fulfilment_public(f) end;end $$;
revoke all on function public.club_reward_action(uuid,int,text,uuid,text,jsonb) from public,anon;
grant execute on function public.club_reward_action(uuid,int,text,uuid,text,jsonb) to authenticated;

-- 7. Only challenges that are running or still inside their 14-day claim window.
create or replace function public.admin_marketer_programme() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare doc jsonb;begin if not public.is_admin() then raise exception 'غير مسموح';end if;doc:=public.admin_marketer_programme_before_club();return doc||jsonb_build_object('club_schema',1,
 'tiers',(select jsonb_agg(t order by t.id) from public.marketer_club_tiers t),'campaigns',coalesce((select jsonb_agg(c order by c.starts_at desc) from public.marketer_point_campaigns c),'[]'),'collections',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name) from public.product_collections),'[]'),
 'claims',coalesce((select jsonb_agg(to_jsonb(c)||to_jsonb(f)||jsonb_build_object('marketer',m.name,'product',p.name,'captain',cap.name) order by c.created_at desc) from(select * from naturecare_private.marketer_reward_claims order by created_at desc limit 200)c join naturecare_private.marketer_reward_fulfilment f on f.claim_id=c.id join public.marketer_memberships m on m.id=c.member_id left join public.products p on p.id=f.product_id left join public.captains cap on cap.id=f.captain_id),'[]'),
 'goal_results',coalesce((select jsonb_agg(jsonb_build_object('goal_id',g.id,'title',g.title,'member_id',m.id,'marketer',m.name,'target',g.target)||naturecare_private.club_goal_progress(g.id,m.id)) from public.marketer_sales_goals g join public.marketer_memberships m on m.status='approved' and(g.team_id is null or g.team_id=m.team_id) where g.active and g.starts_at<=now() and g.ends_at>now()-interval '14 days'),'[]'),
 'metrics',jsonb_build_object('earned',coalesce((select sum(earned) from naturecare_private.marketer_point_lots where reversed_at is null),0),'available',coalesce((select sum(remaining) from naturecare_private.marketer_point_lots where reversed_at is null and(expires_at is null or expires_at>now())),0),'reserved',coalesce((select sum(cost) from naturecare_private.marketer_reward_claims where state='pending'),0),'redeemed',coalesce((select sum(cost) from naturecare_private.marketer_reward_claims where state='fulfilled'),0),'cost',coalesce((select sum(case when c.kind='cash' then f.cash else f.company_cost end) from naturecare_private.marketer_reward_claims c join naturecare_private.marketer_reward_fulfilment f on f.claim_id=c.id where c.state='fulfilled'),0),'late',coalesce((select count(*) from naturecare_private.marketer_reward_claims where state='pending' and created_at<now()-interval '3 days'),0)));end $$;

-- 8. A collection used by a points campaign or a challenge cannot disappear underneath it.
create function naturecare_private.club_collection_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.marketer_point_campaigns where collection_id=old.id) or exists(select 1 from public.marketer_sales_goals where collection_id=old.id) then
  raise exception 'المجموعة مستخدمة في حملة نقاط أو تحدٍّ للمسوّقات؛ عدّليهما أو احذفيهما أولاً';
 end if;return old;
end $$;
create trigger club_collection_guard before delete on public.product_collections for each row execute function naturecare_private.club_collection_guard();

-- 3. Owner restore. Business tables come back from the snapshot while the club ledger is kept, so rows that point
-- at memberships, products, warehouses, teams or collections newer than the snapshot are repaired here
-- (called with triggers off, before foreign keys are validated).
create function naturecare_private.club_restore_repair() returns void language plpgsql security definer set search_path='' as $$
begin
 delete from naturecare_private.marketer_club_preferences p where not exists(select 1 from public.marketer_memberships m where m.id=p.member_id);
 update naturecare_private.marketer_club_preferences p set target_reward=null where target_reward is not null and not exists(select 1 from public.marketer_rewards r where r.id=p.target_reward);
 delete from naturecare_private.marketer_reward_favourites f where not exists(select 1 from public.marketer_memberships m where m.id=f.member_id) or not exists(select 1 from public.marketer_rewards r where r.id=f.reward_id);
 delete from naturecare_private.marketer_club_notice_keys k where not exists(select 1 from public.marketer_memberships m where m.id=k.member_id);
 -- A campaign must name exactly one product or collection, so one whose target is gone is removed.
 delete from public.marketer_point_campaigns c where(c.product_id is not null and not exists(select 1 from public.products p where p.id=c.product_id))
  or(c.collection_id is not null and not exists(select 1 from public.product_collections x where x.id=c.collection_id));
 update public.marketer_point_campaigns c set team_id=null,active=false where team_id is not null and not exists(select 1 from public.sales_teams t where t.id=c.team_id);
 -- Never widen a challenge silently: clear the missing reference and switch the challenge off for review.
 update public.marketer_sales_goals g set product_id=case when exists(select 1 from public.products p where p.id=g.product_id) then g.product_id end,
  collection_id=case when exists(select 1 from public.product_collections x where x.id=g.collection_id) then g.collection_id end,
  team_id=case when exists(select 1 from public.sales_teams t where t.id=g.team_id) then g.team_id end,active=false
  where(g.product_id is not null and not exists(select 1 from public.products p where p.id=g.product_id))
   or(g.collection_id is not null and not exists(select 1 from public.product_collections x where x.id=g.collection_id))
   or(g.team_id is not null and not exists(select 1 from public.sales_teams t where t.id=g.team_id));
 -- A product reward must name its product (check constraint), so one whose product is gone is kept, switched off,
 -- as a gift record for the claims that reference it.
 update public.marketer_rewards r set kind='gift',product_id=null,active=false,description=left(r.description||' (المنتج غير موجود بعد الاستعادة)',600)
  where product_id is not null and not exists(select 1 from public.products p where p.id=r.product_id);
 -- An open gift whose product, warehouse or captain is gone goes back to the admin queue.
 update naturecare_private.marketer_reward_fulfilment f set
  stage=case when f.stage in('preparing','with_captain') then 'pending' else f.stage end,
  product_id=case when exists(select 1 from public.products p where p.id=f.product_id) then f.product_id end,
  description=case when f.product_id is not null and not exists(select 1 from public.products p where p.id=f.product_id) then left(f.description||' (المنتج غير موجود بعد الاستعادة)',2000) else f.description end,
  warehouse_id=case when f.stage in('preparing','with_captain') then null when exists(select 1 from public.warehouses w where w.id=f.warehouse_id) then f.warehouse_id end,
  captain_id=case when f.stage in('preparing','with_captain') then null when exists(select 1 from public.captains k where k.id=f.captain_id) then f.captain_id end,
  revision=f.revision+case when f.stage in('preparing','with_captain') then 1 else 0 end,
  events=f.events||case when f.stage in('preparing','with_captain') then jsonb_build_array(jsonb_build_object('stage','pending','at',now(),'reason','restore')) else '[]'::jsonb end,
  updated_at=now()
  where(f.product_id is not null and not exists(select 1 from public.products p where p.id=f.product_id))
   or(f.warehouse_id is not null and not exists(select 1 from public.warehouses w where w.id=f.warehouse_id))
   or(f.captain_id is not null and not exists(select 1 from public.captains k where k.id=f.captain_id));
 -- Only open gifts keep a stock hold.
 delete from public.stock_reservations r where r.club_claim_id is not null and not exists(select 1 from naturecare_private.marketer_reward_fulfilment f
  where f.claim_id=r.club_claim_id and f.stage in('preparing','with_captain') and f.warehouse_id=r.warehouse_id and f.product_id=r.product_id);
end $$;

-- 3. Rebuild gift holds after a restore. A gift whose stock is no longer there returns to the queue instead of
-- aborting the whole restore, and the admin is told.
create or replace function naturecare_private.club_rebuild_reservations() returns void language plpgsql security definer set search_path='' as $$
declare f record;available bigint;begin
 delete from public.stock_reservations where club_claim_id is not null;
 for f in select * from naturecare_private.marketer_reward_fulfilment where stage in ('preparing','with_captain') order by warehouse_id,product_id,claim_id loop
  if f.warehouse_id is null or not exists(select 1 from public.warehouses w where w.id=f.warehouse_id) then available:=0;
  elsif f.product_id is null then continue;
  else
   perform 1 from public.stock where warehouse_id=f.warehouse_id and product_id=f.product_id for update;
   select coalesce((select qty from public.stock where warehouse_id=f.warehouse_id and product_id=f.product_id),0)-coalesce((select sum(qty) from public.stock_reservations where warehouse_id=f.warehouse_id and product_id=f.product_id),0) into available;
  end if;
  if available<1 then
   update naturecare_private.marketer_reward_fulfilment set stage='pending',warehouse_id=null,captain_id=null,revision=revision+1,updated_at=now(),
    events=events||jsonb_build_array(jsonb_build_object('stage','pending','at',now(),'reason','restore_stock')) where claim_id=f.claim_id;
   perform public.notify('admin',null,'info','warn','جائزة أعيدت إلى الانتظار #'||f.request_no,'بعد الاستعادة لم يعد مخزون الجائزة أو مستودعها متاحاً. أعيدي تجهيزها من جوائز المسوّقات.',null);
  else
   insert into public.stock_reservations(warehouse_id,product_id,qty,club_claim_id) values(f.warehouse_id,f.product_id,1,f.claim_id);
  end if;
 end loop;
end $$;

do $$declare r record;begin for r in select oid::regprocedure as signature from pg_proc where pronamespace='naturecare_private'::regnamespace and proname like 'club_%' loop execute format('revoke all on function %s from public,anon,authenticated',r.signature);end loop;end $$;
notify pgrst,'reload schema';
commit;
