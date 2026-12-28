-- The prices of several products in one table, reviewed before they are saved (console finding 37).
--
-- Why: a new price list meant opening each product, its fifth tab and its save, one after another, without ever seeing the prices
-- together. The product's own save cannot serve: it takes the whole product, writes its pictures again, and overwrites
-- what somebody else changed in the meantime.
--
-- What: admin_product_prices_save(items, request, preview) for up to 100 products. An item is
-- {id, set: {the typed prices}, was: {the prices as the screen read them}}; the prices are price, price_usd, cost,
-- cost_usd, fx (the price in pounds follows the dollar) and profit_cap (the marketer's ceiling, a percentage).
--   * Each product is one write or none. A price that changed since the screen read it refuses its product, not the others.
--   * The review (p_preview, the default) makes the same writes and takes them back, so its refusals and its new values are
--     those of the save. It also says what the new price does to the offer that reaches the product now, to the company's
--     margin, and to the teams whose fixed profit no longer fits their limits and who stop selling the product.
--   * The rules are the product's own save's, moved into three functions that both call: product_amounts_ok,
--     product_automatic_price, check_product_shown. The triggers do the rest as always: the options take their product's
--     prices, the teams' fixed profits are counted again, the history gets its row, the apps read the change.
--   * A request saves once; the same request again gives the same answer (a save deletes the answers older than two
--     days, so the last ones stay until the next save).
--   * Left out: the pieces per order and the points (not prices), and an option of a product, whose price is its product's.
--     A box and its sachets are two products with two prices, as in their own files.
--
-- Locks: after the catalogue's own two, the products and their options, all before the first write (product_prices_lock). An
-- order of the office that is edited takes each product of its lines as they come and not the catalogue's lock, so no order
-- of ours is safe with it: whoever waits a fifth of a second here lets go of every product and starts again, and neither is
-- stopped by a deadlock.
--
-- To go back: run the two blocks at the end with the values of «old» and «new» exchanged, then
--   delete from naturecare_private.console_rpc_access where rpc = 'admin_product_prices_save';
--   drop function public.admin_product_prices_save(jsonb, uuid, boolean), naturecare_private.product_prices(public.products),
--     naturecare_private.product_amounts_ok(numeric, numeric, numeric, numeric),
--     naturecare_private.product_automatic_price(numeric), naturecare_private.check_product_shown(uuid),
--     naturecare_private.product_prices_lock(uuid[]);
--   drop table naturecare_private.console_price_saves;
-- The prices stay as they were saved.

create table naturecare_private.console_price_saves (
  actor uuid not null,
  request_id uuid not null,
  asked jsonb not null,
  answer jsonb,
  created_at timestamptz not null default now(),
  primary key (actor, request_id)
);
alter table naturecare_private.console_price_saves enable row level security;
revoke all on naturecare_private.console_price_saves from public, anon, authenticated;

create function naturecare_private.product_amounts_ok(p_price numeric, p_cost numeric, p_price_usd numeric, p_cost_usd numeric) returns boolean
language sql immutable set search_path = '' as $$
  select p_price is not null and p_cost is not null and least(p_price, p_cost, p_price_usd, p_cost_usd) >= 0
    and greatest(p_price, p_cost, p_price_usd, p_cost_usd) <= 9999999999.99
$$;

create function naturecare_private.product_automatic_price(p_price_usd numeric) returns numeric
language plpgsql stable security definer set search_path = '' as $$
declare syp numeric;
begin
  select round(p_price_usd * value::numeric, 2) into syp from public.settings where key = 'usd_exchange_rate';
  if syp is null then raise exception 'يلزم سعر الدولار وسعر الصرف للتسعير الآلي'; end if;
  return syp;
end $$;

-- What a product the marketers see must have; a price list may take away its ceiling.
create function naturecare_private.check_product_shown(p_id uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.products p join public.product_categories c on c.id = p.category_id
      where p.id = p_id and c.active and p.active and p.marketer_profit_cap is not null) or not exists (select 1 from public.commerce_settings) then
    raise exception 'للنشر: منتج وصنف فعالان وسقف ربح وحدود مشرفة محددة'; end if;
end $$;

-- A product of the first days carries the mark of an automatic price without a price in dollars: its price is typed.
create function naturecare_private.product_prices(p public.products) returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('price', p.price, 'price_usd', p.price_usd, 'cost', p.cost, 'cost_usd', p.cost_usd,
    'fx', not p.manual_prices and p.price_usd is not null, 'profit_cap', p.marketer_profit_cap)
$$;

-- Takes the products and their options for a new price, all of them or none: an order may go on reading them.
create function naturecare_private.product_prices_lock(p_products uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare patience text := current_setting('lock_timeout'); give_up timestamptz := clock_timestamp() + interval '5 seconds';
begin
  loop
    begin
      perform set_config('lock_timeout', '200ms', true);
      perform 1 from public.products where id = any(p_products) or family_id = any(p_products) order by id for no key update;
      perform set_config('lock_timeout', patience, true);
      return;
    exception when lock_not_available or deadlock_detected then
      if clock_timestamp() > give_up then
        raise sqlstate 'PT409' using message = 'أحد هذه المنتجات في طلب قيد التعديل الآن؛ إعادة المحاولة بعد لحظات'; end if;
    end;
    perform pg_sleep(0.02 + 0.03 * random());
  end loop;
end $$;

create function public.admin_product_prices_save(p_items jsonb, p_request uuid default null, p_preview boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.current_business_auth_id(); names constant text[] := array['price', 'price_usd', 'cost', 'cost_usd', 'fx', 'profit_cap'];
  preview boolean := coalesce(p_preview, true); kept naturecare_private.console_price_saves; results jsonb[] := '{}'; r record;
  p public.products; q public.products; before jsonb; wanted jsonb; was jsonb; changes jsonb; state text; why text; main uuid;
  offer_before jsonb; offer_after jsonb; stopped integer; stopped_before integer; result jsonb;
begin
  if not public.is_admin() then raise sqlstate 'PT403' using message = 'غير مسموح'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' then raise sqlstate 'PT400' using message = 'قائمة الأسعار غير صالحة'; end if;
  if jsonb_array_length(p_items) = 0 then raise sqlstate 'PT400' using message = 'لم يُحدَّد أي منتج'; end if;
  if jsonb_array_length(p_items) > 100 then raise sqlstate 'PT400' using message = 'الحد 100 منتج في المرة الواحدة'; end if;
  -- The price goes with every item as it was read: an automatic one moves with the exchange rate, which nobody typed here.
  if exists (select 1 from jsonb_array_elements(p_items) x where case when jsonb_typeof(x -> 'set') = 'object' and jsonb_typeof(x -> 'was') = 'object' then
        not pg_input_is_valid(coalesce(x ->> 'id', ''), 'uuid') or not (x -> 'was') ? 'price'
        or exists (select 1 from jsonb_each((x -> 'was') || (x -> 'set')) v where v.key <> all(names) or jsonb_typeof(v.value) in ('array', 'object'))
        or exists (select 1 from jsonb_object_keys(x -> 'set') k where not (x -> 'was') ? k)
      else true end) then raise sqlstate 'PT400' using message = 'قائمة الأسعار غير صالحة'; end if;
  if (select count(distinct (x ->> 'id')::uuid) from jsonb_array_elements(p_items) x) < jsonb_array_length(p_items) then
    raise sqlstate 'PT400' using message = 'تكرّر منتج في القائمة'; end if;

  if not preview then
    if p_request is null then raise sqlstate 'PT400' using message = 'معرف العملية مطلوب'; end if;
    delete from naturecare_private.console_price_saves where (actor, request_id) in (select x.actor, x.request_id
      from naturecare_private.console_price_saves x where x.created_at < now() - interval '2 days' for update skip locked);
    -- The same request twice at once: the second waits here for the first to end.
    insert into naturecare_private.console_price_saves(actor, request_id, asked) values (me, p_request, p_items) on conflict do nothing;
    if not found then
      select * into kept from naturecare_private.console_price_saves x where x.actor = me and x.request_id = p_request;
      if kept.asked is distinct from p_items then raise sqlstate 'PT409' using message = 'معرف العملية استُخدم لبيانات مختلفة'; end if;
      return kept.answer;
    end if;
  end if;
  -- The order every writer of the catalogue takes them in.
  perform pg_advisory_xact_lock(61371, 1);
  perform pg_advisory_xact_lock(61372, 1);
  perform naturecare_private.product_prices_lock(array(select (x ->> 'id')::uuid from jsonb_array_elements(p_items) x));

  for r in select x.n, (x.item ->> 'id')::uuid id, x.item -> 'set' typed, x.item -> 'was' was
      from jsonb_array_elements(p_items) with ordinality x(item, n) order by (x.item ->> 'id')::uuid loop
    state := 'refused'; why := null; main := null; changes := '[]'; q := null; offer_before := null; offer_after := null; stopped := 0; before := null;
    select * into p from public.products where id = r.id;
    if p.id is null then why := 'المنتج غير موجود';
    elsif p.family_id is not null then why := 'السعر واحد لكل خيارات المنتج؛ يُعدَّل من المنتج الأساسي'; main := p.family_id;
    else
      before := naturecare_private.product_prices(p);
      begin
        -- Numbers as numbers, whether the screen sent them typed or read («10» is 10.00).
        select coalesce(jsonb_object_agg(v.key, case when v.key = 'fx' then to_jsonb((v.value #>> '{}')::boolean) else to_jsonb(nullif(v.value #>> '{}', '')::numeric) end), '{}')
          into wanted from jsonb_each(r.typed) v;
        select coalesce(jsonb_object_agg(v.key, case when v.key = 'fx' then to_jsonb((v.value #>> '{}')::boolean) else to_jsonb(nullif(v.value #>> '{}', '')::numeric) end), '{}')
          into was from jsonb_each(r.was) v;
        if before @> wanted then state := 'already';
        elsif not before @> was then why := 'تغيّر سعر المنتج بعد فتح الجدول؛ يلزم تحديثه قبل الحفظ';
        else
          wanted := before || wanted;
          if coalesce((wanted ->> 'fx')::boolean, false) then
            if wanted -> 'price' is distinct from before -> 'price' then
              raise exception 'سعر الليرة يُحسب آليًا من سعر الدولار؛ يلزم تعديل سعر الدولار أو إيقاف الحساب الآلي'; end if;
            wanted := wanted || jsonb_build_object('price', naturecare_private.product_automatic_price((wanted ->> 'price_usd')::numeric));
          end if;
          if not naturecare_private.product_amounts_ok((wanted ->> 'price')::numeric, (wanted ->> 'cost')::numeric, (wanted ->> 'price_usd')::numeric,
            (wanted ->> 'cost_usd')::numeric) then raise exception 'راجع أسعار المنتج وتكلفته'; end if;
          if (wanted ->> 'profit_cap')::numeric not between 0 and 1000 then raise exception 'سقف إضافة المسوّقة من 0 إلى 1000٪'; end if;
          offer_before := naturecare_private.offer_for(p.id);
          select count(*) into stopped_before from public.team_product_margins m where m.product_id = p.id and m.pin_blocked;
          update public.products set price = (wanted ->> 'price')::numeric, price_usd = (wanted ->> 'price_usd')::numeric, cost = (wanted ->> 'cost')::numeric,
            cost_usd = (wanted ->> 'cost_usd')::numeric, manual_prices = not coalesce((wanted ->> 'fx')::boolean, false),
            marketer_profit_cap = (wanted ->> 'profit_cap')::numeric where id = p.id returning * into q;
          if q.app_published then perform naturecare_private.check_product_shown(q.id); end if;
          offer_after := naturecare_private.offer_for(p.id);
          select count(*) - stopped_before into stopped from public.team_product_margins m where m.product_id = p.id and m.pin_blocked;
          select coalesce(jsonb_agg(jsonb_build_object('field', f, 'old', before -> f, 'new', naturecare_private.product_prices(q) -> f) order by n), '[]')
            into changes from unnest(names) with ordinality x(f, n) where before -> f is distinct from naturecare_private.product_prices(q) -> f;
          state := case when changes = '[]' then 'already' when preview then 'ready' else 'done' end;
          -- The review made the write to see what comes of it; this takes it back.
          if preview then raise sqlstate 'NC001'; end if;
        end if;
      exception
        when sqlstate 'NC001' then null;
        when others then
          if sqlstate ~ '^(40|53|55|57)' then raise; end if;
          state := 'refused'; changes := '[]'; q := null; offer_before := null; offer_after := null; stopped := 0;
          why := case when sqlstate ~ '^22' then 'راجع أسعار المنتج وتكلفته' when sqlstate = 'P0001' and sqlerrm ~ '[ء-ي]' then sqlerrm
            else 'تعذّر حفظ أسعار هذا المنتج' end;
      end;
    end if;
    results[r.n] := jsonb_build_object('id', r.id, 'name', p.name, 'state', state, 'reason', why, 'main_id', main, 'changes', changes, 'current', before,
      'options', case when p.id is null or p.family_id is not null or p.option_value is null then 0
        else (select count(*) from public.products x where x.id = p.id or x.family_id = p.id) end,
      'margin_old', case when main is null then p.price - p.cost end, 'margin_new', q.price - q.cost, 'below_cost', coalesce(q.price < q.cost, false)
        or coalesce((offer_after ->> 'admin_price')::numeric < q.cost, false),
      'offer', case when offer_before is not null then jsonb_build_object('title', offer_before ->> 'title', 'old', offer_before -> 'admin_price',
        'new', offer_after -> 'admin_price') end, 'teams_stopped', greatest(stopped, 0));
  end loop;
  select jsonb_build_object('preview', preview, 'rate', (select s.value::numeric from public.settings s where s.key = 'usd_exchange_rate'),
      'ready', count(*) filter (where x ->> 'state' = 'ready'), 'done', count(*) filter (where x ->> 'state' = 'done'),
      'already', count(*) filter (where x ->> 'state' = 'already'), 'refused', count(*) filter (where x ->> 'state' = 'refused'),
      'results', jsonb_agg(x order by n)) into result from unnest(results) with ordinality y(x, n);
  if not preview then update naturecare_private.console_price_saves x set answer = result where x.actor = me and x.request_id = p_request; end if;
  return result;
end $$;

revoke all on function naturecare_private.product_amounts_ok(numeric, numeric, numeric, numeric), naturecare_private.product_automatic_price(numeric),
  naturecare_private.check_product_shown(uuid), naturecare_private.product_prices(public.products),
  naturecare_private.product_prices_lock(uuid[]) from public, anon, authenticated;
revoke all on function public.admin_product_prices_save(jsonb, uuid, boolean) from public, anon;
grant execute on function public.admin_product_prices_save(jsonb, uuid, boolean) to authenticated;
insert into naturecare_private.console_rpc_access(rpc, section, write_required) values ('admin_product_prices_save', 'catalogue', true);

-- The product's own save calls the same rules.
do $migration$
declare src text := pg_get_functiondef('public.commerce_save_product_before_options(uuid,boolean,jsonb)'::regprocedure);
  old text[] := array[$q$    or syp is null or cost_syp is null or least(syp,cost_syp,usd,usd_cost)<0
    or greatest(syp,cost_syp,usd,usd_cost)>9999999999.99 then raise$q$, $q$  select round(usd*value::numeric,2) into syp from public.settings where key='usd_exchange_rate';
  if syp is null then raise exception 'يلزم سعر الدولار وسعر الصرف للتسعير الآلي'; end if;$q$];
  new text[] := array[$q$    or not naturecare_private.product_amounts_ok(syp,cost_syp,usd,usd_cost) then raise$q$, $q$  syp := naturecare_private.product_automatic_price(usd);$q$];
begin
  for i in 1..2 loop
    if length(src) - length(replace(src, old[i], '')) <> length(old[i]) then raise exception 'unexpected definition of commerce_save_product_before_options'; end if;
    src := replace(src, old[i], new[i]);
  end loop;
  execute src;
end $migration$;

do $migration$
declare src text := pg_get_functiondef('naturecare_private.commerce_save(text,uuid,jsonb)'::regprocedure);
  old text := $q$  if (p_data->>'published')::boolean and (not exists(select 1 from public.products p join public.product_categories c on c.id=p.category_id
    where p.id=p_id and c.active and p.active and p.marketer_profit_cap is not null) or not exists(select 1 from public.commerce_settings)) then
   raise exception 'للنشر: منتج وصنف فعالان وسقف ربح وحدود مشرفة محددة'; end if;$q$;
  new text := $q$  if (p_data->>'published')::boolean then perform naturecare_private.check_product_shown(p_id); end if;$q$;
begin
  if length(src) - length(replace(src, old, '')) <> length(old) then raise exception 'unexpected definition of commerce_save'; end if;
  execute replace(src, old, new);
end $migration$;

notify pgrst, 'reload schema';
