-- The way back from supabase/migrations/20261231112000_decision_answer_once.sql: the reply with its three arguments and without
-- the refusal. A console that names the reply it stands after falls back to three arguments by itself.
set local lock_timeout = '800ms';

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
