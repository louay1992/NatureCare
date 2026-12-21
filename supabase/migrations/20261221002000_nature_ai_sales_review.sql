-- Lab only. Extend the existing metric allow-list without rewriting an applied migration.
begin;
do $migration$
declare
  definition text := pg_get_functiondef('public.nature_ai_control(text,jsonb,jsonb)'::regprocedure);
  previous text := $$('lab.simulate','provider.check','knowledge.read')$$;
begin
  if position(previous in definition) = 0 then raise exception 'unexpected nature_ai_control definition'; end if;
  execute replace(definition,previous,$$('lab.simulate','provider.check','knowledge.read','sale.prepare')$$);
end;
$migration$;

-- Respect the global and per-area customer intake stops in addition to the seller quote.
-- This helper does not expose the settings list or change the ordinary checkout.
create function public.nature_ai_sale_open(p_area uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (select 1 from public.customer_app_settings where id and p_area is not null
    and not intake_paused and not (p_area = any(paused_areas)));
$$;
revoke all on function public.nature_ai_sale_open(uuid) from public,anon,authenticated;
grant execute on function public.nature_ai_sale_open(uuid) to service_role;

-- Compare-and-set a version and an opaque digest, never the cart, customer, address or message.
-- This is a one-use marker for a local transfer. It is not a price guarantee or an order.
create function public.nature_ai_handoff(p_scope jsonb,p_revision bigint,p_granted timestamptz,
  p_operation text,p_version bigint,p_displayed text,p_fresh text,p_prepare boolean,p_area uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  settings_row naturecare_private.nature_ai_lab%rowtype;
  task naturecare_private.nature_ai_operations%rowtype;
  snapshot jsonb;
begin
  if p_scope->>'environment' is distinct from 'lab' or p_scope->>'mode' is distinct from 'personal'
     or coalesce(p_scope->>'role','') not in ('marketer','supervisor') or p_prepare is null
     or coalesce(p_version,0)<1 or coalesce(p_displayed,'') !~ '^[0-9a-f]{64}$'
     or p_fresh is distinct from p_displayed then return '{"ok":false,"code":"invalid_review"}'; end if;
  select * into strict settings_row from naturecare_private.nature_ai_lab for share;
  if settings_row.revision is distinct from p_revision or settings_row.settings->>'enabled' is distinct from 'true'
     or not coalesce(settings_row.settings->'skills' ? 'sale.prepare',false)
     or settings_row.paused && array['lab.simulate','sale.prepare'] then
    return '{"ok":false,"code":"access_changed"}';
  end if;
  perform 1 from naturecare_private.nature_ai_permissions where scope=p_scope and purpose='assistant'
    and granted_at=p_granted and expires_at>clock_timestamp() for share;
  if not found then return '{"ok":false,"code":"revoked"}'; end if;
  select * into task from naturecare_private.nature_ai_operations where environment='lab'
    and account_id=p_scope->>'accountId' and operation_id=p_operation and scope=p_scope
    and skill='sale.prepare' and state='succeeded' and result_code='sale_ready' for update;
  if not found then return '{"ok":false,"code":"not_ready"}'; end if;
  if task.review_state='transferred' then return '{"ok":false,"code":"already_transferred"}'; end if;
  perform 1 from public.customer_app_settings where id for share;
  if not public.nature_ai_sale_open(p_area) then return '{"ok":false,"code":"intake_paused"}'; end if;
  snapshot := jsonb_build_object('draftId',p_operation,'draftVersion',p_version::text,
    'quoteVersion',p_displayed,'destination','personal','action','cart',
    'areaFingerprint',pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_operation||p_area::text,'UTF8')),'hex'));
  if (not p_prepare and task.review is distinct from snapshot) or
     (p_prepare and task.review is distinct from snapshot and
       coalesce((task.review->>'draftVersion')::bigint,0)>=p_version) then
    return '{"ok":false,"code":"review_changed"}';
  end if;
  update naturecare_private.nature_ai_operations set review=snapshot,reviewed_at=clock_timestamp(),
    review_state=case when p_prepare then 'ready' else 'transferred' end
    where environment='lab' and account_id=p_scope->>'accountId' and operation_id=p_operation;
  return jsonb_build_object('ok',true,'operationId',p_operation,'transferred',not p_prepare);
end;
$$;
revoke all on function public.nature_ai_handoff(jsonb,bigint,timestamptz,text,bigint,text,text,boolean,uuid)
  from public,anon,authenticated;
grant execute on function public.nature_ai_handoff(jsonb,bigint,timestamptz,text,bigint,text,text,boolean,uuid)
  to service_role;
commit;
