begin;
set local lock_timeout='5s';

-- One short-lived preference record per preview workspace. Revoking either
-- purpose cascades to it. No contact data, draft, note or transcript is stored.
create table naturecare_private.nature_ai_initiatives (
  scope jsonb primary key,
  assistant text not null default 'assistant' check(assistant='assistant'),
  reminder text not null default 'reminder' check(reminder='reminder'),
  foreign key(scope,assistant) references naturecare_private.nature_ai_permissions(scope,purpose) on delete cascade,
  foreign key(scope,reminder) references naturecare_private.nature_ai_permissions(scope,purpose) on delete cascade,
  granted timestamptz not null, reminded timestamptz not null,
  level text not null check(level in ('quiet','balanced','active','manual')),
  muted text[] not null default '{}', night boolean not null default true,
  revision bigint not null default 1,
  previous jsonb not null default '{}',
  paused jsonb not null default '{}'
);
alter table naturecare_private.nature_ai_initiatives enable row level security;
revoke all on naturecare_private.nature_ai_initiatives from public,anon,authenticated,service_role;

-- Called with the seller JWT. The Edge gate supplies eligibility separately.
-- Derive the workspace from the caller. Never take a claimed account, a phone
-- number, amounts, or the user's idea of the current order status as inputs.
create function public.nature_ai_initiative(p_scope jsonb,p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=public.current_business_auth_id();
  member uuid:=naturecare_private.member_id();
  seller uuid:=case when member is null then naturecare_private.supervisor_storefront_user() end;
  space jsonb; ag timestamptz; rg timestamptz; cutoff timestamptz;
  state naturecare_private.nature_ai_initiatives;
  clock_at timestamptz:=clock_timestamp();
  tracks text[]; requested text:=p_data->>'level'; family text:=p_data->>'family';
  tag text:=p_data->>'tag'; entry jsonb; fresh jsonb; earlier jsonb; history jsonb:='{}';
  events jsonb:='[]'; reply jsonb; goals jsonb; pricing jsonb; evidence jsonb; book jsonb;
  night_time boolean; scope_revision bigint;
begin
  if actor is null or public.nature_ai_identity(actor,p_scope) is null or
     (member is null and seller is null) or p_scope->>'role' is distinct from
       (case when member is null then 'supervisor' else 'marketer' end)
     then raise exception 'forbidden'; end if;
  space:=jsonb_build_object('accountId',actor,'environment','lab','mode','personal','role',p_scope->>'role',
     'teamId',p_scope->>'teamId','storeId',p_scope->>'storeId');
  select l.revision into scope_revision from naturecare_private.nature_ai_lab l
    where l.settings->>'enabled'='true' and l.settings->'skills' ? 'sale.prepare'
     and l.settings->'accounts' ? actor::text and not (l.paused && array['lab.simulate','sale.prepare']) for share;
  if not found then raise exception 'forbidden'; end if;
  select a.granted_at,r.granted_at,least(a.expires_at,r.expires_at)
    into ag,rg,cutoff from naturecare_private.nature_ai_permissions a
    join naturecare_private.nature_ai_permissions r on r.scope=a.scope and r.purpose='reminder'
    where a.scope=space and a.purpose='assistant' and a.expires_at>clock_at and r.expires_at>clock_at for share of a,r;
  if not found then raise exception 'consent_required'; end if;
  if p_action is null or p_action not in ('settings','configure','home','desk','report','verify','contact','later','dismiss')
    or jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>512
    or p_data-array['level','family','night','revision','tag','focus','scan']<>'{}'::jsonb then raise exception 'invalid_request'; end if;
  if p_action='configure' and p_data->>'revision'='0' then
    insert into naturecare_private.nature_ai_initiatives(scope,granted,reminded,level,revision)
      values(space,ag,rg,'manual',0) on conflict(scope) do update
      set granted=excluded.granted,reminded=excluded.reminded,level='manual',revision=0,muted='{}',night=true,previous='{}',paused='{}'
      where nature_ai_initiatives.granted<>ag or nature_ai_initiatives.reminded<>rg;
  end if;
  select * into state from naturecare_private.nature_ai_initiatives
    where scope=space and granted=ag and reminded=rg for update;
  if not found then
    if p_action='settings' then return jsonb_build_object('level','manual','revision',0,'night',true,'muted','[]'::jsonb,'events','[]'::jsonb,'until',cutoff); end if;
    raise exception 'initiative_disabled';
  end if;
  if p_action='configure' then
    if state.revision is distinct from (p_data->>'revision')::bigint then raise exception 'stale_revision'; end if;
    if requested is null or requested not in ('quiet','balanced','active','manual') or
       jsonb_typeof(p_data->'night') is distinct from 'boolean' or
       (family is not null and family not in ('order','goal','price','offer')) then raise exception 'invalid_setting'; end if;
    update naturecare_private.nature_ai_initiatives set level=requested,night=(p_data->>'night')::boolean,
      muted=case when family is null then muted when family=any(muted) then array_remove(muted,family) else array_append(muted,family) end,
      revision=revision+1 where scope=space returning * into state;
  end if;
  night_time:=state.night and extract(hour from clock_at at time zone 'Asia/Damascus') not between 8 and 20;
  reply:=jsonb_build_object('level',state.level,'revision',state.revision,'night',state.night,'muted',state.muted,
    'events',events,'until',cutoff,'at',clock_at,'sleeping',night_time);
  if p_action in ('configure','settings') or (p_action='home' and (night_time or state.level='manual')) then return reply; end if;
  select coalesce(array_agg(task),'{}') into tracks from naturecare_private.nature_ai_routes
    where policy->>'provider'='local' and task in ('orders','sales','account');
  -- Keep the end-of-day rollup off the automatic path. The two dates are
  -- intentionally different. Handing off a message proves neither outcome.
  if p_action='report' then
    if not 'orders'=any(tracks) then raise exception 'forbidden'; end if;
    with bounds as (
      select date_trunc('day',clock_at at time zone 'Asia/Damascus') at time zone 'Asia/Damascus' as start_at
    ), mine as not materialized (
      select o.id,o.delivered_at,o.status from public.orders o where
        (o.membership_id=member or (o.seller_auth_id=seller and naturecare_private.supervisor_owns_sale(o,seller)))
        and o.order_source is distinct from 'personal_wallet'
    )
    select jsonb_build_object(
      'delivered',(select count(*) from mine where status='delivered' and delivered_at between start_at and clock_at),
      'confirmed',(select count(distinct o.id) from mine o join naturecare_private.marketer_followups m on m.order_id=o.id
                   where m.confirmed_at between start_at and clock_at),
      'waiting',(select count(distinct o.id) from mine o join naturecare_private.marketer_followups m on m.order_id=o.id
                 where o.status='no_answer' and m.closed_at is null)
    ) into fresh from bounds;
    return reply||jsonb_build_object('report',fresh);
  end if;
  -- Start with the open seller follow-ups, independent of order pagination.
  if 'orders'=any(tracks) and not 'order'=any(state.muted) then
    select coalesce(jsonb_agg(x.event order by x.opened_at,x.id),'[]') into events from (
      select m.opened_at,m.id,jsonb_build_object('kind','order','id',o.id,'no',o.order_no,'at',m.opened_at,
       'tag',md5(jsonb_build_array('order',o.id,m.id,m.opened_at,o.status_at,o.captain_id,o.xmin::text,scope_revision,ag,rg)::text)) event
      from naturecare_private.marketer_followups m join public.orders o on o.id=m.order_id
      where m.closed_at is null and o.status='no_answer' and o.order_source is distinct from 'personal_wallet'
        and (o.membership_id=member or (o.seller_auth_id=seller and naturecare_private.supervisor_owns_sale(o,seller)))
    ) x;
  end if;
  if 'account'=any(tracks) and not 'goal'=any(state.muted)
     and p_action<>'contact' and (p_action<>'home' or (state.level<>'quiet' and p_data->>'focus' is null)) then
    goals:=public.goals_home();
    if goals->>'enabled'='true' then
      for entry in select value from jsonb_array_elements(goals->'goals')
        where value->>'state'='active' and value->>'phase'='running'
          and value->>'metric' in ('profit','orders') and (value->>'target')::numeric>0 loop
        fresh:=jsonb_build_object('kind','goal','id',entry->'id','metric',entry->'metric','primary',entry->'is_primary',
          'confirmed',entry->'confirmed','pending',entry->'expected','target',entry->'target','days',entry->'days_left','end',entry->'ends_on');
        earlier:=state.previous->(entry->>'id');
        if earlier->'confirmed'=entry->'confirmed' then earlier:=earlier->'before'; else earlier:=earlier->'confirmed'; end if;
        history:=history||jsonb_build_object(entry->>'id',jsonb_build_object('confirmed',entry->'confirmed','before',earlier));
        events:=events||(fresh||jsonb_build_object('tag',md5(jsonb_build_array(fresh,scope_revision,ag,rg)::text),'before',earlier));
      end loop;
      if p_action in ('desk','home') and history<>state.previous then
        update naturecare_private.nature_ai_initiatives set previous=history where scope=space;
      end if;
    end if;
  end if;
  -- Price evidence comes from the same functions as the guided pricing editor.
  -- No catalogue on a follow-up action. No image, notes or description in the feed.
  if 'sales'=any(tracks) and p_action<>'contact' and p_data->>'scan'='true'
     and (p_action<>'home' or (state.level<>'quiet' and (events='[]'::jsonb or p_data->>'focus' is not null
        or not exists(select from jsonb_array_elements(events) e
          where e->>'kind'='order' and not (coalesce((state.paused->>(e->>'tag'))::timestamptz,clock_at)>clock_at)))))
     and not (state.muted @> array['price','offer']) then
    evidence:=public.seller_price_evidence(false)->'bases';
    if evidence<>'{}'::jsonb then
      book:=public.seller_pricing_workspace();
      with products as (
        select sku->>'id' id,(sku->>'price')::numeric unit,(sku->>'max_profit')::numeric cap,
          coalesce(nullif(sku->'offer','null'),nullif(card->'offer','null')) deal,
          (evidence->(sku->>'id')->>0)::numeric base,
          book->'prefs'->(sku->>'id') saved
        from jsonb_array_elements(naturecare_private.seller_catalog()->'products') card
        cross join lateral jsonb_array_elements(case when jsonb_typeof(card->'options')='array'
          and card->'options'<>'[]'::jsonb then card->'options' else jsonb_build_array(card) end) sku
        where evidence ? (sku->>'id') and (p_data->>'focus' is null or p_data->>'focus'=sku->>'id') and coalesce(sku->>'available','true') not in ('false','0')
      ), changes as (
        select jsonb_build_object('id',id,'kind',case when deal is null then 'price' else 'offer' end,
          'price',unit,'cap',cap,'base',base,'profit',saved->0,'locked',saved->1,'end',deal->'ends_at',
          'tag',md5(jsonb_build_array(id,base,unit,cap,saved,deal,book->'guidance'->'revision',scope_revision,ag,rg)::text)) event
          from products where unit>0 and cap>=0 and base>0 and unit<>base and saved is not null
           and (deal is null or (deal->>'ends_at' is null or (deal->>'ends_at')::timestamptz>clock_at))
      )
      select coalesce(jsonb_agg(event order by event->>'id'),'[]') into pricing from changes
        where not (event->>'kind'=any(state.muted));
      events:=events||pricing;
    end if;
  end if;
  if cutoff<=clock_timestamp() then raise exception 'consent_required'; end if;
  select coalesce(jsonb_object_agg(k,v),'{}') into state.paused from jsonb_each_text(state.paused) s(k,v)
    where v::timestamptz>clock_at;
  if p_action in ('later','dismiss','verify','contact') then
    select value into entry from jsonb_array_elements(events) where value->>'tag'=tag
      and not (state.paused ? tag);
    if not found or state.revision is distinct from (p_data->>'revision')::bigint then raise exception 'event_changed'; end if;
    -- Only a separate, explicit handoff can request the contact. Re-check the row
    -- version in this statement. Never feed this value to an AI tool or receipt.
    if p_action='contact' then
      if entry->>'kind'<>'order' then raise exception 'event_changed'; end if;
      select jsonb_build_object('destination',o.customer_phone) into fresh
        from public.orders o join naturecare_private.marketer_followups m on m.order_id=o.id
        where o.id=(entry->>'id')::uuid and m.closed_at is null and o.status='no_answer'
          and (o.membership_id=member or (o.seller_auth_id=seller and naturecare_private.supervisor_owns_sale(o,seller)))
          and tag=md5(jsonb_build_array('order',o.id,m.id,m.opened_at,o.status_at,o.captain_id,o.xmin::text,scope_revision,ag,rg)::text);
      if not found then raise exception 'event_changed'; end if;
      return fresh;
    end if;
    if p_action='verify' then return reply||jsonb_build_object('events',jsonb_build_array(entry)); end if;
    state.paused:=state.paused||jsonb_build_object(tag,case when p_action='later'
      then least(cutoff,clock_at+interval '1 hour') else cutoff end);
    update naturecare_private.nature_ai_initiatives set paused=state.paused where scope=space;
  end if;
  -- Bound the response, not the age of an open case. Filter before taking the next page.
  select coalesce(jsonb_agg(event order by position_id),'[]') into events from (
    select v event,i position_id from jsonb_array_elements(events) with ordinality s(v,i)
      where not (state.paused ? (v->>'tag')) and (p_data->>'focus' is null or v->>'id'=p_data->>'focus')
        and (p_action<>'home' or state.level<>'quiet' or v->>'kind'='order')
    order by i limit 48
  ) visible;
  return reply||jsonb_build_object('events',events);
end $$;
revoke all on function public.nature_ai_initiative(jsonb,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.nature_ai_initiative(jsonb,text,jsonb) to authenticated;
-- Conservative pressure screen for an explicit ad review. Existing warehouse_net
-- already includes holds, reservations and claims. Do not subtract them again.
create function public.nature_ai_ad_capacity(p_scope jsonb,p_product uuid,p_area uuid)
returns text language plpgsql stable security definer set search_path='' as $$
declare
  actor uuid:=public.current_business_auth_id(); province uuid; wh uuid;
  active_count integer; samples integer; sold bigint; demand bigint; line jsonb;
begin
  if actor is null or public.nature_ai_identity(actor,p_scope) is null or
     naturecare_private.marketer_visible_product(p_product) is not true or not exists(
       select from naturecare_private.nature_ai_lab l join naturecare_private.nature_ai_permissions c
          on c.scope=jsonb_build_object('accountId',actor,'role',p_scope->>'role','mode','personal','environment','lab',
                'teamId',p_scope->>'teamId','storeId',p_scope->>'storeId')
        where c.purpose='assistant' and c.expires_at>clock_timestamp() and l.settings->>'enabled'='true'
          and l.settings->'skills' ? 'sale.prepare' and l.settings->'accounts' ? actor::text
          and not (l.paused && array['lab.simulate','sale.prepare'])
          and exists(select from naturecare_private.nature_ai_routes where task='sales' and policy->>'provider'='local')
     ) then raise exception 'forbidden'; end if;
  select a.province_id into province from public.delivery_areas a join public.delivery_provinces p on p.id=a.province_id
    where a.id=p_area and a.active and p.active;
  if province is null then return 'unknown'; end if;
  line:=naturecare_private.availability_line(p_product,1,province,p_area);
  if line->>'state' is distinct from 'immediate' then return 'busy'; end if;
  wh:=(line->>'warehouse_id')::uuid;
  select count(distinct o.id),coalesce(sum(i.qty),0) into samples,sold
    from public.orders o join public.order_items i on i.order_id=o.id
    where o.status='delivered' and i.product_id=p_product and o.delivered_at>=now()-interval '14 days'
      and o.area_id=p_area and o.order_source is distinct from 'personal_wallet';
  if samples<5 or wh is null then return 'unknown'; end if;
  -- Region is free text. Count all live campaigns for the SKU conservatively,
  -- including those still awaiting a pause. Never disclose another seller's plan.
  select count(*) into active_count from naturecare_private.ads_campaigns
   where product_id=p_product and status in ('funded','meta_review','active','pause_requested');
  demand:=greatest(1,ceil(sold*3.0/14))*(2+active_count);
  return case when naturecare_private.warehouse_net(wh,p_product)>=demand then 'ready' else 'busy' end;
end $$;
revoke all on function public.nature_ai_ad_capacity(jsonb,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.nature_ai_ad_capacity(jsonb,uuid,uuid) to authenticated;
commit;
