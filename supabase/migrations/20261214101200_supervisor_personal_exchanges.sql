-- 'marketer' in this RPC selects the seller-side client contract. Authorization still
-- comes from the signed-in user and the order, never from that client-supplied label.
-- Carry the ownership check through list, context, mutations and idempotent retries.
do $patch$
declare src text:=pg_get_functiondef('public.exchange_api(text,jsonb)'::regprocedure);
  gate text:=$a$o.membership_id is null
   or (r='marketer' and o.membership_id is distinct from member)$a$;
  notice text:=$a$insert into naturecare_private.marketer_notices(member_id,kind,order_id,title,body)
   values(o.membership_id,'order',o.id,title,body);$a$;
begin
 if strpos(src,'member uuid; cap uuid;')=0 or strpos(src,'if member is null or p_action not in')=0
    or strpos(src,'z.membership_id=member')=0 or strpos(src,gate)=0 or strpos(src,notice)=0
 then raise exception 'Unexpected exchange seller contract'; end if;
 src:=replace(src,'member uuid; cap uuid;','member uuid; seller uuid; cap uuid;');
 src:=replace(src,'if member is null or p_action not in',
  'seller:=naturecare_private.supervisor_storefront_user();
  if (member is null and seller is null) or p_action not in');
 src:=replace(src,'z.membership_id=member','(z.membership_id=member or naturecare_private.supervisor_owns_sale(z,seller))');
 src:=replace(src,gate,$a$(o.membership_id is null and (o.seller_role is distinct from 'supervisor' or o.seller_auth_id is null))
   or (r='marketer' and (o.membership_id=member) is not true and not naturecare_private.supervisor_owns_sale(o,seller))$a$);
 src:=replace(src,notice,$a$if o.seller_role='supervisor' then
    perform naturecare_private.leader_notify(o.seller_auth_id,'order',title,body,o.origin_team_id,x.id,o.id,
      'own-exchange:'||x.id||':'||x.revision);
  else $a$||notice||' end if;');
 execute src;

 src:=pg_get_functiondef('naturecare_private.exchange_view(naturecare_private.exchanges,text)'::regprocedure);
 if strpos(src,'(select name from public.marketer_memberships where id=o.membership_id)')=0 then raise exception 'Unexpected exchange view'; end if;
 execute replace(src,'(select name from public.marketer_memberships where id=o.membership_id)',
  $a$case when o.seller_role='supervisor' then (select name from naturecare_private.staff_accounts where user_id=o.seller_auth_id)
    else (select name from public.marketer_memberships where id=o.membership_id) end$a$);
end $patch$;

-- The existing private evidence bucket validates the uploader prefix. Access to an
-- administrator's photo follows the specific order and never the whole team.
create or replace function public.exchange_member() returns boolean
language sql stable security definer set search_path='' as $$
 select naturecare_private.member_id() is not null or naturecare_private.supervisor_storefront_user() is not null
$$;
create or replace function public.exchange_evidence_read(p_name text) returns boolean
language sql stable security definer set search_path='' as $$
 select public.console_can_access('orders',false) or (public.exchange_member() and
  (split_part(p_name,'/',1)=public.current_business_auth_id()::text or exists(
    select 1 from naturecare_private.exchanges x join public.orders o on o.id=x.order_id
    where x.photos @> array[p_name] and (o.membership_id=naturecare_private.member_id()
       or naturecare_private.supervisor_owns_sale(o,naturecare_private.supervisor_storefront_user())))))
$$;

-- Reconcile exchange deltas against the original seller and original price snapshot.
-- For shipping, order_share_participants already posts the receipt when COD settles.
-- Supervisor points are calculated by supervisor_point_rows from exchange_receipts.
do $patch$
declare src text:=pg_get_functiondef('naturecare_private.exchange_settle(naturecare_private.exchanges)'::regprocedure);
  read_seller text:='select auth_user_id into strict seller from public.marketer_memberships where id=s.membership_id;';
  post_points text:=$a$perform naturecare_private.exchange_points(o,(t->>'points_delta')::bigint);$a$;
begin
 if strpos(src,read_seller)=0 or strpos(src,post_points)=0 or strpos(src,$a$if share.role='marketer'$a$)=0
   or strpos(src,$a$(seller,'marketer',(t->>'profit_delta')$a$)=0
   or strpos(src,$a$ledger_add(seller,'marketer','exchange_fee'$a$)=0 then raise exception 'Unexpected exchange settlement'; end if;
 src:=replace(src,read_seller,$a$if o.seller_role='supervisor' then
    if s.seller_role is distinct from o.seller_role or s.seller_auth_id is distinct from o.seller_auth_id
       or s.team_id is distinct from o.origin_team_id or s.membership_id is not null or o.membership_id is not null
       or s.supervisor_auth_id is not null or s.team_deputy_auth_id is not null
    then raise exception 'تعذّرت مطابقة بيانات البيع الشخصي'; end if;
    seller:=s.seller_auth_id;
 else $a$||read_seller||' end if;');
 src:=replace(src,$a$(seller,'marketer',(t->>'profit_delta')$a$,
    $a$(seller,case when o.seller_role='supervisor' then 'supervisor_sale' else 'marketer' end,(t->>'profit_delta')$a$);
 src:=replace(src,$a$if share.role='marketer'$a$,$a$if share.role in ('marketer','supervisor_sale')$a$);
 src:=replace(src,$a$ledger_add(seller,'marketer','exchange_fee'$a$,$a$ledger_add(seller,share.role,'exchange_fee'$a$);
 src:=replace(src,post_points,'if o.membership_id is not null then '||post_points||' end if;');
 execute src;
end $patch$;

-- A partial return has no status transition. Report the points reversed by the existing
-- supervisor point triggers, preserving the marketer lot and debt path independently.
do $patch$
declare src text;
begin
 src:=pg_get_functiondef('naturecare_private.order_return_compute(public.orders,jsonb)'::regprocedure);
 if strpos(src,'if not exists(select 1 from naturecare_private.marketer_point_lots l')=0 then raise exception 'Unexpected return points'; end if;
 execute replace(src,'if not exists(select 1 from naturecare_private.marketer_point_lots l',
   $a$if not exists(select 1 from naturecare_private.supervisor_point_terms t where t.order_id=o.id and t.user_id=o.seller_auth_id
     and o.seller_role='supervisor' and o.membership_id is null)
   and not exists(select 1 from naturecare_private.marketer_point_lots l$a$);

 src:=pg_get_functiondef('public.order_return_submit(uuid,uuid,text,jsonb,text,boolean)'::regprocedure);
 if strpos(src,'if o.membership_id is not null and not all_back then')=0 or strpos(src,'if pts>0 then')=0
 then raise exception 'Unexpected return notification'; end if;
 src:=replace(src,'if pts>0 then','if pts>0 and o.membership_id is not null then');
 execute replace(src,'if o.membership_id is not null and not all_back then',$a$if o.seller_role='supervisor' and not all_back then
  perform naturecare_private.leader_notify(o.seller_auth_id,'order','طلب '||o.order_no,
    'مرتجع جزئي: '||summary||'. عُكست حصة هذه القطع فقط من ربحك، وبقي الطلب مسلّماً.',
    o.origin_team_id,receipt,o.id,'own-return:'||receipt);
 elsif o.membership_id is not null and not all_back then$a$);
end $patch$;
notify pgrst,'reload schema';
