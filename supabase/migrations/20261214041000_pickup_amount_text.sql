-- Preserve the exact numeric value without format masks or padding. No history rewrite.
CREATE OR REPLACE FUNCTION naturecare_private.deliver_pickup(p_id uuid, p_expected_net numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid := public.my_captain_id(); w naturecare_private.withdrawals; before numeric; after numeric; cap text;
begin
 if me is null then raise exception 'غير مسموح'; end if;
 perform 1 from public.captains where id=me for update;
 select * into w from naturecare_private.withdrawals where id=p_id for update;
 if w.id is null then raise exception 'طلب القبض غير موجود'; end if;
 if w.status='paid' and w.delivered_by_captain=me then
  return jsonb_build_object('request_no',w.request_no,'name',coalesce(w.recipient_name,naturecare_private.person_name(w.user_id)),'amount',w.amount,'fee',w.fee,'net',w.amount-w.fee,
   'custody_before',w.custody_before,'custody_after',w.custody_after,'delivered_at',w.decided_at); -- the same delivery again (lost reply)
 end if;
 if w.captain_id is distinct from me then raise exception 'طلب القبض ليس معك'; end if;
 if w.status<>'pending' then raise exception 'تمت معالجة طلب القبض'; end if;
 if p_expected_net is distinct from (w.amount-w.fee) then raise exception 'تغيّر المبلغ المستحق؛ حدّث الطلب وراجعه'; end if;
 before := naturecare_private.captain_custody(me);
 if before < w.amount then
  raise exception 'عهدتك % ل.س أقل من المبلغ الكامل % ل.س؛ ينقصك % ل.س. سلّم الطلب بعد تحصيل المزيد أو أرجعه للإدارة',
   trim_scale(before)::text, trim_scale(w.amount)::text, trim_scale(w.amount-before)::text;
 end if;
 insert into public.captain_payments(captain_id,amount,note,kind,withdrawal_id)
  values(me,w.amount,'صرف طلب القبض #'||w.request_no||': دُفع '||trim_scale(w.amount-w.fee)::text||' وأجرة '||trim_scale(w.fee)::text,'withdrawal',w.id);
 after := naturecare_private.captain_custody(me);
 update naturecare_private.withdrawals set status='paid', decided_at=now(), decided_by=public.current_business_auth_id(), delivered_by_captain=me,
  custody_before=before, custody_after=after, note=coalesce(note,'سلّمه الكابتن') where id=p_id returning * into w;
 select name into cap from public.captains where id=me;
 perform naturecare_private.push_withdrawal(w.user_id,w.request_no,'تم تسليمك مبلغ القبض');
 return jsonb_build_object('request_no',w.request_no,'name',coalesce(w.recipient_name,naturecare_private.person_name(w.user_id)),'captain',cap,'amount',w.amount,'fee',w.fee,'net',w.amount-w.fee,
  'custody_before',before,'custody_after',after,'delivered_at',w.decided_at);
end $function$;
