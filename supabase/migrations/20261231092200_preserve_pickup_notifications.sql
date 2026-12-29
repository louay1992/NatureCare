-- Restore the two unassigned-pickup notifications introduced by #645 on top of the replay-safe routines.
-- No notice is emitted on replay. Fail closed if either definition no longer has the single expected insertion point.
do $migration$
declare src text := pg_get_functiondef('public.earnings_request_withdrawal(uuid,numeric,uuid)'::regprocedure);
  old text := $q$
      naturecare_private.person_name(me) || ' · المستحق للدفع ' || to_char(w.amount - w.fee, 'FM999999999990.##') || ' ل.س', null);
  end if;
$q$;
  new text := $q$
      naturecare_private.person_name(me) || ' · المستحق للدفع ' || to_char(w.amount - w.fee, 'FM999999999990.##') || ' ل.س', null);
  else
    perform public.notify('admin', null, 'withdrawal', 'warn', 'طلب قبض بلا كابتن #' || w.request_no,
      naturecare_private.person_name(me) || ' · المستحق للدفع ' || trim_scale(w.amount - w.fee)::text || ' ل.س', null);
  end if;
$q$;
begin
  if length(src) - length(replace(src, old, '')) <> length(old) then raise exception 'unexpected definition of earnings_request_withdrawal'; end if;
  execute replace(src, old, new);
end $migration$;

-- An edit asks for the captain of the area again. When the request had one and has none now, it waits for the administration
-- from this moment on; one that waited there before the edit is no news.
do $migration$
declare src text := pg_get_functiondef('public.marketer_edit_pickup(uuid,uuid,integer,numeric,uuid,numeric,text,text,text)'::regprocedure);
  old text := $q$'حدّث بيانات المستلم والمبلغ قبل التنفيذ',null); end if;
$q$;
  new text := $q$'حدّث بيانات المستلم والمبلغ قبل التنفيذ',null);
 elsif w.captain_id is not null then
  perform public.notify('admin',null,'withdrawal','warn','طلب قبض بلا كابتن #'||w.request_no,
   naturecare_private.person_name(actor)||' · المستحق للدفع '||trim_scale(p_amount-p_fee)::text||' ل.س',null);
 end if;
$q$;
begin
  if length(src) - length(replace(src, old, '')) <> length(old) then raise exception 'unexpected definition of marketer_edit_pickup'; end if;
  execute replace(src, old, new);
end $migration$;
