-- Keep the existing 'order' category for older clients. No order deep link:
-- it would open a sale rather than the assigned exchange leg.
alter table public.notifications add column exchange_id uuid
  references naturecare_private.exchanges(id) on delete set null;

create function naturecare_private.notify_exchange_captain(p_exchange uuid, p_captain uuid, p_title text)
returns void language plpgsql security definer set search_path='' as $$
declare
  notice uuid;
  message text := 'لديك مهمة تبديل، اضغط لعرض تفاصيلها';
begin
  insert into public.notifications(audience,captain_id,kind,level,title,body,exchange_id)
    values ('captain',p_captain,'order','info',p_title,message,p_exchange) returning id into notice;
  -- send-push forwards the tag unmodified to the authenticated data-only receiver.
  perform public.dispatch_order_push('captain',p_captain,p_title,message,
    'exchange:' || p_exchange || ':' || notice,null);
end $$;
revoke all on function naturecare_private.notify_exchange_captain(uuid,uuid,text) from public,anon,authenticated;

-- Change only the notification side effect of inspect / assign / retry.
-- Fail closed if a subsequent edit has moved or replaced that call.
do $migration$
declare
  src text := pg_get_functiondef('public.exchange_api(text,jsonb)'::regprocedure);
  old_call text := $old$perform public.notify('captain',x.captain_id,'order','info',title,'لديك مهمة تبديل، افتح مهام التبديل للاطلاع عليها',null);$old$;
begin
  if array_length(string_to_array(src,old_call),1) is distinct from 2 then
    raise exception 'Unexpected exchange_api notification contract';
  end if;
  execute replace(src,old_call,'perform naturecare_private.notify_exchange_captain(x.id,x.captain_id,title);');
end $migration$;

-- Both ids and the current active assignment must match. Never fetch the
-- original order or expose a historical contact to a former assignee.
create function public.captain_exchange_notice(p_notice uuid, p_exchange uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select naturecare_private.exchange_view(x,'captain')
    from public.notifications n
    join naturecare_private.exchanges x on x.id=n.exchange_id and x.captain_id=n.captain_id
    join public.captains c on c.id=x.captain_id and c.active
   where n.id=p_notice and n.audience='captain' and x.id=p_exchange
     and x.status='assigned' and x.shipping is false
     and c.id=public.my_captain_id() and c.auth_user_id=public.current_business_auth_id()
$$;
revoke all on function public.captain_exchange_notice(uuid,uuid) from public,anon;
grant execute on function public.captain_exchange_notice(uuid,uuid) to authenticated;
