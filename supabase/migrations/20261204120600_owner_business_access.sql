begin;

-- The verified system owner can administer business operations through the same
-- access checks as a full administrator. The two account registries stay separate.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.subscription_is_current() and public.owner_runtime_available() and (
    public.is_subscription_owner() or exists (
      select 1 from public.admins a where a.auth_user_id = public.current_business_auth_id() and a.perms is null
    )
  )
$$;

create or replace function public.has_perm(p text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.subscription_is_current() and public.owner_runtime_available() and (
    public.is_subscription_owner() or exists (
      select 1 from public.admins a where a.auth_user_id = public.current_business_auth_id() and (a.perms is null or p = any(a.perms))
    )
  )
$$;

create or replace function public.my_access() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case
    when not coalesce(public.subscription_is_current() and public.owner_runtime_available(), false)
      then '{"role":"none","perms":[]}'::jsonb
    when public.is_subscription_owner()
      then '{"role":"full","perms":[],"is_owner":true}'::jsonb
    else coalesce((
      select pg_catalog.jsonb_build_object('role', case when a.perms is null then 'full' else 'staff' end,
        'perms', coalesce(pg_catalog.to_jsonb(a.perms), '[]'::jsonb))
      from public.admins a where a.auth_user_id = public.current_business_auth_id()
    ), '{"role":"none","perms":[]}'::jsonb)
  end
$$;

-- Auth activates a private, short-lived ticket without the original caller's JWT.
-- staff_prepare already binds the ticket to the caller's verified business identity.
create or replace function naturecare_private.activate_staff() returns trigger language plpgsql security definer set search_path='' as $$
declare ticket uuid:=(new.raw_app_meta_data->>'nc_staff_request')::uuid; r naturecare_private.staff_requests;
 d jsonb; role_name text; province uuid; team uuid; captain uuid; areas uuid[]; changed int; previous text;
begin
 if ticket is null then return new; end if;
 delete from naturecare_private.staff_requests where id=ticket and expires_at>now() returning * into r;
 if not found then raise exception 'انتهت مهلة الطلب'; end if;
 perform pg_advisory_xact_lock(61372,1);
 d:=r.details; role_name:=d->>'role'; province:=(d->>'province')::uuid; team:=(d->>'team')::uuid;
 if new.raw_app_meta_data->>'sales_role' is distinct from role_name or new.email is distinct from ((d->>'phone')||case when role_name='captain' then '@captain.local' else '@sales.naturecare.local' end)
 or not (
  exists(select 1 from public.admins where auth_user_id=r.actor and perms is null)
  or (
   public.subscription_is_current()
   and exists(select 1 from owner_private.runtime_state where id and not maintenance)
   and exists(select 1 from public.subscription_owners where user_id=r.actor and active)
  )
 )
 then raise exception 'تعذر مطابقة طلب الحساب'; end if;
 if role_name in ('marketer','captain','supervisor') and not exists(select 1 from public.delivery_provinces where id=province and active for share)
 then raise exception 'المحافظة غير متاحة'; end if;
 insert into naturecare_private.staff_accounts values(new.id,ticket,r.actor,role_name,d->>'name',d->>'phone',province);
 if role_name='captain' then
  insert into public.captains(name,phone,email,auth_user_id,warehouse_id)
  values(d->>'name',d->>'phone',new.email,new.id,(d->>'warehouse')::uuid) returning id into captain;
  select array_agg(val::uuid) into areas from jsonb_array_elements_text(d->'areas') val;
  update public.delivery_areas set captain_id=captain where id=any(areas) and active and province_id=province and captain_id is not distinct from ((d->'previous_areas')->>id::text)::uuid;
  get diagnostics changed=row_count;
  if changed<>cardinality(areas) or changed=0 then raise exception 'تغير إسناد المناطق، حدّث القائمة'; end if;
 elsif role_name='supervisor' then
  if not exists(select 1 from public.commerce_settings where (d->>'margin')::numeric between supervisor_min and supervisor_max)
  then raise exception 'تغيرت حدود النسبة'; end if;
  if team is null then
   if not exists(select 1 from naturecare_private.team_leaders where id=(d->>'manager')::uuid and role='manager')
   or (d->>'deputy' is not null and not exists(select 1 from naturecare_private.team_leaders where id=(d->>'deputy')::uuid and role='deputy'))
   then raise exception 'تغيرت حسابات إدارة الفريق'; end if;
   insert into public.sales_teams(name,join_code,supervisor_auth_id,default_margin,manager_id,deputy_id)
   values(d->>'team_name',d->>'team_code',new.id,(d->>'margin')::numeric,(d->>'manager')::uuid,(d->>'deputy')::uuid);
  else
   select u.email into previous from public.sales_teams t left join auth.users u on u.id=t.supervisor_auth_id where t.id=team and t.active for update of t;
   if not found or previous is distinct from d->>'previous' then raise exception 'تغيرت مشرفة الفريق'; end if;
   update public.sales_teams set supervisor_auth_id=new.id,default_margin=(d->>'margin')::numeric where id=team;
  end if;
 elsif role_name='marketer' and team is not null then
  if not exists(select 1 from public.sales_teams where id=team and active for share) then raise exception 'الفريق غير متاح'; end if;
  insert into public.marketer_memberships(auth_user_id,team_id,name,phone,province_id)
  values(new.id,team,d->>'name',d->>'phone',province);
 end if;
 return new;
end $$;

-- Classify an order's authenticated actor consistently when dispatching notices.
-- Limited staff remain distinct from full administrators.
CREATE OR REPLACE FUNCTION public.trg_orders_push()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  actor uuid := public.current_business_auth_id();
  full_actor boolean := coalesce(public.is_admin(), false);
  staff_actor boolean := full_actor or exists(select 1 from public.admins where auth_user_id = actor);
  who text; lines text; head text; sn text;
begin

  if new.order_source='personal_wallet' then
   if tg_op='UPDATE' and new.captain_id is not null and
    (new.captain_id is distinct from old.captain_id or new.status is distinct from old.status or new.customer_address is distinct from old.customer_address or new.note is distinct from old.note) then
    perform notify('captain',new.captain_id,'status','info','طلب شخصي #'||new.order_no||' · '||status_ar(new.status),
     'مدفوع من الرصيد، التحصيل من المستلمة صفر. أجرتك '||fmt_money(new.delivery_fee)||' تخصم من المستحق عليك للشركة عند التسليم.'||E'\nالمستلمة: '||new.customer_name||E'\nالعنوان: '||coalesce(new.customer_address,''),new.id);
   end if;
   return new;
  end if;
  if not staff_actor then return new; end if;
  if tg_op = 'INSERT' then return new; end if;
  lines := order_lines(new.id);
  head := 'الزبون: '||new.customer_name||coalesce(E'\nالهاتف: '||nullif(new.customer_phone,''),'')||coalesce(E'\nالمحافظة: '||nullif(new.governorate,''),'')||coalesce(E'\nالعنوان: '||nullif(new.customer_address,''),'')
          ||E'\nالمنتجات: '||lines||E'\nالمطلوب من الزبون: '||fmt_money(new.total)||' (منتجات '||fmt_money(new.items_total)||' + توصيل '||fmt_money(new.delivery_fee)||')'
          ||coalesce(E'\nملاحظة: '||nullif(new.note,''),'');
  if old.total = 0 and old.items_total = 0 and new.total > 0 then
    if new.captain_id is not null then perform notify('captain', new.captain_id, 'new_order', 'info', '📦 طلب جديد #'||new.order_no, head, new.id); end if;
    if not full_actor then
      select coalesce(name,email) into who from public.admins where auth_user_id = actor;
      perform notify('admin', null, 'staff_order', 'info', '🆕 طلب جديد #'||new.order_no||' من '||coalesce(who,'موظف'), head||E'\nالكابتن: '||coalesce((select name from captains where id=new.captain_id),'بدون إسناد'), new.id);
    end if;
    return new;
  end if;
  if new.captain_id is distinct from old.captain_id then
    if new.captain_id is not null then perform notify('captain', new.captain_id, 'new_order', 'info', '📦 طلب جديد #'||new.order_no, head, new.id); end if;
    if old.captain_id is not null then perform notify('captain', old.captain_id, 'order_removed', 'warn', '↩️ سُحب منك الطلب #'||new.order_no, 'تم نقل الطلب إلى كابتن آخر.'||E'\nالزبون: '||new.customer_name||E'\nالمنتجات: '||lines, new.id); end if;
  elsif new.captain_id is null then return new;
  elsif new.note is distinct from old.note and new.note is not null then
    perform notify('captain', new.captain_id, 'admin_note', 'warn', '💬 ملاحظة من الإداري — طلب #'||new.order_no, new.note||E'\n\nالزبون: '||new.customer_name||E'\nالحالة: '||status_ar(new.status), new.id);
  elsif coalesce(current_setting('app.skip_edit',true),'')='1' and new.total is distinct from old.total then return new;
  elsif new.total is distinct from old.total or new.customer_address is distinct from old.customer_address or new.map_url is distinct from old.map_url or new.customer_phone is distinct from old.customer_phone then
    perform notify('captain', new.captain_id, 'order_edit', 'warn', '✏️ تم تعديل الطلب #'||new.order_no,
      case when new.total is distinct from old.total then 'الإجمالي الآن '||fmt_money(new.total)||' (كان '||fmt_money(old.total)||')'||E'\nالمنتجات: '||lines else 'تغيّرت بيانات الزبون (العنوان أو الهاتف أو الموقع)' end
      ||E'\nالزبون: '||new.customer_name||coalesce(E'\nالمحافظة: '||nullif(new.governorate,''),'')||coalesce(E'\nالعنوان: '||nullif(new.customer_address,''),''), new.id);
  elsif new.status is distinct from old.status then
    sn := status_ar(new.status);
    perform notify('captain', new.captain_id, 'status',
      case when new.status in ('cancelled','returned') then 'danger' else 'info' end,
      case new.status when 'cancelled' then '❌ أُلغي الطلب #'||new.order_no when 'returned' then '↩️ أُرجع الطلب #'||new.order_no else '🔄 تغيّرت حالة الطلب #'||new.order_no end,
      'الحالة الآن: '||sn||E'\nالزبون: '||new.customer_name||E'\nالمنتجات: '||lines, new.id);
  end if;
  return new;
end $function$;
CREATE OR REPLACE FUNCTION public.trg_orders_push_admin()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare cn text; lines text; base text; t text; lv text := 'info';
begin

  if new.order_source='personal_wallet' then
   if new.status is distinct from old.status then
    perform notify('admin',null,'status','info','طلب شخصي #'||new.order_no||' · '||status_ar(new.status),'الدفع من الرصيد؛ التحصيل النقدي صفر؛ أجرة الكابتن '||fmt_money(new.delivery_fee),new.id);
   end if;
   return new;
  end if;
  if old.captain_id is null or public.is_admin()
    or exists(select 1 from public.admins where auth_user_id = public.current_business_auth_id())
  then return new; end if;
  select name into cn from captains where id = new.captain_id;
  lines := order_lines(new.id);
  base := 'الكابتن: '||coalesce(cn,'—')||E'\nالزبون: '||new.customer_name||coalesce(E'\nالعنوان: '||nullif(new.customer_address,''),'')||E'\nالمنتجات: '||lines;
  if new.status is distinct from old.status then
    t := case new.status
      when 'delivered' then '✅ تم تسليم الطلب #'||new.order_no
      when 'in_delivery' then '🚚 الطلب #'||new.order_no||' قيد التوصيل'
      when 'no_answer' then '📵 الزبون لم يرد — طلب #'||new.order_no
      when 'closed' then '🔒 هاتف الزبون مغلق — طلب #'||new.order_no
      when 'other' then '📝 ملاحظة أخرى — طلب #'||new.order_no
      when 'cancelled' then '❌ ألغى الكابتن الطلب #'||new.order_no
      else '🔄 تحديث حالة الطلب #'||new.order_no end;
    lv := case when new.status='delivered' then 'success' when new.status in ('no_answer','closed','other') then 'warn' when new.status='cancelled' then 'danger' else 'info' end;
    perform notify('admin', null, 'status', lv, t,
      base||E'\nالحالة: '||status_ar(new.status)
      ||case when new.status='delivered' then E'\nالمبلغ المستحق للإدارة: '||fmt_money(coalesce(new.owed_amount,new.items_total))||E'\nأجرة التوصيل: '||fmt_money(new.delivery_fee)||E'\nالمطلوب من الزبون: '||fmt_money(new.total) else '' end
      ||coalesce(E'\nملاحظة الكابتن: '||nullif(new.captain_note,''),''), new.id);
  elsif new.captain_note is distinct from old.captain_note and new.captain_note is not null then
    perform notify('admin', null, 'captain_note', 'warn', '💬 ملاحظة من الكابتن — طلب #'||new.order_no, new.captain_note||E'\n\n'||base||E'\nالحالة: '||status_ar(new.status), new.id);
  end if;
  return new;
end $function$;

notify pgrst, 'reload schema';
commit;
