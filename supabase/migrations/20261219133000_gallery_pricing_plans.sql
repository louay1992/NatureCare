-- Helpers are suggestions for personal customers, never supervisor margins.
-- A short, versioned document is fetched on demand, outside the catalogue/offer path.
create table naturecare_private.gallery_plans (
  revision bigint primary key,
  plans jsonb not null,
  changed_by uuid,
  changed_at timestamptz not null default now()
);
alter table naturecare_private.gallery_plans enable row level security;
revoke all on naturecare_private.gallery_plans from public, anon, authenticated;

insert into naturecare_private.gallery_plans(revision,plans) values (1, '{
  "percent":[
    {"name":"بيع أسرع","limits":[1000,2000,3000,4000,5000],"values":[8,7,6,5,4,3]},
    {"name":"توازن","limits":[1000,2000,3000,4000,5000],"values":[12,11,10,9,8,7]},
    {"name":"ربح أعلى","limits":[1000,2000,3000,4000,5000],"values":[18,16,14,12,10,9]}
  ],
  "amount":[
    {"name":"ربح خفيف","limits":[1000,2000,3000,4000,5000],"values":[60,100,130,160,190,230]},
    {"name":"ربح متوسط","limits":[1000,2000,3000,4000,5000],"values":[100,180,250,320,390,480]},
    {"name":"ربح أعلى","limits":[1000,2000,3000,4000,5000],"values":[140,230,320,410,500,600]}
  ]
}');

create function public.seller_pricing_plans() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if naturecare_private.member_id() is null and naturecare_private.supervisor_storefront_user() is null
     and public.console_can_access('catalogue',false) is not true then
    raise exception 'تحتاجين إلى حساب بيع نشط أو صلاحية الكتالوج';
  end if;
  return (select plans || jsonb_build_object('revision',revision) from naturecare_private.gallery_plans
          order by revision desc limit 1);
end $$;

-- Replace exactly one slot. The other five plans never come from the caller.
create function public.admin_save_pricing_plan(p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  kind text := p->>'kind'; slot text := p->>'slot'; title text := btrim(p->>'name');
  edges jsonb := p->'limits'; amounts jsonb := p->'values';
  current_doc jsonb; rev bigint; v jsonb; n numeric; prior numeric := 0;
begin
  if public.console_can_access('catalogue',true) is not true then raise exception 'تحتاج إلى صلاحية تعديل الكتالوج'; end if;
  if kind is null or kind not in ('percent','amount') or slot is null or slot not in ('0','1','2')
     or jsonb_typeof(p->'name') is distinct from 'string' or char_length(title) not between 1 and 32
     or title ~ '[[:cntrl:]]' or jsonb_typeof(edges) is distinct from 'array'
     or jsonb_typeof(amounts) is distinct from 'array' then raise exception 'راجع نوع الخطة واسمها وشرائحها'; end if;
  if jsonb_array_length(edges) not between 1 and 23 or jsonb_array_length(amounts) <> jsonb_array_length(edges)+1 then
    raise exception 'تحتاج الخطة إلى شريحتين على الأقل وشريحة أخيرة مفتوحة';
  end if;
  for v in select value from jsonb_array_elements(edges) loop
    if jsonb_typeof(v)<>'number' then raise exception 'حد الشريحة يجب أن يكون رقماً'; end if;
    n := v::text::numeric;
    if n<=prior or n>999999999.99 or round(n,2)<>n then raise exception 'حدود الشرائح موجبة ومتزايدة'; end if;
    prior := n;
  end loop;
  for v in select value from jsonb_array_elements(amounts) loop
    if jsonb_typeof(v)<>'number' then raise exception 'قيمة الربح يجب أن تكون رقماً'; end if;
    n := v::text::numeric;
    if n<0 or n>999999999.99 or round(n,2)<>n then raise exception 'راجع قيم الأرباح'; end if;
  end loop;
  if (select count(distinct value) from jsonb_array_elements(amounts))<2 then
    raise exception 'يجب أن تختلف قيمة الربح بين شريحتين على الأقل';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(61473,2003);
  select revision,plans into rev,current_doc from naturecare_private.gallery_plans order by revision desc limit 1;
  if (p->>'revision') is distinct from rev::text then raise exception 'تغيّرت الخطط، أعد فتحها'; end if;
  if exists(select from jsonb_array_elements(current_doc->kind) with ordinality t(doc,idx)
            where idx<>slot::int+1 and lower(doc->>'name')=lower(title)) then
    raise exception 'اختر اسماً مختلفاً لكل خطة ضمن النوع';
  end if;
  current_doc := jsonb_set(current_doc,array[kind,slot],jsonb_build_object('name',title,'limits',edges,'values',amounts),false);
  insert into naturecare_private.gallery_plans(revision,plans,changed_by) values(rev+1,current_doc,public.current_business_auth_id());
  return current_doc || jsonb_build_object('revision',rev+1);
end $$;

-- One single-use receipt per account, with no product descriptions or customer
-- data. The server supplies the prior bases and row versions. A second write
-- invalidates a receipt even if it sets the amount back to the same number.
create table naturecare_private.gallery_receipt (
  actor uuid primary key references auth.users(id) on delete cascade,
  member uuid references public.marketer_memberships(id) on delete cascade,
  ticket uuid not null,
  written_at timestamptz not null,
  changes jsonb not null
);
alter table naturecare_private.gallery_receipt enable row level security;
revoke all on naturecare_private.gallery_receipt from public,anon,authenticated;

create function naturecare_private.gallery_lock(p_member uuid,p_me uuid,p_rows jsonb)
returns table(sku uuid,base numeric,version text)
language plpgsql set search_path='' as $$
begin
  if p_member is not null then
    return query select s.product_id,s.saved_base,s.xmin::text
      from naturecare_private.marketer_saved_profits s join jsonb_to_recordset(p_rows) r(id uuid) on r.id=s.product_id
      where s.membership_id=p_member order by s.product_id for update of s;
  else
    return query select s.product_id,s.saved_base,s.xmin::text
      from naturecare_private.supervisor_saved_profits s join jsonb_to_recordset(p_rows) r(id uuid) on r.id=s.product_id
      where s.user_id=p_me order by s.product_id for update of s;
  end if;
end $$;
revoke all on function naturecare_private.gallery_lock(uuid,uuid,jsonb) from public,anon,authenticated;


-- Validate the selected plan against the same revision all the way through the
-- existing atomic bulk write. The latter re-reads authoritative SKU prices,
-- capabilities, offers, availability, previous values and account identity once.
create function public.seller_apply_pricing_plan(p_rows jsonb,p_replace boolean,p_revision bigint,p_kind text,p_slot int,p_improve boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare rev bigint; plan jsonb; rules jsonb; r record; rate numeric; expected numeric; low numeric;
  membership uuid:=naturecare_private.member_id();
  me uuid:=naturecare_private.supervisor_storefront_user();
  actor_id uuid:=naturecare_private.sales_actor();
  bases jsonb; undo jsonb; prefs jsonb; receipt uuid:=gen_random_uuid();
begin
  if actor_id is null or (membership is null and me is null) then
    raise exception 'يتطلب عضوية نشطة';
  end if;
  if p_kind is null or not ((p_kind in ('percent','amount') and p_slot is not null and p_slot between 0 and 2)
       or (p_kind='custom' and p_slot is null))
     or jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 2000 then
    raise exception 'راجعي الخطة والمنتجات';
  end if;
  -- Manual copies and personal templates have no administrative slot.
  if p_kind<>'custom' then
    perform pg_catalog.pg_advisory_xact_lock_shared(61473,2003);
    select revision,plans->p_kind->p_slot into rev,plan from naturecare_private.gallery_plans order by revision desc limit 1;
    if rev is distinct from p_revision or plan is null then raise exception 'تغيّرت الخطة، أعيدي فتح التسعير'; end if;
    if p_improve then rules:=naturecare_private.price_guidance(); end if;
    for r in select * from jsonb_to_recordset(p_rows) as item(price numeric,cap numeric,amount numeric) loop
      select (plan->'values'->>count(*)::int)::numeric into rate
      from jsonb_array_elements_text(plan->'limits') edge where r.price>edge::numeric;
      expected:=case when p_kind='amount' then rate when rate=0 then 0
        else greatest(round(r.price*(1+rate/100))-r.price,0) end;
      if expected>r.cap then expected:=case when r.price=trunc(r.price) then floor(r.cap) else r.cap end; end if;
      -- The review can explicitly lower flagged rows to the guidance threshold.
      if p_improve and r.amount<expected and (rules->>'enabled')::boolean then
        select (b->>1)::numeric into low from jsonb_array_elements(rules->'bands') b
          where b->>0 is null or (b->>0)::numeric >= r.price limit 1;
        if low is not null and expected>r.price*low/100 then
          expected:=trunc(r.price*low/100,case when r.price=trunc(r.price) then 0 else 2 end);
        end if;
      end if;
      if r.amount is distinct from expected then raise exception 'تغيّرت قيمة الربح، أعيدي المعاينة'; end if;
    end loop;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(61474,hashtext(actor_id::text));
  select jsonb_object_agg(sku,base) into bases from naturecare_private.gallery_lock(membership,me,p_rows);
  prefs := public.marketer_save_profits_bulk(p_rows,p_replace);
  select jsonb_agg(jsonb_build_object('id',item.id,'amount',item.previous,'previous',item.amount,
    'price',item.price,'cap',item.cap,'base',bases->item.id::text,'version',s.version)) into undo
  from jsonb_to_recordset(p_rows) item(id uuid,price numeric,cap numeric,previous numeric,amount numeric)
    join naturecare_private.gallery_lock(membership,me,p_rows) s on s.sku=item.id;
  insert into naturecare_private.gallery_receipt(actor,member,ticket,written_at,changes)
    values(actor_id,membership,receipt,clock_timestamp(),undo)
    on conflict(actor) do update set member=excluded.member,ticket=excluded.ticket,
      written_at=excluded.written_at,changes=excluded.changes;
  return jsonb_build_object('saved',prefs,'ticket',receipt);
end $$;

create function public.seller_undo_pricing_plan(p_ticket uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor_id uuid:=naturecare_private.sales_actor();
  membership uuid:=naturecare_private.member_id();
  me uuid:=naturecare_private.supervisor_storefront_user();
  undo jsonb; restore jsonb;
begin
  if actor_id is null or (membership is null and me is null) then raise exception 'يتطلب عضوية نشطة'; end if;
  perform pg_catalog.pg_advisory_xact_lock(61474,hashtext(actor_id::text));
  select changes into undo from naturecare_private.gallery_receipt
    where actor=actor_id and member is not distinct from membership and ticket=p_ticket
      and written_at>=clock_timestamp()-interval '10 minutes' for update;
  if undo is null then raise exception 'لم يعد التراجع متاحاً'; end if;
  select jsonb_agg(jsonb_build_object('id',r.id,'amount',coalesce(r.amount,0),'previous',r.previous,
    'price',r.price,'cap',r.cap)) into restore
  from jsonb_to_recordset(undo) r(id uuid,price numeric,cap numeric,previous numeric,amount numeric,version text)
    join naturecare_private.gallery_lock(membership,me,undo) s on s.sku=r.id and s.version=r.version;
  if jsonb_array_length(restore) is distinct from jsonb_array_length(undo) then
    raise exception 'تغيّرت الأرباح منذ الحفظ'; end if;
  -- Validate even rows with no previous preference against the current
  -- catalogue, then remove those temporary zeros in the same transaction.
  perform public.marketer_save_profits_bulk(restore,true);
  if membership is not null then
    delete from naturecare_private.marketer_saved_profits s using jsonb_to_recordset(undo) r(id uuid,amount numeric)
      where s.membership_id=membership and s.product_id=r.id and r.amount is null;
    update naturecare_private.marketer_saved_profits s set saved_base=r.base
      from jsonb_to_recordset(undo) r(id uuid,base numeric) where s.membership_id=membership and s.product_id=r.id;
  else
    delete from naturecare_private.supervisor_saved_profits s using jsonb_to_recordset(undo) r(id uuid,amount numeric)
      where s.user_id=me and s.product_id=r.id and r.amount is null;
    update naturecare_private.supervisor_saved_profits s set saved_base=r.base
      from jsonb_to_recordset(undo) r(id uuid,base numeric) where s.user_id=me and s.product_id=r.id;
  end if;
  delete from naturecare_private.gallery_receipt where actor=actor_id;
  return public.marketer_profit_preferences();
end $$;
revoke all on function public.seller_undo_pricing_plan(uuid) from public,anon,authenticated;
grant execute on function public.seller_undo_pricing_plan(uuid) to authenticated;

revoke all on function public.seller_pricing_plans(),public.admin_save_pricing_plan(jsonb),
 public.seller_apply_pricing_plan(jsonb,boolean,bigint,text,int,boolean) from public,anon,authenticated;
grant execute on function public.seller_pricing_plans(),public.admin_save_pricing_plan(jsonb),
 public.seller_apply_pricing_plan(jsonb,boolean,bigint,text,int,boolean) to authenticated;
insert into naturecare_private.console_rpc_access(rpc,section,write_required) values
 ('seller_pricing_plans','catalogue',false),('admin_save_pricing_plan','catalogue',true);
