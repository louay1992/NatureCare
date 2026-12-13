-- Both entry points lock and authorize the order. The old RPC cannot confirm edited
-- orders on a captain's behalf. Preserve the admin and unedited-client contracts.
CREATE OR REPLACE FUNCTION naturecare_private.apply_confirmed_delivery(p_order uuid, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare o public.orders; owed numeric; begin
 select * into o from public.orders where id=p_order for update;
 if o.id is null then raise exception 'الطلب غير موجود'; end if;
 if not(public.is_admin() or coalesce(o.captain_id=public.my_captain_id(),false)) then raise exception 'غير مسموح'; end if;
 if o.order_source='operations' then perform naturecare_private.deliver_order(p_order,p_note); return; end if;
 if o.status not in ('in_delivery','no_answer','closed','other') then raise exception 'الطلب غير جاهز للتسليم'; end if;
 owed:=case when o.order_source='captain_sale' then o.list_total
  when coalesce((select value from public.settings where key='price_mode'),'actual')='list' then o.list_total else o.items_total end;
 update public.orders set status='delivered',delivered_at=now(),owed_amount=owed,captain_note=coalesce(nullif(btrim(p_note),''),captain_note) where id=p_order;
 insert into public.order_events(order_id,status,note) values(p_order,'delivered',p_note);
end $function$;

revoke all on function naturecare_private.apply_confirmed_delivery(uuid,text) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.deliver_order(p_order uuid, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare rev integer;
begin
  if not public.is_admin() then
    select content_revision into rev from public.orders
      where id = p_order and captain_id = public.my_captain_id() for update;
    if rev > 1 then
      raise exception 'تغيّر الطلب. حدّث تطبيق الكابتن وراجع النسخة الجديدة قبل التسليم';
    end if;
  end if;
  perform naturecare_private.apply_confirmed_delivery(p_order, p_note);
end $$;

CREATE OR REPLACE FUNCTION public.captain_deliver_order(p_order uuid, p_expected_revision integer, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if o.id is null or o.captain_id is null or o.captain_id is distinct from public.my_captain_id() then raise exception 'الطلب ليس معك'; end if;
  if o.content_revision is distinct from p_expected_revision then
    raise exception using message = 'تغيّر الطلب أثناء التأكيد؛ راجع البيانات الجديدة ثم أكّد التسليم',
      detail = jsonb_build_object('code', 'revision_changed', 'revision', o.content_revision, 'total', o.total)::text;
  end if;
  if o.status <> 'delivered' then
    perform naturecare_private.apply_confirmed_delivery(p_order, p_note);
    select * into o from public.orders where id = p_order;
  end if;
  return jsonb_build_object('status', o.status, 'revision', o.content_revision, 'owed', o.owed_amount,
    'total', o.total, 'delivered_at', o.delivered_at);
end $function$;
