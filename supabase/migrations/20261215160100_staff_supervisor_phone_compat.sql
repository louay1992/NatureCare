-- The supervisor self-service path was deployed before staff admin phone changes.
-- Apply the same compatibility guard now that both functions exist.
begin;
do $compat$
declare
  fn regprocedure := to_regprocedure('naturecare_private.sync_admin_staff_phone()');
  src text;
  guard text := 'if ticket.admin_actor is null and a.role=''marketer'' then return new; end if;';
begin
  if fn is null then raise exception 'Missing staff phone guard'; end if;
  src := pg_get_functiondef(fn);
  if strpos(src,guard)=0 then raise exception 'Unexpected staff phone self-service guard'; end if;
  execute replace(src,guard,
    'if ticket.admin_actor is null and (a.role=''marketer'' or (a.role=''supervisor'' and ticket.supervisor_self)) then return new; end if;');
end $compat$;
commit;
