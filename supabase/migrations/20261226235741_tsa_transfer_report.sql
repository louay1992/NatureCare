-- A user's statement is resumable UI state. It is never a payment proof and does not
-- enqueue a provider call, extend expiry, change custody or affect the matching engine.
alter table naturecare_private.tsa_intents
  add column reported_at timestamptz,
  add column reported_by uuid,
  add constraint tsa_report_pair check ((reported_at is null) = (reported_by is null));

create or replace function naturecare_private.tsa_view(i naturecare_private.tsa_intents) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('id',i.id,'kind',i.kind,'order_id',i.order_id,'scope',i.scope,'code',case when i.target ? 'personal_sender' then '' else i.code end,
 'source',i.target->>'source','amount',i.amount,
 'delayed',i.status='pending' and not naturecare_private.tsa_enabled(),'wallet',i.wallet,'currency','SYP','created_at',i.created_at,'expires_at',i.expires_at,'paid_at',i.paid_at,
 'status',i.status,'tx',i.tx,'receipt',i.receipt,'forgot',i.claim is not null,
 'reported_at',i.reported_at,'reported_elsewhere',i.reported_by is not null and i.reported_by is distinct from auth.uid(),
 'rejected',coalesce(i.status='cancelled' and i.reason='rejected',false))
$$;

-- Reuse the existing authentication, per-order access checks, row lock and terminal
-- response. Never let a second participant retract someone else's statement.
do $patch$
declare
  src text:=pg_get_functiondef('public.tsa_payment(text,jsonb)'::regprocedure);
  old text:=$old$if i.status<>'pending' then return naturecare_private.tsa_view(i); end if;
 if p_action='forgot' then$old$;
  replacement text:=$new$if i.status<>'pending' then return naturecare_private.tsa_view(i); end if;
 if p_action='sent' then
  if i.reported_at is null and i.claim is null and i.expires_at>clock_timestamp() then
   update naturecare_private.tsa_intents set reported_at=clock_timestamp(),reported_by=me where id=i.id returning * into i;
  end if;
  return naturecare_private.tsa_view(i);
 end if;
 if p_action in ('cancel','forgot') and i.reported_by is not null and i.reported_by<>me then
  raise exception 'أُبلغ عن التحويل من حساب آخر. راجع الإدارة';
 end if;
 if p_action='forgot' then$new$;
begin
 if array_length(string_to_array(src,old),1) is distinct from 2 then raise exception 'unexpected tsa_payment definition'; end if;
 execute replace(src,old,replacement);
end $patch$;
