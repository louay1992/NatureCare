-- Rollback of 20261225213000_seller_auto_pricing.sql. Run only on the owner's decision, through the normal md5-guarded path, newest
-- migration first (20261225213000, 212000, 211000, 210000). Tested by tests/pricing-showcase-rollback.test.cjs.
-- The pricing of new products and its records leave; every price it wrote stays, as hers.
begin;
set local lock_timeout = '5s';

select naturecare_private.seller_auto_job_unschedule();
drop trigger note_new_product_insert on public.products;
drop trigger note_new_product_update on public.products;
drop trigger follow_auto_template on naturecare_private.seller_pricing_templates;

-- The definitions before it, verbatim.
CREATE OR REPLACE FUNCTION public.seller_pricing_desk()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid := naturecare_private.sales_actor(); member_id uuid := naturecare_private.member_id(); doc jsonb := public.seller_pricing_workspace();
begin
  return doc || pg_catalog.jsonb_build_object(
    'templates', coalesce((select pg_catalog.jsonb_agg(naturecare_private.seller_template_card(t) order by t.last_used_at desc nulls last, t.created_at desc, t.id)
      from naturecare_private.seller_pricing_templates t where t.actor = me and t.kind = 'percent'), '[]'::jsonb),
    'applied', coalesce((select pg_catalog.jsonb_object_agg(a.scope, a.doc || pg_catalog.jsonb_build_object('at', a.applied_at))
      from naturecare_private.seller_applied_plans a where a.actor = me and a.member is not distinct from member_id), '{}'::jsonb));
end $function$;
CREATE OR REPLACE FUNCTION public.seller_pricing_template(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid := naturecare_private.sales_actor(); action text := p ->> 'action'; answer jsonb; item jsonb; title text; n integer;
  t naturecare_private.seller_pricing_templates;
begin
  if me is null or (naturecare_private.member_id() is null and naturecare_private.supervisor_storefront_user() is null) then
    raise exception 'يتطلب عضوية نشطة';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(61474, pg_catalog.hashtext(me::text));
  if action = 'save' then
    answer := naturecare_private.seller_template_write(me, p, p -> 'limits', p -> 'values');
  elsif action = 'delete' then
    select * into t from naturecare_private.seller_pricing_templates where id = (p ->> 'id')::uuid and actor = me and kind = 'percent';
    if t.id is not null and t.version::text is distinct from p ->> 'version' then
      answer := pg_catalog.jsonb_build_object('status', 'template_changed', 'template', naturecare_private.seller_template_card(t));
    else
      delete from naturecare_private.seller_pricing_templates where id = t.id;
    end if;
  elsif action = 'import' then
    if pg_catalog.jsonb_typeof(p -> 'items') is distinct from 'array' or pg_catalog.jsonb_array_length(p -> 'items') > 60 then raise exception 'راجعي القوالب'; end if;
    for item in select value from pg_catalog.jsonb_array_elements(p -> 'items') loop
      insert into naturecare_private.seller_template_imports(actor, source) values (me, item ->> 'source') on conflict do nothing;
      get diagnostics n = row_count;
      continue when n = 0 or naturecare_private.valid_rate_tiers(item -> 'limits', item -> 'values') is not true;
      title := left(coalesce(nullif(btrim(pg_catalog.regexp_replace(item ->> 'name', '[[:cntrl:]]', ' ', 'g')), ''), 'قالب محفوظ'), 40);
      if item ->> 'kind' = 'amount' then
        insert into naturecare_private.seller_pricing_templates(id, actor, kind, name, limits, tier_values)
          values (pg_catalog.gen_random_uuid(), me, 'amount', title, item -> 'limits', item -> 'values');
        continue;
      end if;
      continue when exists (select 1 from naturecare_private.seller_pricing_templates x where x.actor = me and x.kind = 'percent'
        and lower(x.name) = lower(title) and x.limits = item -> 'limits' and x.tier_values = item -> 'values');
      n := 2;
      while exists (select 1 from naturecare_private.seller_pricing_templates x where x.actor = me and x.kind = 'percent' and lower(x.name) = lower(title)) loop
        title := left(coalesce(nullif(btrim(item ->> 'name'), ''), 'قالب محفوظ'), 36) || ' ' || n;
        n := n + 1;
      end loop;
      insert into naturecare_private.seller_pricing_templates(id, actor, name, limits, tier_values)
        values (pg_catalog.gen_random_uuid(), me, title, item -> 'limits', item -> 'values');
    end loop;
  else
    raise exception 'راجعي العملية';
  end if;
  return public.seller_pricing_desk() || coalesce(answer, '{"status":"ok"}'::jsonb);
end $function$;

drop function public.seller_auto_run();
drop function naturecare_private.follow_auto_template();
drop function naturecare_private.seller_auto_stop(uuid,text);
drop function naturecare_private.note_new_product();
drop function naturecare_private.seller_auto_price(uuid,uuid);
drop function naturecare_private.seller_auto_pending(uuid,uuid);
drop function naturecare_private.seller_auto_note_available();
drop function naturecare_private.seller_auto_try(uuid,uuid);
drop function naturecare_private.seller_auto_close();
drop function naturecare_private.seller_auto_job_schedule();
drop function naturecare_private.seller_auto_job_unschedule();
drop procedure naturecare_private.seller_auto_tick(integer);
drop function naturecare_private.seller_auto_state(uuid);
drop function public.seller_auto_pricing_set(jsonb);
drop table naturecare_private.new_products;
drop table naturecare_private.seller_auto_plans;
drop table naturecare_private.seller_auto_results;
drop table naturecare_private.seller_auto_pricing;
do $$ begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    delete from supabase_migrations.schema_migrations where version = '20261225213000';
  end if;
end $$;
notify pgrst, 'reload schema';
commit;
