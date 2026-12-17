-- Supplementary planning data. No product, availability, stock or financial mutations.
create table naturecare_private.catalogue_expiry (
  product_id uuid not null references public.products(id) on delete cascade,
  warehouse_id uuid not null references public.warehouses(id) on delete cascade,
  lot text not null check(length(lot) between 1 and 60),
  expires date not null, qty integer not null check(qty >= 0),
  changed_by uuid not null, changed_at timestamptz not null default now(),
  primary key(product_id,warehouse_id,lot)
);
create table naturecare_private.catalogue_assist_calls (
  actor uuid not null, day date not null, calls integer not null,
  primary key(day,actor)
);
alter table naturecare_private.catalogue_expiry enable row level security;
alter table naturecare_private.catalogue_assist_calls enable row level security;
revoke all on naturecare_private.catalogue_expiry,naturecare_private.catalogue_assist_calls from public,anon,authenticated;

create or replace function public.admin_catalogue_expiry(
  p_product uuid,p_warehouse uuid,p_lot text,p_expires date,p_qty integer,p_version timestamptz default null
) returns boolean language plpgsql security definer set search_path = '' as $$
declare units integer;
begin
  if auth.uid() is null or not public.console_can_access('catalogue',true) then
    raise exception 'يلزم إذن تعديل الكتالوج';
  end if;
  if p_qty is null or p_qty < 0 or p_expires is null or not isfinite(p_expires)
    or coalesce(length(btrim(p_lot)),0) not between 1 and 60 then raise exception 'راجع بيانات الدفعة'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_product::text || p_warehouse::text,0));
  select qty into units from public.stock where product_id=p_product and warehouse_id=p_warehouse;
  if p_qty > 0 and p_qty + (select coalesce(sum(qty),0) from naturecare_private.catalogue_expiry
      where product_id=p_product and warehouse_id=p_warehouse and lot<>btrim(p_lot)) > coalesce(units,0)
    then raise exception 'مجموع الدفعات أكبر من الرصيد الفعلي'; end if;
  if p_version is null and p_qty>0 then
    insert into naturecare_private.catalogue_expiry(product_id,warehouse_id,lot,expires,qty,changed_by)
      values(p_product,p_warehouse,btrim(p_lot),p_expires,p_qty,auth.uid()) on conflict do nothing;
  else
    update naturecare_private.catalogue_expiry set qty=p_qty,expires=p_expires,changed_by=auth.uid(),changed_at=clock_timestamp()
      where product_id=p_product and warehouse_id=p_warehouse and lot=btrim(p_lot) and changed_at=p_version;
  end if;
  if not found then raise exception 'تحقّق من الدفعة وحدّث البيانات قبل إعادة المحاولة'; end if;
  return true;
end $$;

create or replace function public.admin_catalogue_launch() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare today date := (now() at time zone 'Asia/Damascus')::date;
begin
  if auth.uid() is null or not public.console_can_access('catalogue',false) then raise exception 'يلزم إذن الكتالوج'; end if;
  return (
    with delivered as (
      select i.id,i.product_id pid,o.fulfillment_warehouse_id wid,o.id oid,
        (o.delivered_at at time zone 'Asia/Damascus')::date sold,
        greatest(i.qty-coalesce(r.qty,0),0) units
      from public.orders o join public.order_items i on i.order_id=o.id
      left join (select item_id,sum(qty) qty from naturecare_private.order_return_items group by item_id) r on r.item_id=i.id
      where o.status='delivered' and o.delivered_at >= ((today-60)::timestamp at time zone 'Asia/Damascus')
        and o.delivered_at < (today::timestamp at time zone 'Asia/Damascus')
    ), sales as (
      select pid,wid,min(sold) first_sale,max(sold) last_sale,
        count(distinct oid) filter(where sold>=today-30) orders,
        coalesce(sum(units) filter(where sold>=today-30),0) units
      from delivered where units>0 group by pid,wid
    ), balances as (
      select product_id pid,warehouse_id wid,sum(qty) reserved from public.stock_reservations group by 1,2
    ), positions as (
      select product_id pid,warehouse_id wid,qty from public.stock
    ), metrics as (
      select pid,wid,coalesce(qty,0) qty,coalesce(reserved,0) reserved,first_sale,last_sale,
        coalesce(orders,0) orders,coalesce(units,0) units
      from positions full join balances using(pid,wid) full join sales using(pid,wid)
    )
    select jsonb_build_object(
      'today',today,'at',now(),'lead',s.stock_lead_days,'manager',s.manager_rate,'deputy',s.deputy_rate,
      'min',s.supervisor_min,'max',s.supervisor_max,
      'imported',array(select product_id from naturecare_private.marketer_tier_products where revision=6),
      'notes',coalesce((select jsonb_object_agg(product_id,internal_note) from public.product_availability
        where nullif(btrim(internal_note),'') is not null),'{}'),
      'teams',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,
        'rate',t.default_margin,'manager',t.manager_id is not null,'deputy',t.deputy_id is not null,
        'swap',t.leader_shares_swapped,'overrides',(select jsonb_object_agg(m.product_id,
          jsonb_build_object('rate',m.margin,'blocked',m.pin_blocked)) from public.team_product_margins m where m.team_id=t.id))
        order by t.name) from public.sales_teams t where t.active),'[]'),
      'warehouses',coalesce((select jsonb_agg(jsonb_build_object('id',w.id,'name',w.name,
        'province',coalesce(d.name,w.governorate)) order by w.name)
        from public.warehouses w left join public.delivery_provinces d on d.id=w.province_id),'[]'),
      'metrics',coalesce((select jsonb_agg(to_jsonb(m)) from metrics m where qty<>0 or reserved<>0 or first_sale is not null),'[]'),
      'lots',coalesce((select jsonb_agg(to_jsonb(e)-'changed_by') from naturecare_private.catalogue_expiry e),'[]')
    ) from public.commerce_settings s where s.id
  );
end $$;

-- Authenticate and select approved inputs in the caller's session. No costs, stock levels, notes, customer or team data.
create or replace function public.catalogue_assist_context(p_product uuid,p_mode text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor_id uuid:=auth.uid(); day_id date:=(now() at time zone 'Asia/Damascus')::date; doc jsonb; quota int;
begin
  if actor_id is null or p_mode is null or p_mode not in ('inspect','sell','need') then raise exception 'غير مصرح'; end if;
  if p_mode='inspect' then
    if not public.console_can_access('catalogue',false) then raise exception 'غير مصرح'; end if;
    quota:=25;
  else
    if naturecare_private.member_id() is null and naturecare_private.supervisor_storefront_user() is null
      then raise exception 'يلزم حساب بيع فعّال'; end if;
    quota:=5;
  end if;
  if p_mode='need' then doc:='{}';
  else
    select jsonb_build_object('name',left(p.name,180),'summary',left(p.summary,420),
      'description',left(p.description,650),'ingredients',left(p.ingredients,300),'usage',left(p.usage,320),
      'warnings',left(p.warnings,320),'image',case when p_mode='inspect' then
        (select m.url from public.product_media m where m.product_id=p.id and m.kind='image' and m.url is not null
         order by (m.gallery_cover is not null) desc,(m.role='card') desc nulls last,m.position,m.id limit 1) end)
      into doc from public.products p where p.id=p_product and p.archived_at is null
        and (p_mode='inspect' or naturecare_private.marketer_visible_product(p.id));
    if doc is null then raise exception 'المنتج غير متاح'; end if;
  end if;
  delete from naturecare_private.catalogue_assist_calls where day<day_id-2;
  insert into naturecare_private.catalogue_assist_calls as a values(actor_id,day_id,1)
    on conflict(day,actor) do update set calls=a.calls+1 where a.calls<quota;
  if not found then raise exception 'اكتملت حصة اليوم'; end if;
  return doc;
end $$;

revoke all on function public.admin_catalogue_launch(),public.admin_catalogue_expiry(uuid,uuid,text,date,integer,timestamptz),
  public.catalogue_assist_context(uuid,text) from public,anon,authenticated;
grant execute on function public.admin_catalogue_launch(),public.admin_catalogue_expiry(uuid,uuid,text,date,integer,timestamptz),
  public.catalogue_assist_context(uuid,text) to authenticated;
