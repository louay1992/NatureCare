begin;
set local lock_timeout = '5s';
-- A physical reward follows the same province/area coverage as an ordinary delivery. The company pays its wage.
alter table naturecare_private.marketer_reward_fulfilment
 add column province_id uuid references public.delivery_provinces(id),
 add column area_id uuid references public.delivery_areas(id),
 add column recipient_note text not null default '' check(length(recipient_note)<=500),
 add column delivery_fee numeric(14,2) not null default 0 check(delivery_fee>=0),
 add column delivery_currency text not null default '';
create table naturecare_private.reward_delivery_payments(
 claim_id uuid primary key references naturecare_private.marketer_reward_claims(id),
 captain_id uuid not null references public.captains(id),
 amount numeric(14,2) not null check(amount>0),
 currency text not null,
 created_at timestamptz not null default clock_timestamp()
);
alter table naturecare_private.reward_delivery_payments enable row level security;
revoke all on naturecare_private.reward_delivery_payments from public,anon,authenticated;
alter table naturecare_private.custody_entries add column reward_claim_id uuid references naturecare_private.marketer_reward_claims(id);
create unique index custody_reward_delivery_once on naturecare_private.custody_entries(reward_claim_id) where kind='reward_delivery_fee';
do $$declare r record;expr text;begin
 for r in select conname,pg_get_constraintdef(oid) def from pg_constraint where conrelid='naturecare_private.custody_entries'::regclass and contype='c' and pg_get_constraintdef(oid) like '%kind%' loop
  expr:=regexp_replace(r.def,'^CHECK \((.*)\)$','\1');
  execute format('alter table naturecare_private.custody_entries drop constraint %I',r.conname);
  execute format('alter table naturecare_private.custody_entries add constraint %I check ((%s) or kind=''reward_delivery_fee'')',r.conname,expr);
 end loop;
end $$;
alter function naturecare_private.custody_title(text) rename to custody_title_before_reward_delivery;
create function naturecare_private.custody_title(p_kind text) returns text language sql immutable set search_path='' as $$
 select case when p_kind='reward_delivery_fee' then 'أجرة توصيل جائزة' else naturecare_private.custody_title_before_reward_delivery(p_kind) end
$$;
revoke all on function naturecare_private.custody_title(text),naturecare_private.custody_title_before_reward_delivery(text) from public,anon,authenticated;

create function public.marketer_reward_delivery_context() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if naturecare_private.member_id() is null then raise exception 'يتطلب عضوية فعالة';end if;
 return jsonb_build_object('provinces',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name) order by p.name) from public.delivery_provinces p where p.active),'[]'),
 'areas',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'province_id',a.province_id,'name',a.name) order by a.name)
 from public.delivery_areas a join public.delivery_provinces p on p.id=a.province_id and p.active
 join public.captains c on c.id=a.captain_id and c.active join public.warehouses w on w.id=c.warehouse_id
 where a.active and a.fulfillment_mode='delivery'),'[]'));
end $$;
revoke all on function public.marketer_reward_delivery_context() from public,anon;
grant execute on function public.marketer_reward_delivery_context() to authenticated;

create function naturecare_private.route_reward_delivery(p_claim uuid,p_recipient jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare f naturecare_private.marketer_reward_fulfilment;a public.delivery_areas;cap public.captains;province uuid;region uuid;begin
 if exists(select 1 from naturecare_private.marketer_reward_claims c where c.id=p_claim and c.member_id is distinct from naturecare_private.member_id()) then raise exception 'مرجع استبدال غير صالح';end if;
 select * into f from naturecare_private.marketer_reward_fulfilment where claim_id=p_claim for update;
 -- A retry never changes an accepted destination, fee or captain. Non-product gifts retain administrative fulfilment.
 if f.product_id is null or f.stage<>'pending' then return;end if;
 province:=nullif(p_recipient->>'province_id','')::uuid;region:=nullif(p_recipient->>'area_id','')::uuid;
 if province is null or region is null then raise exception 'اختاري المحافظة والمنطقة لاستلام المنتج';end if;
 if length(coalesce(p_recipient->>'note',''))>500 then raise exception 'ملاحظة الطلب طويلة';end if;
 perform naturecare_private.club_validate_recipient(p_recipient);
 select a1.* into a from public.delivery_areas a1 join public.delivery_provinces p on p.id=a1.province_id and p.active
 where a1.id=region and a1.province_id=province and a1.active and a1.fulfillment_mode='delivery' for share of a1;
 if a.id is null then raise exception 'المنطقة غير متاحة لتوصيل الجائزة';end if;
 select c.* into cap from public.captains c join public.warehouses w on w.id=c.warehouse_id where c.id=a.captain_id and c.active for share of c;
 if cap.id is null then raise exception 'لم يحدد كابتن فعال للمنطقة؛ اختاري منطقة أخرى أو راجعي الإدارة';end if;
 perform 1 from public.stock where warehouse_id=cap.warehouse_id and product_id=f.product_id for update;
 if coalesce((select qty from public.stock where warehouse_id=cap.warehouse_id and product_id=f.product_id),0)
  -coalesce((select sum(qty) from public.stock_reservations where warehouse_id=cap.warehouse_id and product_id=f.product_id),0)<1 then raise exception 'منتج الجائزة غير متوفر في مستودع المنطقة';end if;
 insert into public.stock_reservations(warehouse_id,product_id,qty,club_claim_id) values(cap.warehouse_id,f.product_id,1,p_claim);
 update naturecare_private.marketer_reward_fulfilment set province_id=province,area_id=region,recipient_note=btrim(coalesce(p_recipient->>'note','')),
  delivery_fee=a.delivery_fee,delivery_currency=naturecare_private.currency_label(),captain_id=cap.id,warehouse_id=cap.warehouse_id,stage='with_captain',revision=revision+1,updated_at=now(),
  events=events||jsonb_build_array(jsonb_build_object('stage','with_captain','at',now())) where claim_id=p_claim;
 perform public.notify('captain',cap.id,'info','info','طلب توصيل جائزة #'||f.request_no,
  'المستلمة: '||f.recipient_name||E'\nالعنوان: '||f.address||E'\nالتحصيل صفر. أجرتك '||a.delivery_fee||' تخصم من المستحق للشركة عند تأكيد التسليم. افتح NatureCare Plus ← الجوائز.',null);
end $$;
revoke all on function naturecare_private.route_reward_delivery(uuid,jsonb) from public,anon,authenticated;

alter function public.marketer_club_redeem(uuid,uuid,int,jsonb) rename to marketer_club_redeem_before_delivery;
alter function public.marketer_club_redeem_before_delivery(uuid,uuid,int,jsonb) set schema naturecare_private;
revoke all on function naturecare_private.marketer_club_redeem_before_delivery(uuid,uuid,int,jsonb) from public,anon,authenticated;
-- Older direct-redemption clients must complete the recipient form before a new physical-product claim.
alter function public.marketer_redeem(uuid,uuid,integer) rename to marketer_redeem_before_delivery;
alter function public.marketer_redeem_before_delivery(uuid,uuid,integer) set schema naturecare_private;
revoke all on function naturecare_private.marketer_redeem_before_delivery(uuid,uuid,integer) from public,anon,authenticated;
create function public.marketer_redeem(p_claim uuid,p_reward uuid,p_expected integer) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.marketer_rewards where id=p_reward and kind='product')
 and not exists(select 1 from naturecare_private.marketer_reward_claims where id=p_claim) then raise exception 'أكملي بيانات استلام المنتج من متجر النقاط';end if;
 return naturecare_private.marketer_redeem_before_delivery(p_claim,p_reward,p_expected);
end $$;
revoke all on function public.marketer_redeem(uuid,uuid,integer) from public,anon;
grant execute on function public.marketer_redeem(uuid,uuid,integer) to authenticated;
-- The recipient-aware implementation calls the private points deduction entry, retaining its original validation.
do $$declare d text;n text;begin
 d:=pg_get_functiondef('naturecare_private.marketer_club_redeem_before_delivery(uuid,uuid,int,jsonb)'::regprocedure);
 n:=replace(d,'public.marketer_redeem(', 'naturecare_private.marketer_redeem_before_delivery(');
 if n=d then raise exception 'recipient redemption call not found';end if;
 execute n;
end $$;
create function public.marketer_club_redeem(p_claim uuid,p_reward uuid,p_expected int,p_recipient jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare existed boolean;begin
 if exists(select 1 from naturecare_private.marketer_reward_claims where id=p_claim and member_id is distinct from naturecare_private.member_id()) then raise exception 'مرجع استبدال غير صالح';end if;
 existed:=exists(select 1 from naturecare_private.marketer_reward_claims where id=p_claim);
 perform naturecare_private.marketer_club_redeem_before_delivery(p_claim,p_reward,p_expected,p_recipient);
 if not existed then perform naturecare_private.route_reward_delivery(p_claim,p_recipient);end if;
 return public.marketer_programme();
end $$;
alter function public.marketer_claim_goal(uuid,uuid,jsonb) rename to marketer_claim_goal_before_delivery;
alter function public.marketer_claim_goal_before_delivery(uuid,uuid,jsonb) set schema naturecare_private;
revoke all on function naturecare_private.marketer_claim_goal_before_delivery(uuid,uuid,jsonb) from public,anon,authenticated;
create function public.marketer_claim_goal(p_claim uuid,p_goal uuid,p_recipient jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare existed boolean;begin
 if exists(select 1 from naturecare_private.marketer_reward_claims where id=p_claim and member_id is distinct from naturecare_private.member_id()) then raise exception 'مرجع استبدال غير صالح';end if;
 existed:=exists(select 1 from naturecare_private.marketer_reward_claims where id=p_claim);
 perform naturecare_private.marketer_claim_goal_before_delivery(p_claim,p_goal,p_recipient);
 if not existed then perform naturecare_private.route_reward_delivery(p_claim,p_recipient);end if;
 return public.marketer_programme();
end $$;
revoke all on function public.marketer_club_redeem(uuid,uuid,int,jsonb),public.marketer_claim_goal(uuid,uuid,jsonb) from public,anon;
grant execute on function public.marketer_club_redeem(uuid,uuid,int,jsonb),public.marketer_claim_goal(uuid,uuid,jsonb) to authenticated;

-- Runs inside the original delivery transaction, after stock is decremented. Retrying deliver produces no transition.
create function naturecare_private.reward_delivery_settle() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.stage<>'fulfilled' and new.stage='fulfilled' and new.delivery_currency<>'' and new.delivery_fee>0 then
  insert into naturecare_private.reward_delivery_payments(claim_id,captain_id,amount,currency) values(new.claim_id,new.captain_id,new.delivery_fee,new.delivery_currency);
  insert into naturecare_private.custody_entries(captain_id,at,kind,amount,currency,reward_claim_id,note)
  values(new.captain_id,clock_timestamp(),'reward_delivery_fee',-new.delivery_fee,new.delivery_currency,new.claim_id,'أجرة توصيل جائزة #'||new.request_no||'؛ التحصيل من المستلمة صفر');
 end if;
 return null;
end $$;
create trigger reward_delivery_settle after update of stage on naturecare_private.marketer_reward_fulfilment for each row execute function naturecare_private.reward_delivery_settle();
revoke all on function naturecare_private.reward_delivery_settle() from public,anon,authenticated;

create or replace function naturecare_private.club_fulfilment_public(f naturecare_private.marketer_reward_fulfilment) returns jsonb
language sql stable set search_path='' as $$
 select (to_jsonb(f)-'company_cost'-'captain_id'-'warehouse_id')||jsonb_build_object(
 'currency',coalesce(nullif(f.delivery_currency,''),naturecare_private.currency_label()),
 'province',(select name from public.delivery_provinces where id=f.province_id),'area',(select name from public.delivery_areas where id=f.area_id),
 'events',coalesce((select jsonb_agg(e-'actor' order by n) from jsonb_array_elements(f.events) with ordinality x(e,n)),'[]'::jsonb))
$$;
-- Programme/claims survive a public-business restore. Optional destination rows can be newer than that snapshot.
-- Keep the immutable recipient, assigned captain, stock hold and funded wage; only clear dangling display/routing FKs.
alter function naturecare_private.club_restore_repair() rename to club_restore_repair_before_reward_delivery;
create function naturecare_private.club_restore_repair() returns void language plpgsql security definer set search_path='' as $$
begin
 perform naturecare_private.club_restore_repair_before_reward_delivery();
 update naturecare_private.marketer_reward_fulfilment f set
  province_id=case when exists(select 1 from public.delivery_provinces p where p.id=f.province_id) then f.province_id end,
  area_id=case when exists(select 1 from public.delivery_areas a where a.id=f.area_id) then f.area_id end
 where(f.province_id is not null and not exists(select 1 from public.delivery_provinces p where p.id=f.province_id))
  or(f.area_id is not null and not exists(select 1 from public.delivery_areas a where a.id=f.area_id));
end $$;
revoke all on function naturecare_private.club_restore_repair(),naturecare_private.club_restore_repair_before_reward_delivery() from public,anon,authenticated;

notify pgrst,'reload schema';
commit;
