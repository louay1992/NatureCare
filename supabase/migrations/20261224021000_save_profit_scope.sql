-- Saving a price reads the products being priced, not the whole catalogue.
--
-- marketer_save_profit, marketer_save_profits_bulk and seller_commit_pricing check the seller's ceiling against the
-- catalogue she sees. They built all of it to read one line: on 2,000 products a single saved price took 1.7 seconds of the
-- server, and «تسعير جماعي» in the showcase saves its products one after another, so a category of 100 cost minutes of it.
-- seller_catalog_of() reads the same catalogue through the narrow form catalogue_page() already uses for the apps' sync
-- (naturecare.catalogue_fams), whose cards are proven equal to the full ones by the catalogue tests.
-- The three functions are otherwise word for word as they were (20261217160000 and later): same checks, same messages,
-- same grants. Rollback: docs/verification/20261224021000-rollback.sql.
begin;
create function naturecare_private.seller_catalog_of(p_products uuid[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  perform pg_catalog.set_config('naturecare.catalogue_top', '', true), pg_catalog.set_config('naturecare.catalogue_fams',
    coalesce((select pg_catalog.array_agg(distinct coalesce(p.family_id, p.id)) from public.products p where p.id = any(p_products)), '{}')::text, true);
  v := naturecare_private.seller_catalog();
  perform pg_catalog.set_config('naturecare.catalogue_fams', '', true);
  return v;
end $$;
revoke all on function naturecare_private.seller_catalog_of(uuid[]) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.marketer_save_profit(p_product uuid, p_amount numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare member uuid := naturecare_private.member_id(); me uuid; ceiling numeric; base numeric;
begin
  if member is null then
    me := naturecare_private.supervisor_storefront_user();
    if me is null then raise exception 'يتطلب عضوية نشطة'; end if;
  end if;
  if p_amount is null then
    if me is not null then
      delete from naturecare_private.supervisor_saved_profits where user_id = me and product_id = p_product;
    else
      delete from naturecare_private.marketer_saved_profits where membership_id = member and product_id = p_product;
    end if;
    return;
  end if;
  select (sku ->> 'max_profit')::numeric, (sku ->> 'price')::numeric into ceiling, base
  from jsonb_array_elements(naturecare_private.seller_catalog_of(array[p_product]) -> 'products') card
  cross join lateral jsonb_array_elements(coalesce(card -> 'options', jsonb_build_array(card))) sku
  where sku ->> 'id' = p_product::text;
  if ceiling is null or p_amount::text in ('NaN','Infinity','-Infinity') or p_amount < 0
    or round(p_amount,2) <> p_amount or p_amount > ceiling then
    raise exception 'راجعي سقف ربح المنتج في الكتالوج';
  end if;
  if me is not null then
    insert into naturecare_private.supervisor_saved_profits(user_id, product_id, amount, saved_base)
    values (me, p_product, p_amount, base)
    on conflict (user_id, product_id) do update set amount = excluded.amount, saved_base = excluded.saved_base;
  else
    insert into naturecare_private.marketer_saved_profits(membership_id, product_id, amount, saved_base)
    values (member, p_product, p_amount, base)
    on conflict (membership_id, product_id) do update set amount = excluded.amount, saved_base = excluded.saved_base;
  end if;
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
  return public.marketer_profit_preferences();
end $function$;

CREATE OR REPLACE FUNCTION public.seller_commit_pricing(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  member_id uuid:=naturecare_private.member_id(); me uuid:=naturecare_private.supervisor_storefront_user();
  actor_id uuid:=naturecare_private.sales_actor(); op text:=p->>'op'; rows_in jsonb:=p->'rows';
  doc jsonb; plan jsonb; kind text; slot int; rules jsonb; step int; r record; total int;
  rate numeric; gain numeric; rounded numeric; threshold numeric; high numeric;
  fresh_pin boolean; new_base numeric; current_prefs jsonb; pref jsonb;
  edits jsonb[]:='{}'; history jsonb; receipt uuid:=gen_random_uuid(); undo boolean:=op='undo';
begin
  if actor_id is null or (member_id is null and me is null) then raise exception 'يتطلب عضوية نشطة'; end if;
  if op is null or op not in ('plan','direct','pin','free','remove','undo') then raise exception 'راجعي العملية'; end if;
  perform pg_catalog.pg_advisory_xact_lock_shared(61473,2002);
  perform pg_catalog.pg_advisory_xact_lock_shared(61473,2003);
  perform pg_catalog.pg_advisory_xact_lock(61474,hashtext(actor_id::text));
  if undo then
    select changes->'rows' into rows_in from naturecare_private.gallery_receipt
      where actor=actor_id and member is not distinct from member_id and ticket=(p->>'ticket')::uuid
        and changes->>'format'='guided' and written_at>=clock_timestamp()-interval '10 minutes' for update;
    if rows_in is null then raise exception 'لم يعد التراجع متاحاً'; end if;
  end if;
  if jsonb_typeof(rows_in) is distinct from 'array' then raise exception 'اختاري المنتجات'; end if;
  total:=jsonb_array_length(rows_in);
  if total not between 1 and 2000 or (select count(distinct id) from jsonb_to_recordset(rows_in) r0(id uuid))<>total then
    raise exception 'راجعي عدد المنتجات أو تكرارها';
  end if;
  if op in ('plan','direct') then
    rules:=naturecare_private.price_guidance();
    if rules->>'revision' is distinct from p->>'guidance' then raise exception 'تغيّرت التنبيهات، أعيدي المعاينة'; end if;
  end if;
  if op='plan' then
    doc:=public.seller_pricing_plans(); kind:=p->'choice'->>'method'; slot:=(p->'choice'->>'slot')::int;
    step:=(p->>'rounding')::int; plan:=p->'choice'->'plan';
    if doc->>'revision' is distinct from p->>'revision' or kind is null or kind not in ('percent','amount')
      or step is null or step not in (0,10,25,50,100)
      or (slot is not null and (slot not between 0 and 2 or doc->kind->slot is distinct from plan)) then
      raise exception 'تغيّرت الخطة، أعيدي المعاينة';
    end if;
    perform naturecare_private.check_personal_tiers(plan);
  end if;
  perform * from naturecare_private.gallery_lock(member_id,me,rows_in);
  current_prefs:=public.seller_pricing_workspace()->'prefs';
  -- Re-read prices once for the whole batch. Exclude an offer on either
  -- the card or the SKU, even if the device was offline when it expired.
  for r in with catalogue as materialized (
    select (sku->>'id')::uuid id,(sku->>'price')::numeric price,(sku->>'max_profit')::numeric cap,
      coalesce(sku->>'category_id',card->>'category_id') category
    from jsonb_array_elements(naturecare_private.seller_catalog_of(array(select x.id from jsonb_to_recordset(rows_in) x(id uuid)))->'products') card
    cross join lateral jsonb_array_elements(coalesce(card->'options',jsonb_build_array(card))) sku
    where sku->>'offer' is null and card->>'offer' is null and coalesce(sku->>'available','true') not in ('false','0')
  )
  select a.*,c.category,s.base as old_base,s.version as actual_version
    from jsonb_to_recordset(rows_in) a(id uuid,price numeric,cap numeric,amount numeric,previous numeric,
      version text,pinned boolean,override boolean,base numeric,restore_pin boolean,metadata_only boolean)
    join catalogue c on c.id=a.id and c.price=a.price and c.cap=a.cap and c.price>0 and c.cap>=0
    left join naturecare_private.gallery_lock(member_id,me,rows_in) s on s.sku=a.id
  loop
    pref:=current_prefs->r.id::text;
    if r.version is distinct from r.actual_version or r.previous is distinct from (pref->>0)::numeric
      or r.pinned is distinct from coalesce((pref->>1)::boolean,false) then
      raise exception 'تغيّر الربح أو التثبيت، أعيدي المعاينة';
    end if;
    fresh_pin:=r.pinned; new_base:=r.price;
    if undo then
      gain:=r.amount; fresh_pin:=r.restore_pin; new_base:=r.base;
    elsif op in ('pin','free','remove') then
      if pref is null or (op<>'remove' and r.pinned=(op='pin')) then raise exception 'راجعي التثبيت'; end if;
      gain:=case when op='remove' then null else r.previous end;
      new_base:=r.old_base; fresh_pin:=op='pin';
    else
      if r.pinned and r.override is not true then raise exception 'وافقي على تعديل الربح المثبّت أولاً'; end if;
      if op='plan' then
        select (plan->'values'->>count(*)::int)::numeric into rate
          from jsonb_array_elements_text(plan->'limits') edge where r.price>edge::numeric;
        gain:=case when kind='amount' or rate=0 then rate else greatest(round(r.price*(1+rate/100))-r.price,0) end;
        if gain>r.cap then gain:=case when r.price=trunc(r.price) then floor(r.cap) else r.cap end; end if;
        if step>0 then
          rounded:=round((r.price+gain)/step)*step-r.price;
          if rounded between 0 and r.cap then gain:=rounded; end if;
        end if;
      else gain:=r.amount; end if;
      if (rules->>'enabled')::boolean and not (rules->'skip' ? r.id::text)
        and not (rules->'categories' ? coalesce(r.category,'')) then
        select (b->>1)::numeric,(b->>2)::numeric into threshold,high from jsonb_array_elements(rules->'bands') b
          where b->>0 is null or (b->>0)::numeric>=r.price limit 1;
        if op='plan' and p->>'decision'='improve' and gain>r.price*threshold/100 then
          gain:=trunc(r.price*threshold/100,case when r.price=trunc(r.price) then 0 else 2 end);
        end if;
        if gain>r.price*high/100 and (p->>'confirmed') is distinct from 'true' then raise exception 'راجعي الأسعار المرتفعة جداً'; end if;
      end if;
      if gain is null or gain is distinct from r.amount or gain=r.previous then raise exception 'راجعي سعر البيع'; end if;
    end if;
    if gain is not null and (gain<0 or round(gain,2)<>gain or gain::text in ('NaN','Infinity','-Infinity')
      or (gain>r.cap and op not in ('pin','free') and not (undo and r.metadata_only is true))) then
      raise exception 'راجعي السقف والربح';
    end if;
    edits:=array_append(edits,jsonb_build_object('id',r.id,'price',r.price,'cap',r.cap,'version',r.version,
      'amount',gain,'base',new_base,'pinned',fresh_pin,'old_amount',r.previous,'old_pin',r.pinned,'old_base',r.old_base));
  end loop;
  if cardinality(edits)<>total then raise exception 'تغيّر المعرض أو العرض، أعيدي المعاينة'; end if;
  perform naturecare_private.write_pricing_rows(member_id,me,to_jsonb(edits));
  if undo then
    delete from naturecare_private.gallery_receipt where actor=actor_id;
  else
    select jsonb_agg(jsonb_build_object('id',a.id,'price',a.price,'cap',a.cap,'version',s.version,
      'previous',a.amount,'pinned',a.pinned,'restore_pin',a.old_pin,'amount',a.old_amount,'base',a.old_base,
      'metadata_only',op in ('pin','free')))
      into history from jsonb_to_recordset(to_jsonb(edits)) a(id uuid,price numeric,cap numeric,amount numeric,pinned boolean,
        old_pin boolean,old_amount numeric,old_base numeric)
      left join naturecare_private.gallery_lock(member_id,me,rows_in) s on s.sku=a.id;
    insert into naturecare_private.gallery_receipt(actor,member,ticket,written_at,changes)
      values(actor_id,member_id,receipt,clock_timestamp(),jsonb_build_object('format','guided','rows',history))
      on conflict(actor) do update set member=excluded.member,ticket=excluded.ticket,written_at=excluded.written_at,changes=excluded.changes;
    if op='plan' then
      insert into naturecare_private.gallery_recent(actor,member,choice)
        values(actor_id,member_id,jsonb_build_object('method',kind,'slot',slot,'rounding',step,'revision',doc->'revision',
          'plan',jsonb_build_object('name',plan->'name','limits',plan->'limits','values',plan->'values')))
        on conflict(actor) do update set member=excluded.member,choice=excluded.choice;
    end if;
  end if;
  return public.seller_pricing_workspace() || jsonb_build_object('count',total);
end $function$;
commit;
