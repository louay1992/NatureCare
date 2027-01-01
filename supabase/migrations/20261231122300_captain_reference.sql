-- Same row policies and same number of round trips as the existing settings read.
-- A client may retain exactly three display fields. Every other key (including
-- captain_can_edit_price) is replaced from the *current* authorised result.
create function public.captain_reference_settings(p_known text default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with fields as (
    select key, value, key in ('business_name','currency','phone_country') as display from public.settings
  ), parts as (
    select coalesce(jsonb_object_agg(key,value) filter(where display),'{}'::jsonb) as identity,
      coalesce(jsonb_object_agg(key,value) filter(where not display),'{}'::jsonb) as live
    from fields
    having count(*) > 0  -- no settings visible under RLS: no payload or capability
  )
  select jsonb_build_object('revision', md5(identity::text), 'live', live,
      'checked_return', to_regprocedure('public.captain_checked_return(uuid,uuid,text,text,numeric,text)') is not null)
    || case when p_known = md5(identity::text) then '{}'::jsonb else jsonb_build_object('display', identity) end
  from parts
$$;
revoke all on function public.captain_reference_settings(text) from public, anon;
grant execute on function public.captain_reference_settings(text) to authenticated;

-- Validate the company and default actually presented before accepting a return.
-- The officer may explicitly choose the other bearer. A changed default requires a
-- new review even then. The canonical operation still checks the order and amount.
create or replace function public.captain_checked_return(p_order uuid, p_company uuid, p_default text,
  p_bearer text, p_loss numeric, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders := naturecare_private.shipping_order(p_order);
begin
  if o.shipping_company_id is distinct from p_company or p_company is null then
    raise exception 'تغيّرت شركة الشحن. حدّث الطلب وراجع المرتجع.';
  end if;
  perform 1 from public.shipping_companies where id = p_company and return_loss_bearer = p_default for share;
  if not found then raise exception 'تغيّرت جهة تحمّل الخسارة. حدّث الطلب وراجع المرتجع.'; end if;
  perform public.shipping_receive_return(p_order, p_bearer, p_loss, p_note);
end $$;
revoke all on function public.captain_checked_return(uuid,uuid,text,text,numeric,text) from public, anon;
grant execute on function public.captain_checked_return(uuid,uuid,text,text,numeric,text) to authenticated;
notify pgrst, 'reload schema';
