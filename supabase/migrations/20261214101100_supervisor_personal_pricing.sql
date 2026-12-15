-- A captain can add a product to a personal sale. Bind the pricing request to one
-- seller, preserving the existing membership FK for all prior requests.
alter table naturecare_private.order_edit_requests
 alter column membership_id drop not null,
 add column supervisor_auth_id uuid references auth.users(id),
 add constraint edit_request_one_seller check (num_nonnulls(membership_id,supervisor_auth_id)=1);
create index order_edit_requests_supervisor on naturecare_private.order_edit_requests(supervisor_auth_id,status,created_at desc)
 where supervisor_auth_id is not null;

-- For an existing order the seller and team come exclusively from its locked header.
-- Never use the captain's account, the admin's team or the supervisor's new primary team.
-- This private helper scopes the existing quote engine's context to this single quote.
create function naturecare_private.price_existing_sale(o public.orders, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare previous text:=current_setting('naturecare.seller',true); q jsonb;
begin
 if o.membership_id is not null then
   return naturecare_private.quote_order(o.membership_id,o.province_id,o.area_id,p_items);
 end if;
 if not naturecare_private.supervisor_owns_sale(o,o.seller_auth_id) then raise exception 'الطلب غير متاح'; end if;
 perform set_config('naturecare.seller',jsonb_build_object('role','supervisor','auth',o.seller_auth_id,'team',o.origin_team_id)::text,true);
 q:=naturecare_private.quote_order(null,o.province_id,o.area_id,p_items);
 perform set_config('naturecare.seller',coalesce(previous,''),true);
 return q;
end $$;
revoke all on function naturecare_private.price_existing_sale(public.orders,jsonb) from public, anon, authenticated;

create or replace function naturecare_private.order_product_terms(o public.orders,p_product uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare q jsonb; line jsonb; saved numeric; maximum numeric;
begin
 begin
  q:=naturecare_private.price_existing_sale(o,jsonb_build_array(jsonb_build_object('product_id',p_product,'qty',1,'profit',0,'free_offer',false)));
 exception when others then return null;
 end;
 line:=q->'items'->0;
 maximum:=trunc((line->>'price')::numeric*(line->>'profit_cap')::numeric/100,2);
 if o.seller_role='supervisor' then
   select amount into saved from naturecare_private.supervisor_saved_profits where user_id=o.seller_auth_id and product_id=p_product;
 else
   select amount into saved from naturecare_private.marketer_saved_profits where membership_id=o.membership_id and product_id=p_product;
 end if;
 return line||jsonb_build_object('max_profit',maximum,'saved_profit',case when saved<=maximum then saved else null end);
end $$;

-- Keep the existing line, offer, stock and reservation logic for both kinds of seller.
do $patch$
declare src text; quote_prefix text:='naturecare_private.quote_order(o.membership_id,o.province_id,o.area_id,';
  insert_args text:='(order_id,captain_id,membership_id,items,note) values(p_order,me,o.membership_id,pending,n)';
begin
 src:=pg_get_functiondef('naturecare_private.captain_edit_order_before_gifts(uuid,jsonb,text)'::regprocedure);
 if strpos(src,quote_prefix)=0 or strpos(src,insert_args)=0 then raise exception 'Unexpected captain pricing contract'; end if;
 src:=replace(src,quote_prefix,'naturecare_private.price_existing_sale(o,');
 src:=replace(src,insert_args,$a$(order_id,captain_id,membership_id,supervisor_auth_id,items,note)
   values(p_order,me,o.membership_id,case when o.seller_role='supervisor' then o.seller_auth_id end,pending,n)$a$);
 src:=replace(src,'؛ بانتظار تسعير المسوّقة:', '؛ بانتظار التسعير:');
 execute src;

 src:=pg_get_functiondef('naturecare_private.decide_order_edit(uuid,boolean,jsonb,text,boolean,text)'::regprocedure);
 if strpos(src,quote_prefix)=0 or strpos(src,'if coalesce(p_remember,false) then')=0
   or strpos(src,$a$if r.status<>'pending'$a$)=0 then raise exception 'Unexpected pricing decision contract'; end if;
 src:=replace(src,quote_prefix,'naturecare_private.price_existing_sale(o,');
 src:=replace(src,$a$if r.status<>'pending'$a$,$a$
 if r.membership_id is distinct from o.membership_id or r.supervisor_auth_id is distinct from
   (case when o.seller_role='supervisor' then o.seller_auth_id end) then raise exception 'تغيّرت صاحبة الطلب'; end if;
 if o.seller_role='supervisor' then who:=case when p_by='admin' then 'الإدارة نيابة عن المشرفة' else 'المشرفة' end; end if;
 if r.status<>'pending'$a$);
 src:=replace(src,'if coalesce(p_remember,false) then',$a$if coalesce(p_remember,false) and o.seller_role='supervisor' then
   insert into naturecare_private.supervisor_saved_profits(user_id,product_id,amount)
    values(o.seller_auth_id,(quoted->>'product_id')::uuid,(quoted->>'profit')::numeric)
    on conflict (user_id,product_id) do update set amount=excluded.amount;
  elsif coalesce(p_remember,false) then$a$);
 execute src;
end $patch$;

create or replace function public.marketer_order_edit_requests() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare member uuid:=naturecare_private.member_id(); seller uuid:=naturecare_private.supervisor_storefront_user();
begin
 if member is null and seller is null then raise exception 'يتطلب عضوية فعالة'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'order_id',r.order_id,'order_no',o.order_no,'customer_name',o.customer_name,
  'status',r.status,'items',r.items,'note',r.note,'captain',c.name,'created_at',r.created_at,'decided_at',r.decided_at) order by r.created_at desc)
  from naturecare_private.order_edit_requests r join public.orders o on o.id=r.order_id join public.captains c on c.id=r.captain_id
  where ((r.membership_id=member and o.membership_id=member)
     or (r.supervisor_auth_id=seller and naturecare_private.supervisor_owns_sale(o,seller)))
    and (r.status='pending' or r.created_at>now()-interval '30 days')),'[]'::jsonb);
end $$;

create or replace function public.marketer_decide_order_edit(p_request uuid,p_accept boolean,p_profits jsonb default '{}',
 p_note text default null,p_remember boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$
declare member uuid:=naturecare_private.member_id(); seller uuid:=naturecare_private.supervisor_storefront_user();
begin
 if member is null and seller is null then raise exception 'يتطلب عضوية فعالة'; end if;
 perform 1 from naturecare_private.order_edit_requests r join public.orders o on o.id=r.order_id where r.id=p_request
  and ((r.membership_id=member and o.membership_id=member)
      or (r.supervisor_auth_id=seller and naturecare_private.supervisor_owns_sale(o,seller))) for update of o;
 if not found then raise exception 'الطلب غير موجود'; end if;
 return naturecare_private.decide_order_edit(p_request,p_accept,p_profits,p_note,p_remember,'marketer');
end $$;

create or replace function naturecare_private.marketer_log_pricing() returns trigger
language plpgsql security definer set search_path='' as $$
declare o public.orders; label text:='منتجات أضافها الكابتن بانتظار تسعيرك.';
begin
 select * into strict o from public.orders where id=new.order_id;
 if new.supervisor_auth_id is not null then
  perform naturecare_private.leader_notify(new.supervisor_auth_id,'order','طلب '||o.order_no,label,
     o.origin_team_id,new.id,o.id,'own-price:'||new.id);
 else
  insert into naturecare_private.marketer_notices(member_id,kind,order_id,title,body)
    values(new.membership_id,'order',new.order_id,'طلب '||o.order_no,label);
 end if;
 return null;
end $$;

-- Preserve the existing admin alert and triage response keys.
do $patch$
declare src text;
begin
 src:=pg_get_functiondef('naturecare_private.announce_order_edit()'::regprocedure);
 if strpos(src,'select name into cap')=0 then raise exception 'Unexpected pricing alert'; end if;
 execute replace(src,'select name into cap',$a$if new.supervisor_auth_id is not null then
   select name into supervisor from naturecare_private.staff_accounts where user_id=new.supervisor_auth_id;
   perform public.notify('admin',null,'order_edit','warn','منتجات بانتظار تسعير المشرفة — طلب #'||o.order_no,
     'المشرفة '||coalesce(supervisor,'')||' · '||(select string_agg((x->>'name')||' ×'||(x->>'qty'),'، ') from jsonb_array_elements(new.items) x),o.id);
   return null;
 end if;
 select name into cap$a$);
 src:=pg_get_functiondef('public.admin_attention()'::regprocedure);
 if strpos(src,'join public.marketer_memberships m on m.id=q.membership_id left join public.sales_teams t on t.id=m.team_id')=0
    or strpos(src,$a$'marketer',m.name,'marketer_phone',m.phone$a$)=0 then raise exception 'Unexpected admin pricing queue'; end if;
 src:=replace(src,'join public.marketer_memberships m on m.id=q.membership_id left join public.sales_teams t on t.id=m.team_id',
   'left join public.marketer_memberships m on m.id=q.membership_id left join public.sales_teams t on t.id=coalesce(m.team_id,o.origin_team_id)
    left join naturecare_private.staff_accounts seller on seller.user_id=q.supervisor_auth_id');
 execute replace(src,$a$'marketer',m.name,'marketer_phone',m.phone$a$,$a$'marketer',coalesce(m.name,seller.name),'marketer_phone',m.phone$a$);
end $patch$;
notify pgrst,'reload schema';
