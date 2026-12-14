-- The shared order screens keep the existing RPC names. Membership is still the marketer's
-- identifier. A supervisor must independently qualify as a seller and own the sale itself.
-- Team visibility alone never grants access to customers, receipts or order mutations.
-- Keep projections and cursor ordering shared with the marketer, including the latest offer,
-- rewards, returns, checkout and duplicate-order fields. Fail before applying an unexpected body.
do $patch$
declare f regprocedure; src text; old_filter text;
begin
 foreach f in array array[
   'public.marketer_order_history(timestamptz,uuid)'::regprocedure,
   'public.commerce_my_orders()'::regprocedure,
   'public.marketer_live_orders()'::regprocedure,
   'public.marketer_order_stock_holds()'::regprocedure,
   -- A console that already installed the batched order readers also needs
   -- this ownership check on the page cursor and on each visible card.
   to_regprocedure('public.marketer_order_window(timestamptz,uuid)'),
   to_regprocedure('public.marketer_card_followups(uuid[])')
 ] loop
   continue when f is null;
   src:=pg_get_functiondef(f);
   old_filter:=case when strpos(src,'o.membership_id=member')>0 then 'o.membership_id=member' else 'o.membership_id = member' end;
   if strpos(src,old_filter)=0 or strpos(src,'if member is null then')=0
      or strpos(src,'naturecare_private.member_id();')=0 then raise exception 'Unexpected owner filter in %',f; end if;
   src:=replace(src,'naturecare_private.member_id();',
     'naturecare_private.member_id(); own_seller uuid := case when member is null then naturecare_private.supervisor_storefront_user() end;');
   src:=replace(src,'if member is null then','if member is null and own_seller is null then');
   -- Keep the two indexed keys explicit, so the query can skip other sellers before checking the origin team.
   src:=replace(src,old_filter,
     '(o.membership_id=member or (o.seller_auth_id=own_seller and naturecare_private.supervisor_owns_sale(o,own_seller)))');
   if f='public.marketer_order_history(timestamptz,uuid)'::regprocedure then
     if strpos(src,$a$x.role='marketer'$a$)=0 then raise exception 'Unexpected returns projection'; end if;
     -- The paged history projection does not require the seller_role field.
     -- A non-null own_seller selects only personal sales by the guard above.
     src:=replace(src,$a$x.role='marketer'$a$,
       $a$x.role=case when own_seller is not null then 'supervisor_sale' else 'marketer' end$a$);
   end if;
   execute src;
 end loop;

 foreach f in array array[
   'public.commerce_my_order_events(uuid)'::regprocedure,
   'public.marketer_repeat_order(uuid)'::regprocedure,
   'public.marketer_confirm_customer(uuid,uuid)'::regprocedure,
   'public.marketer_order_followup(uuid)'::regprocedure,
   'public.marketer_order_revisions(uuid)'::regprocedure
 ] loop
   src:=pg_get_functiondef(f);
   old_filter:=case when strpos(src,'membership_id=member')>0 then 'membership_id=member' else 'membership_id = member' end;
   if strpos(src,old_filter)=0 or strpos(src,'if member is null')=0 or strpos(src,'from public.orders where id')=0
      then raise exception 'Unexpected owner filter in %',f; end if;
   src:=replace(src,'if member is null','if (member is null and naturecare_private.supervisor_storefront_user() is null)');
   src:=replace(src,'from public.orders where id','from public.orders owned where id');
   src:=replace(src,old_filter,
     '(owned.membership_id=member or naturecare_private.supervisor_owns_sale(owned,naturecare_private.supervisor_storefront_user()))');
   if f='public.commerce_my_order_events(uuid)'::regprocedure then
     src:=replace(src,$a$when e.note like 'عدّلت المسوّقة الطلب%'$a$,
       $a$when e.note like 'عدّلت المسوّقة الطلب%' or e.note like 'عدّلت المشرفة الطلب%'$a$);
   elsif f='public.marketer_confirm_customer(uuid,uuid)'::regprocedure then
     src:=replace(src,'تواصل المسوّقة',$a$تواصل '||case when o.seller_role='supervisor' then 'المشرفة' else 'المسوّقة' end||'$a$);
   end if;
   execute src;
 end loop;
end $patch$;

-- Both mutating RPCs already validate the status and hold the row lock in marketer_open_order.
-- In particular, two NULL membership IDs never identify the same person. Re-check ownership
-- before returning a stored reply (which can include a customer name or address) as well.
do $patch$
declare f regprocedure; src text;
begin
 f:='naturecare_private.marketer_open_order(uuid,text,uuid)'::regprocedure;
 src:=pg_get_functiondef(f);
 if strpos(src,'o.membership_id is distinct from p_member')=0 then raise exception 'Unexpected open order gate'; end if;
 execute replace(src,'o.membership_id is distinct from p_member',
   '(case when p_member is not null then o.membership_id is distinct from p_member
    else not naturecare_private.supervisor_owns_sale(o,naturecare_private.supervisor_storefront_user()) end)');
 foreach f in array array['public.marketer_edit_order(uuid,uuid,text,jsonb,jsonb)'::regprocedure,
                          'public.marketer_cancel_order(uuid,uuid,text,text)'::regprocedure] loop
   src:=pg_get_functiondef(f);
   if strpos(src,'member is null or actor is null')=0 or strpos(src,'return previous.result;')=0
     or strpos(src,'naturecare_private.marketer_open_order(p_order, p_expected_status, member)')=0
     then raise exception 'Unexpected edit or cancel gate in %',f; end if;
   src:=replace(src,'member is null or actor is null',
     'actor is null or (member is null and naturecare_private.supervisor_storefront_user() is null)');
   src:=replace(src,'return previous.result;', $a$
    if not exists(select 1 from public.orders owned where owned.id=previous.order_id and
      (owned.membership_id=member or naturecare_private.supervisor_owns_sale(owned,naturecare_private.supervisor_storefront_user())))
    then raise exception 'الطلب غير متاح'; end if;
    return previous.result;$a$);
   -- The historical client event key remains 'marketer_cancel'. Attribute the
   -- visible audit messages and captain alerts to the actual seller.
   src:=replace(src,'المسوّقة',$a$'||case when o.seller_role='supervisor' then 'المشرفة' else 'المسوّقة' end||'$a$);
   execute src;
 end loop;
end $patch$;

-- The status carousel and live tracking service take the profit from the seller's own ledger
-- role. No customer information is added to the snapshot. The service passes the target user.
do $patch$
declare src text:=pg_get_functiondef('naturecare_private.marketer_tracking_snapshot(uuid,uuid)'::regprocedure);
begin
 if strpos(src,'join public.marketer_memberships m on m.id = o.membership_id')=0
 or strpos(src,'t.id = m.team_id')=0 or strpos(src,'and s.membership_id = m.id')=0
 or strpos(src,$a$l.role = 'marketer'$a$)=0 or strpos(src,$a$m.auth_user_id = p_user and m.status = 'approved'$a$)=0
 or strpos(src,$a$l.kind in ('order_profit','order_return')$a$)=0 then raise exception 'Unexpected tracking snapshot'; end if;
 src:=replace(src,'join public.marketer_memberships m on m.id = o.membership_id',
              'left join public.marketer_memberships m on m.id = o.membership_id');
 src:=replace(src,'t.id = m.team_id','t.id = coalesce(m.team_id,o.origin_team_id)');
 src:=replace(src,'and s.membership_id = m.id',$a$and (s.membership_id = m.id or
    (o.seller_role='supervisor' and s.seller_role='supervisor' and s.seller_auth_id=p_user))$a$);
 src:=replace(src,$a$l.role = 'marketer'$a$,
              $a$l.role = case when o.seller_role='supervisor' then 'supervisor_sale' else 'marketer' end$a$);
 src:=replace(src,$a$l.kind in ('order_profit','order_return')$a$,
              $a$(l.kind in ('order_profit','order_return') or (o.seller_role='supervisor' and l.kind='exchange_profit'))$a$);
 src:=replace(src,$a$m.auth_user_id = p_user and m.status = 'approved'$a$,
              $a$((m.auth_user_id = p_user and m.status = 'approved') or (naturecare_private.supervisor_storefront_enabled(p_user)
                 and naturecare_private.supervisor_owns_sale(o,p_user)))$a$);
 execute src;
end $patch$;

-- Preserve the existing read-only receipt scope for sellers. A supervisor does not upload
-- shipping receipts, and can never read a receipt from one of her marketers' orders.
do $patch$
declare f regprocedure; src text;
  owner_filter text:='exists(select 1 from public.marketer_memberships m where m.id = o.membership_id and m.auth_user_id = auth.uid())';
begin
 foreach f in array array['public.marketer_shipping_notice(uuid)'::regprocedure,
                          'naturecare_private.shipping_receipt_member(uuid,boolean)'::regprocedure] loop
   src:=pg_get_functiondef(f);
   if strpos(src,owner_filter)=0 then raise exception 'Unexpected receipt filter in %',f; end if;
   execute replace(src,owner_filter,
    '('||owner_filter||' or naturecare_private.supervisor_owns_sale(o,naturecare_private.supervisor_storefront_user()))');
 end loop;
end $patch$;

create or replace function public.marketer_shipping_orders() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('order_id', o.id, 'stage', o.shipping_stage, 'company', c.name, 'waybill_no', o.waybill_no,
      'has_notice', exists(select 1 from naturecare_private.shipping_receipts r where r.order_id = o.id and r.confirmed_at is not null),
      'update_pending', o.receipt_update_pending, 'returned_unclaimed', o.shipping_stage = 'return_received', 'reassigned', o.shipping_stage = 'reassigned')
    order by o.created_at desc), '[]'::jsonb)
  from (select s.* from public.orders s where s.fulfillment_type='shipping'
      and (s.membership_id in (select m.id from public.marketer_memberships m where m.auth_user_id=auth.uid()) or
           (s.seller_auth_id=(select naturecare_private.supervisor_storefront_user()) and naturecare_private.supervisor_owns_sale(s,auth.uid())))
      order by s.created_at desc limit 300) o
  join public.shipping_companies c on c.id = o.shipping_company_id
$$;

-- Reuse the contact task on a missed call. Store personal activity in the supervisor's
-- existing inbox. Event IDs are independent of membership IDs and of the team action feed.
do $patch$
declare src text:=pg_get_functiondef('naturecare_private.marketer_log_order_change()'::regprocedure);
begin
 if strpos(src,'if new.membership_id is null then return null; end if;')=0 or strpos(src,'if label is not null then')=0
 then raise exception 'Unexpected order activity contract'; end if;
 src:=replace(src,'if new.membership_id is null then return null; end if;',
   $a$if new.membership_id is null and new.seller_role is distinct from 'supervisor' then return null; end if;$a$);
 src:=replace(src,'if label is not null then',$a$if label is not null and new.seller_role='supervisor' then
    perform naturecare_private.leader_notify(new.seller_auth_id,'order','طلب '||new.order_no,label,
      new.origin_team_id,null,new.id,'own-sale:'||new.id||':'||new.tracking_revision);
  elsif label is not null then$a$);
 execute src;
end $patch$;
insert into naturecare_private.marketer_followups(order_id,opened_at)
select o.id,coalesce(o.status_at,o.created_at) from public.orders o
where o.seller_role='supervisor' and o.status='no_answer' and o.order_source='marketer_app'
and not exists (select from naturecare_private.marketer_followups f where f.order_id=o.id)
on conflict do nothing;

notify pgrst,'reload schema';
