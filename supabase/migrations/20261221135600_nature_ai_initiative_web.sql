-- Extend the two preview account predicates to the current web release (#513).
-- Keep the verified identity, personal team, expiry, consent, routes and pause checks.
begin;
set local lock_timeout='5s';
do $migration$
declare
  target regprocedure;
  definition text;
  previous constant text := $$l.settings->'accounts' ? actor::text$$;
  replacement constant text := $$(l.settings->'accounts' ? actor::text or
    (l.settings->'accounts' = '["web-sellers-v1"]'::jsonb
     and l.settings->'roles' ? (p_scope->>'role')
     and l.settings->'platforms' ? 'web' and p_scope->>'platform'='web'
     and p_scope->>'storeId'=actor::text))$$;
begin
  foreach target in array array['public.nature_ai_initiative(jsonb,text,jsonb)'::regprocedure,
                               'public.nature_ai_ad_capacity(jsonb,uuid,uuid)'::regprocedure] loop
    definition := pg_get_functiondef(target);
    if array_length(string_to_array(definition,previous),1) is distinct from 2 then
      raise exception 'unexpected initiative routine %', target;
    end if;
    execute replace(definition,previous,replacement);
  end loop;
end;
$migration$;
commit;
