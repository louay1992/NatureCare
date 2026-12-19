-- Every old preference, including 0, was implicitly protected. New inserts opt in.
alter table naturecare_private.marketer_saved_profits add column pinned boolean not null default true;
alter table naturecare_private.supervisor_saved_profits add column pinned boolean not null default true;
alter table naturecare_private.marketer_saved_profits alter column pinned set default false;
alter table naturecare_private.supervisor_saved_profits alter column pinned set default false;

create table naturecare_private.gallery_recent (
  actor uuid primary key references auth.users(id) on delete cascade,
  member uuid references public.marketer_memberships(id) on delete cascade,
  choice jsonb not null
);
alter table naturecare_private.gallery_recent enable row level security;
revoke all on naturecare_private.gallery_recent from public,anon,authenticated;

-- A single consistent view of amount, pin, and row version. The old preferences
-- RPC stays a map of numbers for installed clients, basket and product detail.
create function public.seller_pricing_workspace() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  member_id uuid:=naturecare_private.member_id();
  actor_id uuid:=naturecare_private.sales_actor();
  me uuid:=naturecare_private.supervisor_storefront_user();
  prefs jsonb; recent jsonb; undo jsonb;
begin
  if actor_id is null or (member_id is null and me is null) then raise exception 'يتطلب عضوية نشطة'; end if;
  if member_id is not null then
    select jsonb_object_agg(product_id,jsonb_build_array(amount,pinned,xmin::text)) into prefs
      from naturecare_private.marketer_saved_profits where membership_id=member_id;
  else
    select jsonb_object_agg(product_id,jsonb_build_array(amount,pinned,xmin::text)) into prefs
      from naturecare_private.supervisor_saved_profits where user_id=me;
  end if;
  select choice into recent from naturecare_private.gallery_recent
    where actor=actor_id and member is not distinct from member_id;
  select jsonb_build_object('ticket',ticket,'seconds',ceil(extract(epoch from written_at+interval '10 minutes'-clock_timestamp())),
    'count',jsonb_array_length(changes->'rows')) into undo
    from naturecare_private.gallery_receipt where actor=actor_id and member is not distinct from member_id
      and changes->>'format'='guided' and written_at>clock_timestamp()-interval '10 minutes';
  return jsonb_build_object('prefs',coalesce(prefs,'{}'::jsonb),'last',recent,'undo',undo,
    'book',public.seller_pricing_plans(),'guidance',naturecare_private.price_guidance());
end $$;

create function naturecare_private.check_personal_tiers(plan jsonb) returns void
language plpgsql set search_path='' as $$
declare edge jsonb; prev numeric:=0;
begin
  if jsonb_typeof(plan->'name') is distinct from 'string' or char_length(btrim(plan->>'name')) not between 1 and 40
    or jsonb_typeof(plan->'limits') is distinct from 'array' or jsonb_typeof(plan->'values') is distinct from 'array'
    or jsonb_array_length(plan->'limits') not between 1 and 23
    or jsonb_array_length(plan->'values')<>jsonb_array_length(plan->'limits')+1
    or (select count(distinct value) from jsonb_array_elements(plan->'values'))<2 then
    raise exception 'راجعي اسم الخطة وعدد الشرائح';
  end if;
  for edge in select value from jsonb_array_elements(plan->'limits') loop
    if jsonb_typeof(edge)<>'number' or edge::numeric<=prev or edge::numeric>999999999.99 or edge::numeric<>round(edge::numeric,2)
      then raise exception 'راجعي حدود الشرائح'; end if;
    prev:=edge::numeric;
  end loop;
  if exists(select from jsonb_array_elements(plan->'values') v where jsonb_typeof(v)<>'number'
    or v::numeric not between 0 and 999999999.99 or v::numeric<>round(v::numeric,2)) then
    raise exception 'راجعي قيم الشرائح';
  end if;
end $$;
revoke all on function naturecare_private.check_personal_tiers(jsonb) from public,anon,authenticated;

-- Restrict dynamic identifiers to these two internal tables. A stale absent
-- row may only INSERT, never upsert over a newer save. A conflict aborts all.
create function naturecare_private.write_pricing_rows(member_id uuid, me uuid, rows_in jsonb)
returns void language plpgsql set search_path='' as $$
declare
  tbl text:=case when member_id is null then 'supervisor_saved_profits' else 'marketer_saved_profits' end;
  col text:=case when member_id is null then 'user_id' else 'membership_id' end;
  changed int;
begin
  execute format($q$
    with r as materialized (select * from jsonb_to_recordset($1)
      t(id uuid,amount numeric,base numeric,pinned boolean,version text)),
    removed as (delete from naturecare_private.%1$I s using r where s.%2$I=$2 and s.product_id=r.id
      and r.amount is null and s.xmin::text=r.version returning s.product_id),
    edited as (update naturecare_private.%1$I s set amount=r.amount,saved_base=r.base,pinned=r.pinned from r
      where s.%2$I=$2 and s.product_id=r.id and r.amount is not null and s.xmin::text=r.version returning s.product_id),
    added as (insert into naturecare_private.%1$I(%2$I,product_id,amount,saved_base,pinned)
      select $2,id,amount,base,pinned from r where version is null and amount is not null order by id
      on conflict do nothing returning product_id)
    select (select count(*) from added)+(select count(*) from edited)+(select count(*) from removed)
  $q$,tbl,col) into changed using rows_in,coalesce(member_id,me);
  if changed<>jsonb_array_length(rows_in) then raise exception 'تغيّرت الأرباح، أعيدي المعاينة'; end if;
end $$;
revoke all on function naturecare_private.write_pricing_rows(uuid,uuid,jsonb) from public,anon,authenticated;

create function public.seller_commit_pricing(p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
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
    from jsonb_array_elements(naturecare_private.seller_catalog()->'products') card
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
end $$;
revoke all on function public.seller_pricing_workspace(),public.seller_commit_pricing(jsonb) from public,anon,authenticated;
grant execute on function public.seller_pricing_workspace(),public.seller_commit_pricing(jsonb) to authenticated;
notify pgrst,'reload schema';
