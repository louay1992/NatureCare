-- Existing order updates reach a marketer's push target directly. For supervisor
-- sales the persistent leader inbox also drives the role-specific private push.
-- The event producers already perform their idempotency checks before notifying.
create function naturecare_private.seller_order_update(p_order uuid,p_body text) returns void
language plpgsql security definer set search_path='' as $$
declare o public.orders;
begin
 select * into o from public.orders where id=p_order;
 if o.membership_id is not null then
   perform naturecare_private.push_marketer_order(p_order,p_body);
 elsif naturecare_private.supervisor_owns_sale(o,o.seller_auth_id) then
   perform naturecare_private.leader_notify(o.seller_auth_id,'order','طلب '||o.order_no,p_body,
     o.origin_team_id,null,o.id,null);
 end if;
end $$;
revoke all on function naturecare_private.seller_order_update(uuid,text) from public,anon,authenticated,service_role;

do $patch$
declare f regprocedure; src text;
begin
 foreach f in array array[
    'public.captain_edit_order(uuid,jsonb,text,boolean)'::regprocedure,
    'naturecare_private.captain_edit_order_before_gifts(uuid,jsonb,text)'::regprocedure,
    'naturecare_private.decide_order_edit(uuid,boolean,jsonb,text,boolean,text)'::regprocedure,
    'naturecare_private.supply_claim_on_hold()'::regprocedure
 ] loop
   src:=pg_get_functiondef(f);
   if strpos(src,'naturecare_private.push_marketer_order(')=0 then raise exception 'Unexpected order alert in %',f; end if;
   if f='naturecare_private.captain_edit_order_before_gifts(uuid,jsonb,text)'::regprocedure then
     -- A pending addition was already announced once by the pricing request trigger.
     if strpos(src,$a$if o.order_source='marketer_app' then$a$)=0 then raise exception 'Unexpected pricing alert'; end if;
     src:=replace(src,$a$if o.order_source='marketer_app' then$a$,
       $a$if o.order_source='marketer_app' and (request is null or o.membership_id is not null) then$a$);
   end if;
   execute replace(src,'naturecare_private.push_marketer_order(','naturecare_private.seller_order_update(');
 end loop;

 src:=pg_get_functiondef('naturecare_private.tell_marketer_payment(public.orders,text)'::regprocedure);
 if strpos(src,'if o.membership_id is null then return; end if;')=0 then raise exception 'Unexpected payment alert'; end if;
 execute replace(src,'if o.membership_id is null then return; end if;',
   'if o.membership_id is null then perform naturecare_private.seller_order_update(o.id,p_body); return; end if;');

 src:=pg_get_functiondef('naturecare_private.postpone_notice_marketer()'::regprocedure);
 if strpos(src,'if o.membership_id is null then return null; end if;')=0
   or strpos(src,'insert into naturecare_private.marketer_notices')=0 then raise exception 'Unexpected reschedule alert'; end if;
 src:=replace(src,'if o.membership_id is null then return null; end if;',
    $a$if o.membership_id is null and o.seller_role is distinct from 'supervisor' then return null; end if;$a$);
 execute replace(src,'insert into naturecare_private.marketer_notices',
    'if o.membership_id is null then perform naturecare_private.seller_order_update(o.id,body); return null; end if;
 insert into naturecare_private.marketer_notices');

 src:=pg_get_functiondef('naturecare_private.refresh_stock_holds(uuid,uuid[])'::regprocedure);
 if strpos(src,'if ord.membership_id is not null then')=0 then raise exception 'Unexpected stock alert'; end if;
 execute replace(src,'if ord.membership_id is not null then',
   $a$if ord.membership_id is null then
        perform naturecare_private.seller_order_update(ord.id,'اكتمل مخزون طلبك، وسيتابعه الكابتن للتوصيل.');
      else$a$);
end $patch$;
