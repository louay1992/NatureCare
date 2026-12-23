-- A retry must still belong to this order, action and current captain, even after
-- a transfer or a closed follow-up. Keep the existing RPCs, grants and JSON.
-- No data rewrite. Keep this check when rolling back the customer availability UI.
-- If an RPC needs reverting, use its previous definition from 20261201000000
-- with this same scope check, or deny execution until a forward fix is ready.
do $migration$
declare
  target regprocedure;
  action_kind text;
  definition text;
  prior constant text := 'if found then return naturecare_private.followup_json(f); end if;';
  scoped constant text := $body$if found then
    if f.captain_id is distinct from me or f.order_id is distinct from p_order
       or f.kind is distinct from %L then
      raise exception 'غير مسموح' using errcode = '42501';
    end if;
    -- The follow-up can have been closed before reassignment. Its captain
    -- alone is not proof of the order's current holder.
    perform 1 from public.orders where id = p_order and captain_id = me for share;
    if not found then raise exception 'غير مسموح' using errcode = '42501'; end if;
    return naturecare_private.followup_json(f);
  end if;$body$;
begin
  for target, action_kind in
    select * from (values
      ('public.captain_set_call_reminder(uuid,timestamptz,uuid,integer)'::regprocedure, 'call'),
      ('public.captain_postpone_order(uuid,text,text,text,timestamptz,timestamptz,timestamptz,boolean,uuid,integer)'::regprocedure, 'postpone')
    ) as targets(fn, kind)
  loop
    definition := pg_catalog.pg_get_functiondef(target);
    if pg_catalog.array_length(pg_catalog.string_to_array(definition, prior), 1) is distinct from 2 then
      raise exception 'Unexpected follow-up definition for %', target;
    end if;
    execute pg_catalog.replace(definition, prior, pg_catalog.format(scoped, action_kind));
  end loop;
end $migration$;
