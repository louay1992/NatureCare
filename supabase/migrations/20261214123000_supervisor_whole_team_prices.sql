-- A paid marketer unit is priced once, at its actual regular or promotional
-- administration base, before quantity, personal profit and order-level fees.
-- Preserve the nominal rate and snapshot the money charged. The earnings and
-- returns engines already use the snapshot difference, including deputy splits.
begin;
set local lock_timeout = '5s';

-- Only the marketer's line has an assigned supervisor. Her supervisor's own
-- sales keep the exact administration base, even for a fractional offer.
create function naturecare_private.team_offer_unit(p_line jsonb,p_base numeric)
returns numeric language plpgsql immutable set search_path = '' as $$
declare unit numeric;
begin
  if p_line->>'supervisor_auth_id' is null then return p_base; end if;
  unit:=naturecare_private.supervisor_unit_price(p_base,(p_line->>'supervisor_margin')::numeric);
  if unit is null then raise exception 'سعر العرض بعد التقريب يحتاج مراجعة'; end if;
  return unit;
end $$;
revoke all on function naturecare_private.team_offer_unit(jsonb,numeric) from public, anon, authenticated, service_role;

-- The client cannot reconstruct a reduced piece from the already rounded
-- team price. Expose that piece's price only, without the base or the rate.
create or replace function naturecare_private.with_deal_offer(p jsonb,p_channel text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  sku uuid:=(p->>'id')::uuid;
  deal jsonb:=naturecare_private.multibuy_for(sku,p_channel);
  delivery jsonb:=naturecare_private.delivery_offer_for(sku,p_channel);
  team uuid;
  offered numeric;
begin
  if deal is not null then
    select m.team_id into team from public.marketer_memberships m where m.id=naturecare_private.member_id();
    if team is not null then
      select naturecare_private.supervisor_unit_price(
        naturecare_private.offer_price('percent',(deal->>'discount_value')::numeric,product.price),
        naturecare_private.team_margin(team,sku)) into offered
        from public.products product where product.id=sku;
      deal:=case when offered is not null then deal||jsonb_build_object('team_price',offered) end;
    end if;
  end if;
  return p || case when deal is null then '{}'::jsonb else jsonb_build_object('deal_offer',deal) end
    || case when delivery is null then '{}'::jsonb else jsonb_build_object('delivery_offer',delivery) end;
end $$;

-- Keep the existing cart, stock, promotion, offer-cap and settlement rules.
-- Each substitution is checked against the exact upstream contract to avoid
-- silently leaving a second calculation in an older quote or catalogue path.
do $prices$
declare item record; src text;
begin
  for item in select * from (values
    ('public.commerce_catalog_before_club()'::regprocedure,
     $a$round(p.price*(1+coalesce(m.margin,t.default_margin)/100),2)$a$,
     $a$naturecare_private.supervisor_unit_price(p.price,coalesce(m.margin,t.default_margin))$a$),
    ('naturecare_private.quote_order_before_offers(uuid,uuid,uuid,jsonb)'::regprocedure,
     $a$b:=round(pr.price*(1+pr.s/100),2);$a$,
     $a$b:=case when own_sale then pr.price else naturecare_private.supervisor_unit_price(pr.price,pr.s) end;
  if b is null then raise exception 'سعر المنتج بعد التقريب يحتاج مراجعة'; end if;$a$),
    ('public.commerce_catalog_before_options()'::regprocedure,
     $a$b := round((o ->> 'admin_price')::numeric * (1 + case when team is null then 0
          else naturecare_private.team_margin(team, (p ->> 'id')::uuid) / 100 end), 2);$a$,
     $a$b := case when team is null then (o ->> 'admin_price')::numeric else
        naturecare_private.supervisor_unit_price((o ->> 'admin_price')::numeric,
          naturecare_private.team_margin(team,(p ->> 'id')::uuid)) end;
      if b is null then continue; end if;$a$),
    ('naturecare_private.quote_order_before_multibuy(uuid,uuid,uuid,jsonb)'::regprocedure,
     $a$round(a * (1 + (ln ->> 'supervisor_margin')::numeric / 100), 2)$a$,
     $a$naturecare_private.team_offer_unit(ln,a)$a$),
    ('naturecare_private.combo_line(jsonb,jsonb,boolean)'::regprocedure,
     $a$round(a * (1 + (ln ->> 'supervisor_margin')::numeric / 100), 2)$a$,
     $a$naturecare_private.team_offer_unit(ln,a)$a$),
    ('naturecare_private.multibuy_lines(jsonb,jsonb,boolean)'::regprocedure,
     $a$round(a * (1 + (ln ->> 'supervisor_margin')::numeric / 100), 2)$a$,
     $a$naturecare_private.team_offer_unit(ln,a)$a$),
    ('public.captain_catalog_before_offers(uuid)'::regprocedure,
     $a$round(p.price*(1+coalesce(m.margin,t.default_margin)/100),2)$a$,
     $a$naturecare_private.supervisor_unit_price(p.price,coalesce(m.margin,t.default_margin))$a$),
    ('public.captain_catalog_before_packs(uuid)'::regprocedure,
     $a$b := round((o ->> 'admin_price')::numeric * (1 + naturecare_private.team_margin(team, (p ->> 'id')::uuid) / 100), 2);$a$,
     $a$b := naturecare_private.supervisor_unit_price((o ->> 'admin_price')::numeric,
          naturecare_private.team_margin(team,(p ->> 'id')::uuid));
        if b is null then continue; end if;$a$),
    ('public.personal_order_context_before_offers(uuid)'::regprocedure,
     $a$round(p.price*(1+coalesce(m.margin,t.default_margin)/100),2)$a$,
     $a$naturecare_private.supervisor_unit_price(p.price,coalesce(m.margin,t.default_margin))$a$),
    ('public.personal_order_context_before_basket(uuid)'::regprocedure,
     $a$then round((o ->> 'admin_price')::numeric * (1 + naturecare_private.team_margin((doc ->> 'team_id')::uuid, (p ->> 'id')::uuid) / 100), 2)
        else (o ->> 'admin_price')::numeric end;$a$,
     $a$then naturecare_private.supervisor_unit_price((o ->> 'admin_price')::numeric,
          naturecare_private.team_margin((doc ->> 'team_id')::uuid,(p ->> 'id')::uuid))
        else (o ->> 'admin_price')::numeric end;
      if price is null then continue; end if;$a$),
    ('public.personal_order_context(uuid)'::regprocedure,
     $a$round(y.price * (1 + naturecare_private.team_margin(team, p.id) / 100), 2)$a$,
     $a$naturecare_private.supervisor_unit_price(y.price,naturecare_private.team_margin(team,p.id))$a$),
    ('public.personal_order_context(uuid)'::regprocedure,
     $a$round(p.price * (1 + naturecare_private.team_margin(team, p.id) / 100), 2)$a$,
     $a$naturecare_private.supervisor_unit_price(p.price,naturecare_private.team_margin(team,p.id))$a$),
    ('public.personal_order_context(uuid)'::regprocedure,
     $a$not marketer or naturecare_private.team_margin(team,p.id) is not null$a$,
     $a$not marketer or naturecare_private.supervisor_unit_price(y.price,naturecare_private.team_margin(team,p.id)) is not null$a$),
    ('naturecare_private.personal_quote_before_free_pieces(uuid,uuid,jsonb)'::regprocedure,
     $a$then round(price*(1+pr.margin/100),2) else price end;$a$,
     $a$then naturecare_private.supervisor_unit_price(price,pr.margin) else price end;
  if unit is null then raise exception 'سعر العرض بعد التقريب يحتاج مراجعة'; end if;$a$),
    ('naturecare_private.personal_quote_before_free_pieces(uuid,uuid,jsonb)'::regprocedure,
     $a$round(pr.price*(1+pr.margin/100),2)$a$,
     $a$naturecare_private.supervisor_unit_price(pr.price,pr.margin)$a$)
  ) as patches(signature,needle,replacement)
  loop
    src:=pg_get_functiondef(item.signature);
    if strpos(src,item.needle)=0 then raise exception 'Unexpected team price expression: %',item.signature; end if;
    execute replace(src,item.needle,item.replacement);
  end loop;
end $prices$;
notify pgrst,'reload schema';
commit;
