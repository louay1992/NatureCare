-- Rollback of 20261227003000_seller_auto_pricing.sql. Run only on the owner's decision, through the normal md5-guarded path, newest
-- migration first (20261227003000, 002000, 001000, 000000). Tested by tests/pricing-showcase-rollback.test.cjs.
-- The pricing of new products and its records leave; every price it wrote stays, as hers.
begin;
set local lock_timeout = '5s';

select naturecare_private.seller_auto_job_unschedule();
drop trigger note_new_product_insert on public.products;
drop trigger note_new_product_update on public.products;
drop trigger follow_auto_template on naturecare_private.seller_pricing_templates;
drop trigger seller_auto_scope_gone on public.product_categories;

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
    'prefs', naturecare_private.seller_prefs(member_id, naturecare_private.supervisor_storefront_user()),
    'templates', coalesce((select pg_catalog.jsonb_agg(naturecare_private.seller_template_card(t) order by t.last_used_at desc nulls last, t.created_at desc, t.id)
      from naturecare_private.seller_pricing_templates t where t.actor = me and t.kind = 'percent'), '[]'::jsonb),
    'applied', coalesce((select pg_catalog.jsonb_object_agg(a.scope, a.doc || pg_catalog.jsonb_build_object('at', a.applied_at))
      from naturecare_private.seller_applied_plans a where a.actor = me and a.member is not distinct from member_id), '{}'::jsonb));
end $function$;
CREATE OR REPLACE FUNCTION naturecare_private.seller_template_write(p_actor uuid, p jsonb, p_limits jsonb, p_values jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare title text := naturecare_private.template_name(p -> 'name'); target uuid := (p ->> 'id')::uuid;
  t naturecare_private.seller_pricing_templates; twin naturecare_private.seller_pricing_templates;
begin
  if target is null then raise exception 'راجعي القالب'; end if;
  if naturecare_private.valid_rate_tiers(p_limits, p_values) is not true then raise exception 'راجعي نسب الشرائح'; end if;
  select * into t from naturecare_private.seller_pricing_templates where id = target;
  if t.id is not null and (t.actor <> p_actor or t.kind <> 'percent') then raise exception 'القالب غير موجود'; end if;
  -- The same new template sent twice.
  if t.id is not null and p ->> 'version' is null and t.name = title and t.limits = p_limits and t.tier_values = p_values then return null; end if;
  if t.id is null and p ->> 'version' is not null then return pg_catalog.jsonb_build_object('status', 'template_gone'); end if;
  if t.id is not null and t.version::text is distinct from p ->> 'version' then
    return pg_catalog.jsonb_build_object('status', 'template_changed', 'template', naturecare_private.seller_template_card(t));
  end if;
  select * into twin from naturecare_private.seller_pricing_templates x
    where x.actor = p_actor and x.kind = 'percent' and lower(x.name) = lower(title) and x.id <> target;
  if twin.id is not null then
    if (p ->> 'replace')::uuid is distinct from twin.id then
      return pg_catalog.jsonb_build_object('status', 'name_taken', 'template', naturecare_private.seller_template_card(twin));
    end if;
    -- She agreed to replace it: the template she named keeps its identity, with the new rates.
    update naturecare_private.seller_pricing_templates set name = title, limits = p_limits, tier_values = p_values,
      version = version + 1, updated_at = pg_catalog.now() where id = twin.id;
    if t.id is not null then delete from naturecare_private.seller_pricing_templates where id = t.id; end if;
  elsif t.id is not null then
    if (t.name, t.limits, t.tier_values) is distinct from (title, p_limits, p_values) then
      update naturecare_private.seller_pricing_templates set name = title, limits = p_limits, tier_values = p_values,
        version = version + case when t.limits = p_limits and t.tier_values = p_values then 0 else 1 end, updated_at = pg_catalog.now() where id = t.id;
    end if;
  else
    if (select count(*) from naturecare_private.seller_pricing_templates x where x.actor = p_actor and x.kind = 'percent') >= 40 then
      raise exception 'مكتبتكِ ممتلئة بأربعين قالباً. احذفي قالباً لا تستعملينه أولاً.';
    end if;
    insert into naturecare_private.seller_pricing_templates(id, actor, name, limits, tier_values) values (target, p_actor, title, p_limits, p_values);
  end if;
  return null;
end $function$;
CREATE OR REPLACE FUNCTION public.marketer_save_profits_bulk(p_rows jsonb, p_replace boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  member uuid := naturecare_private.member_id();
  me uuid;
  total integer;
  changed integer;
  added integer;
begin
  if member is null then
    me := naturecare_private.supervisor_storefront_user();
    if me is null then raise exception 'يتطلب عضوية نشطة'; end if;
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'راجعي قائمة الأرباح'; end if;
  total := jsonb_array_length(p_rows);
  if total not between 1 and 2000 or
     (select count(distinct id) from jsonb_to_recordset(p_rows) as r(id uuid)) <> total then
    raise exception 'راجعي عدد المنتجات أو تكرارها';
  end if;
  if (with catalogue as materialized (
      select (sku->>'id')::uuid as id, (sku->>'price')::numeric as price, (sku->>'max_profit')::numeric as cap
      from jsonb_array_elements(naturecare_private.seller_catalog_of(array(select x.id from jsonb_to_recordset(p_rows) x(id uuid)))->'products') card
      cross join lateral jsonb_array_elements(coalesce(card->'options', jsonb_build_array(card))) sku
      where nullif(sku->'offer','null'::jsonb) is null and nullif(card->'offer','null'::jsonb) is null
        and coalesce(sku->>'available','true') not in ('false','0')
    )
    select count(*) from jsonb_to_recordset(p_rows) as r(id uuid, price numeric, cap numeric, amount numeric, previous numeric)
    join catalogue c on c.id=r.id and c.price=r.price and c.cap=r.cap
    where c.price > 0 and r.amount between 0 and c.cap and round(r.amount,2)=r.amount
      and r.amount::text not in ('NaN','Infinity','-Infinity')
      and (r.previous is null or p_replace is true)
  ) <> total then
    raise exception 'راجعي الأسعار وسقوف الربح وحماية المحفوظ ثم أعيدي المعاينة';
  end if;

  -- An existing preference must still have the reviewed amount (including zero).
  -- Inserts never overwrite a concurrent single-product save. Any mismatch rolls
  -- back the entire selection, including updates already matched.
  if me is not null then
    update naturecare_private.supervisor_saved_profits s set amount=r.amount, saved_base=r.price
    from jsonb_to_recordset(p_rows) r(id uuid, amount numeric, previous numeric, price numeric)
    where s.user_id=me and s.product_id=r.id and s.amount=r.previous and p_replace is true;
    get diagnostics changed = row_count;
    insert into naturecare_private.supervisor_saved_profits(user_id,product_id,amount,saved_base)
    select me,id,amount,price from jsonb_to_recordset(p_rows) r(id uuid, amount numeric, previous numeric, price numeric)
    where previous is null order by id on conflict (user_id,product_id) do nothing;
  else
    update naturecare_private.marketer_saved_profits s set amount=r.amount, saved_base=r.price
    from jsonb_to_recordset(p_rows) r(id uuid, amount numeric, previous numeric, price numeric)
    where s.membership_id=member and s.product_id=r.id and s.amount=r.previous and p_replace is true;
    get diagnostics changed = row_count;
    insert into naturecare_private.marketer_saved_profits(membership_id,product_id,amount,saved_base)
    select member,id,amount,price from jsonb_to_recordset(p_rows) r(id uuid, amount numeric, previous numeric, price numeric)
    where previous is null order by id on conflict (membership_id,product_id) do nothing;
  end if;
  get diagnostics added = row_count;
  if added + changed <> total then raise exception 'تغيّر الربح المحفوظ، أعيدي المعاينة'; end if;
  perform naturecare_private.showcase_offers_settle();
  return public.marketer_profit_preferences();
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
drop function naturecare_private.seller_auto_scope_gone();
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
    delete from supabase_migrations.schema_migrations where version = '20261227003000';
  end if;
end $$;
notify pgrst, 'reload schema';
commit;
