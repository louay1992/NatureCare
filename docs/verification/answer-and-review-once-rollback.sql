-- The way back from supabase/migrations/20261231101000_answer_and_review_once.sql: both functions without the refusal, and the
-- reply with its three arguments. A console that names the reply it stands after falls back to three arguments by itself.
set local lock_timeout = '800ms';

do $rollback$
declare src text := pg_get_functiondef('public.admin_ack_round(uuid,text)'::regprocedure);
  old text[] := array[$q$  select * into r from naturecare_private.captain_rounds where id = p_id for update;
  if r.status = 'acknowledged' then
    if r.acknowledged_by = public.current_business_auth_id() and r.admin_note is not distinct from nullif(btrim(p_note), '') then
      return to_jsonb(r) - 'request_id'; end if;
    raise sqlstate 'PT409' using message = 'سبقت مراجعة هذه الجولة';
  end if;
$q$];
  new text[] := array[$q$$q$];
begin
  for i in 1 .. cardinality(old) loop
    if length(src) - length(replace(src, old[i], '')) <> length(old[i]) then raise exception 'unexpected definition (%)', i; end if;
    src := replace(src, old[i], new[i]);
  end loop;
  execute src;
end $rollback$;

do $rollback$
declare src text := pg_get_functiondef('public.admin_answer_decision(uuid,text,boolean,timestamptz)'::regprocedure);
  old text[] := array[$q$, p_seen timestamp with time zone DEFAULT NULL::timestamp with time zone)$q$,
    $q$
    if d.status <> 'open' and d.answered_at is distinct from p_seen then
      raise sqlstate 'PT409' using message = 'سبق الرد على هذا الطلب' || coalesce(' من ' || d.answered_by_name, ''); end if;$q$];
  new text[] := array[$q$)$q$,
    $q$$q$];
begin
  for i in 1 .. cardinality(old) loop
    if length(src) - length(replace(src, old[i], '')) <> length(old[i]) then raise exception 'unexpected definition (%)', i; end if;
    src := replace(src, old[i], new[i]);
  end loop;
  drop function public.admin_answer_decision(uuid, text, boolean, timestamptz);
  execute src;
end $rollback$;
revoke all on function public.admin_answer_decision(uuid, text, boolean) from public, anon;
grant execute on function public.admin_answer_decision(uuid, text, boolean) to authenticated;

notify pgrst, 'reload schema';
