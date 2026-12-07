-- Louay, 2026-12-07 (docs/offers-variants-plan.ar.md, phase 3): product options (colour, flavour, size…).
-- The owner's rules: one price for every option of a product, without exception; each option has its own stock, image
-- and barcode; a sold-out option shows disabled. Each option is its own product linked to the family's first product
-- (family_id), so stock, transfers, invoices, returns, collection and every order line keep working per product. An
-- option's name carries its value («ماء الورد · 100 مل») in orders, stock and invoices without touching those screens.
-- The family's terms (price, cost, cap, points, category, texts, publication) live on the first product and are copied
-- to every option on each write, so no option can ever take a price of its own.
begin;

alter table public.products
  add column family_id uuid references public.products(id),
  add column family_name text constraint products_family_name check (family_name is null or length(family_name) between 1 and 240),
  add column option_name text constraint products_option_name check (option_name is null or length(option_name) between 1 and 30),
  add column option_value text constraint products_option_value check (option_value is null or length(option_value) between 1 and 40),
  add column option_swatch text constraint products_option_swatch check (option_swatch is null or option_swatch ~ '^#[0-9A-Fa-f]{6}$'),
  add column option_position integer not null default 0;
-- A product stands alone, or it is a member of a family with the family's title, the option's name and its own value.
alter table public.products add constraint products_family_shape check (
  (family_id is null and family_name is null and option_name is null and option_value is null)
  or (family_name is not null and option_name is not null and option_value is not null));
alter table public.products add constraint products_family_not_self check (family_id is distinct from id);
create index products_family on public.products(family_id) where family_id is not null;
create unique index products_family_value on public.products((coalesce(family_id, id)), lower(option_value)) where option_value is not null;

-- The terms every option shares with its family.
create function naturecare_private.family_terms(p public.products) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('family_name', p.family_name, 'option_name', p.option_name, 'price', p.price, 'price_usd', p.price_usd,
    'cost', p.cost, 'cost_usd', p.cost_usd, 'manual_prices', p.manual_prices, 'marketer_profit_cap', p.marketer_profit_cap,
    'max_order_qty', p.max_order_qty, 'marketer_points', p.marketer_points, 'supervisor_points', p.supervisor_points,
    'category_id', p.category_id, 'sales_unit', p.sales_unit, 'description', p.description, 'summary', p.summary, 'usage', p.usage,
    'ingredients', p.ingredients, 'warnings', p.warnings, 'tags', to_jsonb(p.tags), 'app_published', p.app_published)
$$;

-- Before any write: an option takes its family's terms, and every member's name is the family title and its value.
create function naturecare_private.product_family_terms() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r public.products;
begin
  if new.family_id is not null then
    select * into r from public.products where id = new.family_id;
    if r.id is null or r.family_id is not null or r.option_value is null then
      raise exception 'الخيار يتبع منتجاً أصلياً له خيارات';
    end if;
    new := jsonb_populate_record(new, naturecare_private.family_terms(r));
    if new.archived_at is not null then new.app_published := false; end if;
  end if;
  if new.option_value is not null then new.name := new.family_name || ' · ' || new.option_value; end if;
  return new;
end $$;
create trigger nc_family_terms before insert or update on public.products
  for each row execute function naturecare_private.product_family_terms();

-- After the family's first product changes its terms, every option rereads them (the trigger above copies them).
create function naturecare_private.product_family_sync() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.family_id is null and new.option_value is not null
    and naturecare_private.family_terms(new) is distinct from naturecare_private.family_terms(old) then
    update public.products set family_id = family_id where family_id = new.id;
  end if;
  return null;
end $$;
create trigger nc_family_sync after update on public.products
  for each row execute function naturecare_private.product_family_sync();

-- Team margins follow the family too: a margin set on an option is set on the family's first product, which passes it to
-- every option. Only the passing itself (naturecare.family_sync) writes an option's margin.
create function naturecare_private.family_margins_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare fam uuid;
begin
  if coalesce(current_setting('naturecare.family_sync', true), '') = 'on' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  select family_id into fam from public.products where id = case when tg_op = 'DELETE' then old.product_id else new.product_id end;
  if fam is null then return case when tg_op = 'DELETE' then old else new end; end if;
  if tg_op <> 'DELETE' then
    insert into public.team_product_margins(team_id, product_id, margin) values (new.team_id, fam, new.margin)
    on conflict (team_id, product_id) do update set margin = excluded.margin;
  end if;
  return null;
end $$;
create trigger nc_family_margins_guard before insert or update or delete on public.team_product_margins
  for each row execute function naturecare_private.family_margins_guard();

create function naturecare_private.family_margins_mirror() returns trigger
language plpgsql security definer set search_path = '' as $$
declare pid uuid := case when tg_op = 'DELETE' then old.product_id else new.product_id end;
  team uuid := case when tg_op = 'DELETE' then old.team_id else new.team_id end;
  previous text := coalesce(current_setting('naturecare.family_sync', true), '');
begin
  if not exists(select 1 from public.products where family_id = pid) then return null; end if;
  perform set_config('naturecare.family_sync', 'on', true);
  delete from public.team_product_margins t using public.products p where p.family_id = pid and t.product_id = p.id and t.team_id = team;
  if tg_op <> 'DELETE' then
    insert into public.team_product_margins(team_id, product_id, margin) select team, p.id, new.margin from public.products p where p.family_id = pid;
  end if;
  perform set_config('naturecare.family_sync', previous, true);
  return null;
end $$;
create trigger nc_family_margins_mirror after insert or update or delete on public.team_product_margins
  for each row execute function naturecare_private.family_margins_mirror();

-- The family as the console edits it.
create function naturecare_private.product_family(p_root uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'family_name', coalesce(r.family_name, r.name), 'option_name', r.option_name,
    'options', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'value', p.option_value, 'swatch', p.option_swatch,
        'position', p.option_position, 'barcode', p.barcode, 'active', p.active,
        'stock', (select coalesce(sum(s.qty), 0) from public.stock s where s.product_id = p.id),
        'media', (select count(*) from public.product_media m where m.product_id = p.id),
        'used', exists(select 1 from public.order_items i where i.product_id = p.id))
      order by p.option_position, p.option_value) from public.products p
      where (p.id = r.id or p.family_id = r.id) and p.option_value is not null), '[]'::jsonb))
  from public.products r where r.id = p_root
$$;

-- An option leaves its family: deleted when nothing refers to it and its stock is empty, otherwise kept as an archived
-- product under its full name, so its orders, invoices and movements keep their history.
create function naturecare_private.family_drop_option(p_option uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare previous text := coalesce(current_setting('naturecare.family_sync', true), '');
begin
  if not exists(select 1 from public.stock where product_id = p_option and qty <> 0) then
    begin
      perform set_config('naturecare.family_sync', 'on', true);
      delete from public.team_product_margins where product_id = p_option;
      delete from public.products where id = p_option;
      perform set_config('naturecare.family_sync', previous, true);
      return;
    exception when foreign_key_violation then
      perform set_config('naturecare.family_sync', previous, true);
    end;
  end if;
  update public.products set family_id = null, family_name = null, option_name = null, option_value = null, option_swatch = null,
    option_position = 0, archived_at = coalesce(archived_at, now()), app_published = false
  where id = p_option;
end $$;

create function public.admin_product_options(p_product uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare root uuid;
begin
  if not public.is_admin() then raise exception 'غير مسموح: خيارات المنتج للإدارة'; end if;
  select coalesce(family_id, id) into root from public.products where id = p_product;
  if root is null then raise exception 'المنتج غير موجود'; end if;
  return naturecare_private.product_family(root);
end $$;

-- Saves a product's options in the order given. The product itself stays one of them; options without an id are new
-- products taking the family's terms and team margins; options left out leave the family. An empty list removes the
-- options and the product stands alone again.
create function public.admin_save_product_options(p_product uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare root public.products; o jsonb; n integer; i integer := 0; kept uuid[] := '{}'; target uuid; val text; sw text; code text;
  title text; nm text; taken text; previous text;
begin
  if not public.is_admin() then raise exception 'غير مسموح: خيارات المنتج للإدارة'; end if;
  perform pg_advisory_xact_lock(61371, 1);
  select * into root from public.products where id = p_product for update;
  if root.id is null then raise exception 'المنتج غير موجود'; end if;
  if root.family_id is not null then select * into root from public.products where id = root.family_id for update; end if;
  if jsonb_typeof(p) is distinct from 'object' or jsonb_typeof(coalesce(p -> 'options', '[]'::jsonb)) <> 'array' then
    raise exception 'قيمة غير صالحة في الخيارات';
  end if;
  n := jsonb_array_length(coalesce(p -> 'options', '[]'::jsonb));

  if n = 0 then
    for target in select id from public.products where family_id = root.id loop perform naturecare_private.family_drop_option(target); end loop;
    if root.option_value is not null then
      update public.products set family_name = null, option_name = null, option_value = null, option_swatch = null, option_position = 0,
        name = root.family_name where id = root.id;
    end if;
    return naturecare_private.product_family(root.id);
  end if;

  if root.archived_at is not null then raise exception 'المنتج المؤرشف لا تُضاف له خيارات؛ ألغِ الأرشفة أولاً'; end if;
  nm := btrim(coalesce(p ->> 'option_name', ''));
  if length(nm) not between 1 and 30 then raise exception 'اسم الخيار مطلوب (مثل اللون أو الحجم) ولا يتجاوز 30 حرفاً'; end if;
  title := btrim(coalesce(nullif(btrim(p ->> 'family_name'), ''), root.family_name, root.name));
  if length(title) not between 1 and 240 then raise exception 'راجع اسم المنتج'; end if;
  if n not between 2 and 30 then raise exception 'من خيارين إلى 30 خياراً'; end if;
  if not exists(select 1 from jsonb_array_elements(p -> 'options') e where e ->> 'id' = root.id::text) then
    raise exception 'المنتج نفسه يبقى أحد خياراته';
  end if;
  for o in select value from jsonb_array_elements(p -> 'options') loop
    if jsonb_typeof(o) <> 'object' then raise exception 'قيمة غير صالحة في الخيارات'; end if;
    val := regexp_replace(btrim(coalesce(o ->> 'value', '')), '\s+', ' ', 'g');
    if length(val) not between 1 and 40 then raise exception 'قيمة كل خيار مطلوبة ولا تتجاوز 40 حرفاً'; end if;
    if nullif(o ->> 'swatch', '') is not null and (o ->> 'swatch') !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'لون الخيار «%» غير صالح', val; end if;
    code := naturecare_private.clean_barcode(o ->> 'barcode');
    if code is not null and code !~ '^[0-9A-Za-z._/+-]{4,64}$' then
      raise exception 'الباركود من 4 إلى 64 رمزاً: أرقام أو حروف لاتينية دون مسافات';
    end if;
    if nullif(o ->> 'id', '') is not null and not exists(select 1 from public.products x where x.id = (o ->> 'id')::uuid
        and (x.id = root.id or x.family_id = root.id)) then
      raise exception 'الخيار «%» ليس من هذا المنتج', val;
    end if;
  end loop;
  if (select count(distinct lower(regexp_replace(btrim(e ->> 'value'), '\s+', ' ', 'g'))) from jsonb_array_elements(p -> 'options') e) <> n then
    raise exception 'لكل خيار قيمة مختلفة';
  end if;
  if (select count(*) - count(distinct nullif(e ->> 'id', '')) - count(*) filter (where nullif(e ->> 'id', '') is null)
      from jsonb_array_elements(p -> 'options') e) <> 0 then
    raise exception 'خيار مكرر في القائمة';
  end if;
  if (select count(c) <> count(distinct c) from (select naturecare_private.clean_barcode(e ->> 'barcode') c from jsonb_array_elements(p -> 'options') e) x) then
    raise exception 'لكل خيار باركود مختلف';
  end if;

  -- Options left out leave first, so their values and barcodes are free for the others.
  for target in select id from public.products where family_id = root.id
      and id::text not in (select coalesce(e ->> 'id', '') from jsonb_array_elements(p -> 'options') e) loop
    perform naturecare_private.family_drop_option(target);
  end loop;
  -- Values move freely between options inside one save.
  update public.products set option_value = '~' || id::text where family_id = root.id;
  update public.products set family_name = title, option_name = nm, option_value = '~' || id::text where id = root.id;

  for o in select value from jsonb_array_elements(p -> 'options') loop
    val := regexp_replace(btrim(o ->> 'value'), '\s+', ' ', 'g');
    sw := nullif(o ->> 'swatch', '');
    code := naturecare_private.clean_barcode(o ->> 'barcode');
    target := nullif(o ->> 'id', '')::uuid;
    if code is not null then
      select name into taken from public.products where barcode = code and id is distinct from target;
      if taken is not null then raise exception 'هذا الباركود مسجّل للمنتج «%»', taken; end if;
    end if;
    if target is null then
      target := gen_random_uuid();
      insert into public.products(id, name, price, cost, family_id, option_value, option_swatch, option_position, barcode, active)
      values (target, title, root.price, root.cost, root.id, val, sw, i, code, coalesce((o ->> 'active')::boolean, true));
      previous := coalesce(current_setting('naturecare.family_sync', true), '');
      perform set_config('naturecare.family_sync', 'on', true);
      insert into public.team_product_margins(team_id, product_id, margin)
        select team_id, target, margin from public.team_product_margins where product_id = root.id;
      perform set_config('naturecare.family_sync', previous, true);
    else
      update public.products set option_value = val, option_swatch = sw, option_position = i,
        barcode = case when o ? 'barcode' then code else barcode end,
        active = case when target = root.id or not (o ? 'active') then active else (o ->> 'active')::boolean end
      where id = target;
    end if;
    kept := kept || target;
    i := i + 1;
  end loop;
  return naturecare_private.product_family(root.id);
end $$;

-- The console edits the family through its first product: its name is the family title (the console may send the full
-- name back), and archiving it archives the family. An option's own save keeps its barcode, media and stock, while the
-- trigger keeps its terms equal to the family's.
alter function public.commerce_save_product(uuid, boolean, jsonb) rename to commerce_save_product_before_options;
revoke all on function public.commerce_save_product_before_options(uuid, boolean, jsonb) from public, anon, authenticated;
create function public.commerce_save_product(p_id uuid, p_create boolean, p_data jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare pr public.products; result uuid; title text;
begin
  select * into pr from public.products where id = p_id;
  result := public.commerce_save_product_before_options(p_id, p_create, p_data);
  if pr.id is not null and pr.family_id is null and pr.option_value is not null then
    title := btrim(coalesce(p_data ->> 'name', ''));
    if right(title, length(' · ' || pr.option_value)) = ' · ' || pr.option_value then
      title := btrim(left(title, length(title) - length(' · ' || pr.option_value)));
    end if;
    if length(title) between 1 and 240 then update public.products set family_name = title where id = pr.id; end if;
    if p_data ? 'archived' then
      update public.products set archived_at = (select archived_at from public.products where id = pr.id) where family_id = pr.id;
    end if;
  end if;
  return result;
end $$;

-- The marketer catalogue: one card per family, carrying its options (each a full product document with its value, its
-- colour and whether it is in stock). Collections and related products point to the family's card.
create function naturecare_private.with_options(p_doc jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  with e as (
    select x.p, x.ord, coalesce(pr.id, (x.p ->> 'id')::uuid) pid, coalesce(pr.family_id, pr.id, (x.p ->> 'id')::uuid) fam, pr.option_value, pr.option_swatch, pr.option_position,
      pr.family_name, pr.option_name,
      (select coalesce(sum(s.qty), 0) from public.stock s where s.product_id = pr.id)
        - (select coalesce(sum(r.qty), 0) from public.stock_reservations r where r.product_id = pr.id) > 0 available
    from jsonb_array_elements(coalesce(p_doc -> 'products', '[]'::jsonb)) with ordinality x(p, ord)
      left join public.products pr on pr.id = (x.p ->> 'id')::uuid),
  m as (
    select e.*, case when option_value is null then pid
      else first_value(pid) over (partition by fam, option_value is null order by (pid = fam) desc, option_position, ord) end card,
      min(ord) over (partition by fam, option_value is null) card_ord
    from e),
  ids as (select pid, card from m),
  cards as (
    select c.card_ord ord, case when c.option_value is null then c.p
      else c.p || jsonb_build_object('name', c.family_name,
        'family', jsonb_build_object('id', c.fam, 'name', c.family_name, 'option_name', c.option_name),
        'options', (select jsonb_agg(x.p || jsonb_build_object('option_value', x.option_value, 'option_swatch', x.option_swatch,
            'available', x.available) order by x.option_position, x.option_value) from m x where x.fam = c.fam and x.option_value is not null))
      end doc
    from m c where c.pid = c.card),
  linked as (
    select ord, doc || jsonb_build_object(
      'complements', coalesce((select jsonb_agg(distinct_ids.card order by distinct_ids.first) from (select i.card, min(r.n) first
          from jsonb_array_elements_text(coalesce(doc -> 'complements', '[]'::jsonb)) with ordinality r(v, n) join ids i on i.pid::text = r.v
          where i.card::text <> doc ->> 'id' group by i.card) distinct_ids), '[]'::jsonb),
      'alternatives', coalesce((select jsonb_agg(distinct_ids.card order by distinct_ids.first) from (select i.card, min(r.n) first
          from jsonb_array_elements_text(coalesce(doc -> 'alternatives', '[]'::jsonb)) with ordinality r(v, n) join ids i on i.pid::text = r.v
          where i.card::text <> doc ->> 'id' group by i.card) distinct_ids), '[]'::jsonb)) doc
    from cards)
  select p_doc || jsonb_build_object(
    'products', coalesce((select jsonb_agg(doc order by ord) from linked), '[]'::jsonb),
    'collections', coalesce((select jsonb_agg(c || jsonb_build_object('product_ids', coalesce((select jsonb_agg(z.card order by z.first)
        from (select i.card, min(r.n) first from jsonb_array_elements_text(coalesce(c -> 'product_ids', '[]'::jsonb)) with ordinality r(v, n)
          join ids i on i.pid::text = r.v group by i.card) z), '[]'::jsonb)) order by k)
      from jsonb_array_elements(coalesce(p_doc -> 'collections', '[]'::jsonb)) with ordinality q(c, k)), '[]'::jsonb))
$$;

alter function public.commerce_catalog() rename to commerce_catalog_before_options;
revoke all on function public.commerce_catalog_before_options() from public, anon, authenticated;
create function public.commerce_catalog() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  return naturecare_private.with_options(public.commerce_catalog_before_options());
end $$;

-- «الأكثر طلباً» and «وصل حديثاً» count a family as one product: its options' sales add up, and it is new while its first
-- product is.
create or replace function naturecare_private.with_rankings(p_products jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
 with r as (select naturecare_private.ranking_settings() s),
 ps as (select e.p, e.ord, (e.p ->> 'id')::uuid pid, coalesce(pr.family_id, pr.id, (e.p ->> 'id')::uuid) fam
   from jsonb_array_elements(coalesce(p_products, '[]'::jsonb)) with ordinality e(p, ord) left join public.products pr on pr.id = (e.p ->> 'id')::uuid),
 fs as (select fam, min(ord) ord from ps group by fam),
 sales as (select coalesce(pr.family_id, pr.id) fam, sum(so.sold) sold
   from naturecare_private.product_sales((select (s ->> 'popular_days')::int from r)) so join public.products pr on pr.id = so.product_id group by 1),
 ranked as (select fs.fam, row_number() over (order by sa.sold desc, fs.ord) rk from fs join sales sa on sa.fam = fs.fam)
 select coalesce(jsonb_agg(ps.p || jsonb_build_object(
   'popular_rank', (select k.rk from ranked k where k.fam = ps.fam and k.rk <= (select (s ->> 'popular_count')::int from r)),
   'fresh', coalesce((select f.published_at from public.products f where f.id = ps.fam)
     > now() - make_interval(days => (select (s ->> 'new_days')::int from r)), false))
  order by ps.ord), '[]'::jsonb)
 from ps
$$;

-- An offer on a product reaches all its options, whichever option was chosen, so the family keeps one price.
create or replace function naturecare_private.offer_covers(f public.product_offers, p public.products) returns boolean
language sql stable security definer set search_path = '' as $$
  select f.scope = 'all' or (f.scope = 'category' and f.category_id = p.category_id)
    or (f.scope = 'products' and exists(select 1 from public.products x where x.id = any(f.product_ids)
      and coalesce(x.family_id, x.id) = coalesce(p.family_id, p.id)))
    or (f.scope = 'collection' and exists(select 1 from public.product_collection_items c join public.products x on x.id = c.product_id
      where c.collection_id = f.collection_id and coalesce(x.family_id, x.id) = coalesce(p.family_id, p.id)))
$$;

revoke all on function naturecare_private.family_terms(public.products), naturecare_private.product_family_terms(),
  naturecare_private.product_family_sync(), naturecare_private.family_margins_guard(), naturecare_private.family_margins_mirror(),
  naturecare_private.product_family(uuid), naturecare_private.family_drop_option(uuid), naturecare_private.with_options(jsonb),
  naturecare_private.with_rankings(jsonb), naturecare_private.offer_covers(public.product_offers, public.products)
  from public, anon, authenticated;
revoke all on function public.admin_product_options(uuid), public.admin_save_product_options(uuid, jsonb),
  public.commerce_save_product(uuid, boolean, jsonb), public.commerce_catalog() from public, anon;
grant execute on function public.admin_product_options(uuid), public.admin_save_product_options(uuid, jsonb),
  public.commerce_save_product(uuid, boolean, jsonb), public.commerce_catalog() to authenticated;

do $section$
begin
  if to_regclass('naturecare_private.console_rpc_access') is null then return; end if;
  insert into naturecare_private.console_rpc_access(rpc, section, write_required) values
    ('admin_product_options', 'catalogue', false), ('admin_save_product_options', 'catalogue', true);
end $section$;

notify pgrst, 'reload schema';
commit;
