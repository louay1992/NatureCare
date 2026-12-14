-- A protected family can keep either its actual percentage or the original
-- SYP amount per unit. The amount is the promise, the team override is its
-- current quote-compatible rate. No historical invoice or personal profit is
-- repriced. An impossible promise is an explicit state, never a fake rate.
begin;
set local lock_timeout = '5s';

create function naturecare_private.supervisor_reprice_pins(p_team uuid,p_product uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  base numeric;
  pin record;
  limits public.commerce_settings;
  applied numeric;
  blocked boolean;
begin
  select p.price into base from public.products p where p.id=p_product and p.family_id is null;
  if not found then return; end if;
  select * into pin from naturecare_private.supervisor_active_pin(p_team,p_product);
  if not found then
    -- Releasing an impossible promise returns to the ordinary team default.
    -- Otherwise preserve the effective rate as a regular, editable exception.
    delete from public.team_product_margins where team_id=p_team and product_id=p_product and pin_blocked;
    return;
  end if;
  select * into limits from public.commerce_settings where id;
  applied:=case when pin.mode='amount' then naturecare_private.supervisor_amount_rate(base,pin.amount)
                else pin.rate end;
  blocked:=limits.id is null or applied is null or applied not between limits.supervisor_min and limits.supervisor_max
    or naturecare_private.supervisor_unit_price(base,applied) is null
    or (pin.mode='amount' and (
      100*pin.amount not between base*limits.supervisor_min and base*limits.supervisor_max
      or naturecare_private.supervisor_unit_price(base,applied) is distinct from base+pin.amount));
  -- The fallback is the real percentage captured when pinning. As long as
  -- blocked is true it may not be used by a sale, even if within the limits.
  insert into public.team_product_margins as m(team_id,product_id,margin,pin_blocked)
    values(p_team,p_product,coalesce(applied,pin.rate),blocked)
  on conflict(team_id,product_id) do update set margin=excluded.margin,pin_blocked=excluded.pin_blocked
    where (m.margin,m.pin_blocked) is distinct from (excluded.margin,excluded.pin_blocked);
end $$;

-- Admin edits, publication and category moves all reach the root product.
-- Keep snapshots even while a family is unpublished. Newly published members
-- of a pinned category take a single snapshot, never a new one per price edit.
create function naturecare_private.supervisor_pin_product_changed()
returns trigger language plpgsql security definer set search_path = '' as $$
declare owner_team uuid;
begin
  if new.family_id is not null then return new; end if;
  if tg_op='UPDATE' then
    if (new.price,new.category_id,new.app_published,new.active,new.archived_at,new.marketer_profit_cap,new.family_id)
      is not distinct from
       (old.price,old.category_id,old.app_published,old.active,old.archived_at,old.marketer_profit_cap,old.family_id)
      then return new; end if;
    if old.category_id is distinct from new.category_id then
      for owner_team in delete from naturecare_private.supervisor_category_prices
        where product_id=new.id and category_id=old.category_id returning team_id
      loop
        perform naturecare_private.supervisor_reprice_pins(owner_team,new.id);
      end loop;
    end if;
  end if;
  if new.category_id is not null and new.app_published and new.archived_at is null and new.marketer_profit_cap is not null then
    insert into naturecare_private.supervisor_category_prices as saved(team_id,category_id,product_id,amount,rate)
    select c.team_id,c.category_id,new.id,
      case when c.mode='amount' then naturecare_private.supervisor_unit_price(
        new.price,coalesce(m.margin,t.default_margin))-new.price end,
      coalesce(m.margin,t.default_margin)
    from naturecare_private.supervisor_pricing_categories c join public.sales_teams t on t.id=c.team_id
    left join public.team_product_margins m on m.team_id=t.id and m.product_id=new.id
    where c.category_id=new.category_id
    on conflict(team_id,category_id,product_id) do update set amount=excluded.amount,rate=excluded.rate
      where saved.amount is null and excluded.amount is not null;
  end if;
  for owner_team in
    select team_id from naturecare_private.supervisor_pricing_products where product_id=new.id
    union select team_id from naturecare_private.supervisor_category_prices where product_id=new.id
    order by 1
  loop
    perform naturecare_private.supervisor_reprice_pins(owner_team,new.id);
  end loop;
  return new;
end $$;
create trigger nc_supervisor_pin_product_changed after insert or update on public.products
  for each row execute function naturecare_private.supervisor_pin_product_changed();

-- Both tightening and relaxing the limits take effect without an app refresh.
create function naturecare_private.supervisor_pin_limits_changed()
returns trigger language plpgsql security definer set search_path = '' as $$
declare target record;
begin
  for target in
    select team_id,product_id from naturecare_private.supervisor_pricing_products
    union select team_id,product_id from naturecare_private.supervisor_category_prices
    order by 1,2
  loop
    perform naturecare_private.supervisor_reprice_pins(target.team_id,target.product_id);
  end loop;
  return new;
end $$;
create trigger nc_supervisor_pin_limits_changed after update of supervisor_min,supervisor_max on public.commerce_settings
  for each row when ((new.supervisor_min,new.supervisor_max) is distinct from (old.supervisor_min,old.supervisor_max))
  execute function naturecare_private.supervisor_pin_limits_changed();
revoke all on function naturecare_private.supervisor_reprice_pins(uuid,uuid),
  naturecare_private.supervisor_pin_product_changed(),naturecare_private.supervisor_pin_limits_changed()
  from public, anon, authenticated, service_role;

-- Every paid team-price path rejects the same invalid state. No change to a
-- supervisor's own sale or to a previously saved invoice. Offers continue to
-- apply the effective rate to their normal discounted administration base.
create function naturecare_private.team_price_valid(
  base numeric,rate numeric,blocked boolean,lo numeric,hi numeric
) returns boolean language sql immutable set search_path = '' as $$
  select coalesce(not coalesce(blocked,false) and rate between lo and hi
    and naturecare_private.supervisor_unit_price(base,rate) is not null,false)
$$;
revoke all on function naturecare_private.team_price_valid(numeric,numeric,boolean,numeric,numeric)
  from public, anon, authenticated, service_role;

create or replace function naturecare_private.team_margin(p_team uuid,p_product uuid)
returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce(m.margin,t.default_margin) from public.sales_teams t
    join public.products p on p.id=p_product join public.commerce_settings s on s.id
    left join public.team_product_margins m on m.team_id=t.id and m.product_id=p_product
    where t.id=p_team and naturecare_private.team_price_valid(
      p.price,coalesce(m.margin,t.default_margin),m.pin_blocked,s.supervisor_min,s.supervisor_max)
$$;

-- Omit the entire pack if one of its paid products cannot be priced. A null
-- margin from a blocked team must never turn into the administration's price.
create or replace function naturecare_private.combo_list(p_team uuid,p_channel text default 'customer')
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(c.j || jsonb_build_object('price', t.price, 'regular_price', t.regular, 'saving', t.regular - t.price) order by c.n), '[]'::jsonb)
  from jsonb_array_elements(naturecare_private.combo_offers(p_channel)) with ordinality o(f, n)
    cross join lateral (select jsonb_agg(jsonb_build_object('product_id', k ->> 'product_id', 'name', k ->> 'name', 'image', k -> 'image',
        'qty', (k ->> 'qty')::int, 'price', m.price, 'regular_price', m.regular) order by y.i) parts,
        sum(m.price * (k ->> 'qty')::int) price, sum(m.regular * (k ->> 'qty')::int) regular
      from jsonb_array_elements(o.f -> 'parts') with ordinality y(k, i)
        cross join lateral (select case when p_team is null then 0 else naturecare_private.team_margin(p_team, (k ->> 'product_id')::uuid) end mg) g
        cross join lateral (select case when p_team is null then (k ->> 'admin_price')::numeric else
            naturecare_private.supervisor_unit_price((k ->> 'admin_price')::numeric,g.mg) end price,
          case when p_team is null then (k ->> 'regular_admin_price')::numeric else
            naturecare_private.supervisor_unit_price((k ->> 'regular_admin_price')::numeric,g.mg) end regular) m
      having count(m.price)=count(*) and count(m.regular)=count(*)) t
    cross join lateral (select (o.f - 'parts' - 'bundle_price' - 'starts_at' - 'max_per_order') || jsonb_build_object('parts', t.parts) j, o.n) c
$$;

-- Change only the price eligibility test in each existing contract. Fail the
-- migration if the expected pricing expression is absent on this database.
do $guards$
declare item record; src text;
begin
  for item in select * from (values
    ('naturecare_private.family_margins_mirror()'::regprocedure,
     $a$team_product_margins(team_id, product_id, margin) select team, p.id, new.margin$a$,
     $a$team_product_margins(team_id, product_id, margin, pin_blocked) select team, p.id, new.margin, new.pin_blocked$a$),
    ('public.admin_save_product_options(uuid,jsonb)'::regprocedure,
     $a$team_product_margins(team_id, product_id, margin)
        select team_id, target, margin from$a$,
     $a$team_product_margins(team_id, product_id, margin, pin_blocked)
        select team_id, target, margin, pin_blocked from$a$),
    ('public.commerce_catalog_before_club()'::regprocedure,
     $a$coalesce(m.margin,t.default_margin) between s.supervisor_min and s.supervisor_max$a$,
     $a$naturecare_private.team_price_valid(p.price,coalesce(m.margin,t.default_margin),m.pin_blocked,s.supervisor_min,s.supervisor_max)$a$),
    ('naturecare_private.quote_order_before_offers(uuid,uuid,uuid,jsonb)'::regprocedure,
     $a$coalesce(m.margin,t.default_margin) between settings.supervisor_min and settings.supervisor_max$a$,
     $a$naturecare_private.team_price_valid(p.price,coalesce(m.margin,t.default_margin),m.pin_blocked,settings.supervisor_min,settings.supervisor_max)$a$),
    ('public.marketer_product_alternatives(uuid,uuid,integer)'::regprocedure,
     $a$coalesce(m.margin, t.default_margin) between s.supervisor_min and s.supervisor_max$a$,
     $a$naturecare_private.team_price_valid(p.price,coalesce(m.margin,t.default_margin),m.pin_blocked,s.supervisor_min,s.supervisor_max)$a$),
    ('naturecare_private.monthly_activity_rescue(naturecare_private.monthly_activity_open_steps,uuid,boolean)'::regprocedure,
     $a$coalesce(margin.margin,t.default_margin) between cfg.supervisor_min and cfg.supervisor_max$a$,
     $a$naturecare_private.team_price_valid(p.price,coalesce(margin.margin,t.default_margin),margin.pin_blocked,cfg.supervisor_min,cfg.supervisor_max)$a$),
    ('public.personal_order_context_before_offers(uuid)'::regprocedure,
     $a$coalesce(m.margin,t.default_margin) between (select supervisor_min from public.commerce_settings where id) and (select supervisor_max from public.commerce_settings where id)$a$,
     $a$naturecare_private.team_price_valid(p.price,coalesce(m.margin,t.default_margin),m.pin_blocked,(select supervisor_min from public.commerce_settings where id),(select supervisor_max from public.commerce_settings where id))$a$),
    ('public.personal_order_context(uuid)'::regprocedure,
     $a$not marketer or team is not null$a$,
     $a$not marketer or naturecare_private.team_margin(team,p.id) is not null$a$),
    ('naturecare_private.personal_quote_before_free_pieces(uuid,uuid,jsonb)'::regprocedure,
     $a$coalesce(m.margin,t.default_margin) margin into pr$a$,
     $a$coalesce(m.margin,t.default_margin) margin,m.pin_blocked into pr$a$),
    ('naturecare_private.personal_quote_before_free_pieces(uuid,uuid,jsonb)'::regprocedure,
     $a$not (pr.margin between settings.supervisor_min and settings.supervisor_max)$a$,
     $a$not naturecare_private.team_price_valid(pr.price,pr.margin,pr.pin_blocked,settings.supervisor_min,settings.supervisor_max)$a$),
    ('public.captain_catalog_before_offers(uuid)'::regprocedure,
     $a$member is null or (p.app_published and p.marketer_profit_cap is not null)$a$,
     $a$member is null or (p.app_published and p.marketer_profit_cap is not null and naturecare_private.team_margin(team,p.id) is not null)$a$),
    ('public.commerce_team_console(uuid)'::regprocedure,
     $a$where p.active and p.app_published$a$,
     $a$where p.active and p.app_published and not coalesce(m.pin_blocked,false)$a$),
    ('public.supervisor_team_pricing(uuid,text,uuid[],numeric)'::regprocedure,
     $a$coalesce(m.margin, t.default_margin) as rate,$a$,
     $a$coalesce(m.margin, t.default_margin) as rate, m.pin_blocked as pin_blocked,$a$),
    ('public.supervisor_team_pricing(uuid,text,uuid[],numeric)'::regprocedure,
     $a$case when rate between s.supervisor_min and s.supervisor_max$a$,
     $a$case when naturecare_private.team_price_valid(base,rate,pin_blocked,s.supervisor_min,s.supervisor_max)$a$),
    ('public.supervisor_team_pricing(uuid,text,uuid[],numeric)'::regprocedure,
     $a$round(base * (1 + rate / 100), 2)$a$,
     $a$naturecare_private.supervisor_unit_price(base,rate)$a$),
    ('public.supervisor_team_pricing(uuid,text,uuid[],numeric)'::regprocedure,
     $a$round(base * (1 + proposed / 100), 2)$a$,
     $a$naturecare_private.supervisor_unit_price(base,proposed)$a$)
  ) as patches(signature,needle,replacement)
  loop
    src:=pg_get_functiondef(item.signature);
    if strpos(src,item.needle)=0 then raise exception 'Unexpected price contract: %',item.signature; end if;
    execute replace(src,item.needle,item.replacement);
  end loop;
end $guards$;
notify pgrst,'reload schema';
commit;
