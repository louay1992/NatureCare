begin;
set local lock_timeout = '5s';

-- NULL inherits the existing provider. Never modify demo mode, the challenge counters or the customer's provider.
alter table naturecare_private.otp_settings
  add column delivery_mode text check (delivery_mode in ('whatsapp_first','sms_first','sms_only','choice')),
  add column delivery_revision integer not null default 0;

create function public.sales_otp_delivery() returns text
language sql stable security definer set search_path = '' as $$
 select case when provider='fixed' then 'fixed'
   else coalesce(delivery_mode,case when provider='sms' then 'sms_only' else 'whatsapp_first' end) end
 from naturecare_private.otp_settings where id
$$;
revoke all on function public.sales_otp_delivery() from public,anon,authenticated;
grant execute on function public.sales_otp_delivery() to service_role;

create or replace function public.owner_otp_window() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare w naturecare_private.otp_test_window;
begin
  if not coalesce(public.is_admin() and public.is_subscription_owner(),false) then
    raise sqlstate 'PT403' using message = 'OWNER_ONLY';
  end if;
  select * into strict w from naturecare_private.otp_test_window;
  return pg_catalog.jsonb_build_object('revision',w.revision,'checked_at',pg_catalog.statement_timestamp(),
    'delivery',public.sales_otp_delivery(), 'delivery_revision',(select delivery_revision from naturecare_private.otp_settings where id),
    'provider',(select provider from naturecare_private.otp_settings where id),
    'ends_at',case when naturecare_private.otp_test_active(w.window_id) then w.ends_at end);
end $$;

create function public.owner_set_sales_otp_delivery(p_revision integer,p_mode text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare previous text; rev integer;
begin
  perform owner_private.require_owner_mfa();
  if not coalesce(public.is_admin() and public.is_subscription_owner(),false) then
    raise sqlstate 'PT403' using message='OWNER_ONLY';
  end if;
  if p_mode is null or p_mode not in ('whatsapp_first','sms_first','sms_only','choice') then
    raise sqlstate 'PT400' using message='OTP_MODE_INVALID';
  end if;
  select delivery_revision into strict rev from naturecare_private.otp_settings where id for update;
  previous := public.sales_otp_delivery();
  if previous='fixed' or rev is distinct from p_revision then
    raise sqlstate 'PT409' using message='OTP_MODE_CHANGED';
  end if;
  if previous<>p_mode then
    update naturecare_private.otp_settings set delivery_mode=p_mode,delivery_revision=rev+1 where id;
    insert into owner_private.admin_audit(actor_id,action,email,new_value)
    values(auth.uid(),'sales_otp_delivery_changed',coalesce(auth.jwt()->>'email',''),
      pg_catalog.jsonb_build_object('before',previous,'after',p_mode,'revision',rev+1));
  end if;
  return public.owner_otp_window();
end $$;
revoke all on function public.owner_set_sales_otp_delivery(integer,text) from public,anon,service_role;
grant execute on function public.owner_set_sales_otp_delivery(integer,text) to authenticated;
commit;
