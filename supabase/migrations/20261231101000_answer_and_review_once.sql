-- One review of a round, and no reply over another one unseen.
--
-- Why: admin_ack_round took a second review over the first one and told the captain again, and admin_answer_decision took a
-- reply over a colleague's. The console reads both right before it sends, which leaves the moment between the two.
--
-- What:
-- 1. admin_ack_round: a round that is reviewed is refused (PT409). The same review sent again by the same account, after a lost
--    answer, gets the round back and tells nobody again.
-- 2. admin_answer_decision(..., p_seen): a request that has a reply takes another one only from who names the reply it stands
--    after (its answered_at): «رد جديد» in the console, which corrects a reply that is on the screen. Without it, or when
--    another reply came since, it is refused (PT409). The same reply sent again is answered as before (20261231092300).
--
-- A console of before sends no p_seen: its first replies work, and «رد جديد» is refused with these words until it is loaded again.
-- Way back: docs/verification/answer-and-review-once-rollback.sql.
set local lock_timeout = '800ms';

do $migration$
declare src text := pg_get_functiondef('public.admin_ack_round(uuid,text)'::regprocedure);
  old text := $q$  update naturecare_private.captain_rounds set status = 'acknowledged',$q$;
  new text := $q$  select * into r from naturecare_private.captain_rounds where id = p_id for update;
  if r.status = 'acknowledged' then
    if r.acknowledged_by = public.current_business_auth_id() and r.admin_note is not distinct from nullif(btrim(p_note), '') then
      return to_jsonb(r) - 'request_id'; end if;
    raise sqlstate 'PT409' using message = 'سبقت مراجعة هذه الجولة';
  end if;
  update naturecare_private.captain_rounds set status = 'acknowledged',$q$;
begin
  if length(src) - length(replace(src, old, '')) <> length(old) then raise exception 'unexpected definition of admin_ack_round'; end if;
  execute replace(src, old, new);
end $migration$;

do $migration$
declare src text := pg_get_functiondef('public.admin_answer_decision(uuid,text,boolean)'::regprocedure);
  old text[] := array[$q$p_close boolean DEFAULT false)$q$, $q$
    update naturecare_private.order_decisions set answer = a,$q$];
  new text[] := array[$q$p_close boolean DEFAULT false, p_seen timestamptz DEFAULT null)$q$, $q$
    if d.status <> 'open' and d.answered_at is distinct from p_seen then
      raise sqlstate 'PT409' using message = 'سبق الرد على هذا الطلب' || coalesce(' من ' || d.answered_by_name, ''); end if;
    update naturecare_private.order_decisions set answer = a,$q$];
begin
  for i in 1 .. cardinality(old) loop
    if length(src) - length(replace(src, old[i], '')) <> length(old[i]) then raise exception 'unexpected definition of admin_answer_decision (%)', i; end if;
    src := replace(src, old[i], new[i]);
  end loop;
  -- One function of this name: with two, a call without p_seen would fit both.
  drop function public.admin_answer_decision(uuid, text, boolean);
  execute src;
end $migration$;
revoke all on function public.admin_answer_decision(uuid, text, boolean, timestamptz) from public, anon;
grant execute on function public.admin_answer_decision(uuid, text, boolean, timestamptz) to authenticated;

notify pgrst, 'reload schema';
