begin;
set local lock_timeout='5s';
-- Preview only. Sync an enumerated writing preference, never conversations or customer data.
-- Revoking the assistant or replacing its consent also forgets the preference.
create table naturecare_private.nature_ai_tone (
  scope jsonb primary key,
  purpose text not null default 'assistant' check (purpose='assistant'),
  foreign key(scope,purpose) references naturecare_private.nature_ai_permissions(scope,purpose) on delete cascade,
  tone text check (tone in ('warm','short')),
  version bigint not null default 0
);
create table naturecare_private.nature_ai_topics (
  topic text primary key check (topic in ('orders.followup','sales.pricing','sales.delivery','products.usage','products.warnings')),
  version bigint not null default 0,
  live_until timestamptz,
  stage text not null default 'empty' check (stage in ('empty','draft','approved','withdrawn')),
  source text,
  missing integer not null default 0,
  inaccurate integer not null default 0
);
create table naturecare_private.nature_ai_routes (
  task text primary key check(task in ('orders','sales','practice','account','provider.check')),
  version bigint not null default 0,
  policy jsonb not null default '{"provider":"local","model":"rules-v1","limit":3,"timeout":12}',
  previous jsonb, trial jsonb
);
create table naturecare_private.nature_ai_editor_log (
  id bigint generated always as identity primary key,
  actor uuid not null, at timestamptz not null default now(), operation text not null, target text not null,
  version bigint not null, details jsonb
);
alter table naturecare_private.nature_ai_tone enable row level security;
alter table naturecare_private.nature_ai_topics enable row level security;
alter table naturecare_private.nature_ai_routes enable row level security;
alter table naturecare_private.nature_ai_editor_log enable row level security;
revoke all on naturecare_private.nature_ai_tone,naturecare_private.nature_ai_topics,
  naturecare_private.nature_ai_routes,naturecare_private.nature_ai_editor_log from public,anon,authenticated,service_role;
insert into naturecare_private.nature_ai_topics(topic) values
 ('orders.followup'),('sales.pricing'),('sales.delivery'),('products.usage'),('products.warnings');
insert into naturecare_private.nature_ai_routes(task) values ('orders'),('sales'),('practice'),('account');
insert into naturecare_private.nature_ai_routes(task,policy) values
 ('provider.check','{"provider":"inherit","model":"configured","limit":1,"timeout":5}');

create or replace function public.nature_ai_followup(p_action text,p_scope jsonb,p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  owner_scope boolean := coalesce(p_scope->>'role'='owner' and p_scope->>'mode'='admin',false);
  t naturecare_private.nature_ai_topics;
  r naturecare_private.nature_ai_routes;
  l naturecare_private.nature_ai_lab;
  v bigint;
  verified boolean := false;
  saved text;
  proposal jsonb := p_data->'policy';
  target_id text := p_data->>'target';
  editor_id uuid := (p_scope->>'accountId')::uuid;
begin
  if p_scope->>'environment' is distinct from 'lab' or editor_id is null or
     p_scope->>'storeId' is null or p_scope->>'teamId' is null then raise exception 'invalid_scope'; end if;
  select * into strict l from naturecare_private.nature_ai_lab for share;
  if l.revision is distinct from (p_data->>'revision')::bigint then return '{"ok":false,"code":"stale_revision"}'; end if;
  if not owner_scope then
    if coalesce(p_scope->>'role','') not in ('marketer','supervisor') or p_scope->>'mode' is distinct from 'personal'
       or coalesce(l.settings->>'enabled','false')<>'true'
       or p_action not in ('desk','tone','report') then raise exception 'forbidden'; end if;
    perform 1 from naturecare_private.nature_ai_permissions where scope=p_scope and purpose='assistant'
      and expires_at>clock_timestamp() and granted_at=(p_data->>'granted')::timestamptz for share;
    if not found then return '{"ok":false,"code":"consent_required"}'; end if;
    if p_action='tone' then
      if p_data->>'plan' is distinct from 'warda' and p_data->>'tone' is not null then raise exception 'forbidden'; end if;
      insert into naturecare_private.nature_ai_tone(scope) values(p_scope) on conflict do nothing;
      update naturecare_private.nature_ai_tone set version=version+1,tone=p_data->>'tone'
        where scope=p_scope and version=(p_data->>'version')::bigint;
      if not found then return '{"ok":false,"code":"stale_revision"}'; end if;
    elsif p_action='report' then
      update naturecare_private.nature_ai_topics set
        missing=missing+(p_data->>'reason'='missing')::int,
        inaccurate=inaccurate+(p_data->>'reason'='inaccurate')::int where topic=target_id;
      if not found then raise exception 'invalid_topic'; end if;
    end if;
    select tone,version into saved,v from naturecare_private.nature_ai_tone where scope=p_scope;
    return jsonb_build_object('ok',true,'version',coalesce(v,0),'synced',saved is not null,
      'tone',case when p_data->>'plan'='warda' then saved end,
      'routes',(select jsonb_object_agg(task,policy) from naturecare_private.nature_ai_routes where task<>'provider.check'),
      'published',coalesce((select jsonb_agg(jsonb_build_object('topic',topic,'version',version,'source',source,'until',live_until))
        from naturecare_private.nature_ai_topics where stage='approved' and live_until>clock_timestamp()),'[]'::jsonb));
  end if;
  if p_action<>'probeRule' then
    select exists(select 1 from naturecare_private.nature_ai_operations
      where environment='lab' and scope=p_scope and account_id=editor_id::text and skill='provider.check'
        and provider='openai' and result_code='provider_ready' and state='succeeded'
        and fingerprint=p_data->>'probe' and finished_at>clock_timestamp()-interval '30 minutes') into verified;
  end if;
  if p_action='probeRule' then
    return (select policy from naturecare_private.nature_ai_routes where task='provider.check');
  elsif p_action in ('draft','publish','withdrawTopic') then
    select * into strict t from naturecare_private.nature_ai_topics where topic=target_id for update;
    if t.version is distinct from (p_data->>'version')::bigint or
      (p_action='publish' and (t.stage<>'draft' or t.source is distinct from p_data->>'source')) then
      return '{"ok":false,"code":"stale_revision"}';
    end if;
    update naturecare_private.nature_ai_topics set version=version+1,source=p_data->>'source',
      stage=case p_action when 'publish' then 'approved' when 'draft' then 'draft' else 'withdrawn' end,
      live_until=case when p_action='publish' then clock_timestamp()+interval '1 day' end,
      missing=case when p_action='publish' then 0 else missing end,
      inaccurate=case when p_action='publish' then 0 else inaccurate end
      where topic=target_id returning version into v;
  elsif p_action in ('trial','adopt','undo') then
    select * into strict r from naturecare_private.nature_ai_routes where task=target_id for update;
    if r.version is distinct from (p_data->>'version')::bigint
       or (p_action='adopt' and (r.trial is null or r.trial<>proposal))
       or (p_action='undo' and (r.previous is null or r.previous<>proposal))
       or (proposal->>'provider'='openai' and (not verified or target_id<>'provider.check'
             or proposal->>'model' is distinct from l.settings->>'model'))
       or proposal is null then return '{"ok":false,"code":"stale_revision"}'; end if;
    update naturecare_private.nature_ai_routes set version=version+1,
      trial=case when p_action='trial' then proposal end,
      previous=case when p_action='trial' then previous when p_action='adopt' then policy end,
      policy=case when p_action='trial' then policy else proposal end where task=target_id returning version into v;
  elsif p_action<>'editor' then raise exception 'invalid_action';
  end if;
  if v is not null then
    insert into naturecare_private.nature_ai_editor_log(actor,operation,target,version,details)
      values(editor_id,p_action,target_id,v,coalesce(proposal,p_data->'source'));
  end if;
  return jsonb_build_object('ok',true,'verified',verified,'topics',(select jsonb_agg(t1 order by topic) from naturecare_private.nature_ai_topics t1),
    'routes',(select jsonb_agg(r1 order by task) from naturecare_private.nature_ai_routes r1),
    'changes',(select coalesce(jsonb_agg(x),'[]'::jsonb) from (select at,operation,target,version
      from naturecare_private.nature_ai_editor_log order by id desc limit 12) x));
end $$;
revoke all on function public.nature_ai_followup(text,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.nature_ai_followup(text,jsonb,jsonb) to service_role;

-- Small permission-checked projection. Contact details, notes and payment codes stay in their native screens.
create or replace function public.nature_ai_orders(p_scope jsonb,p_order uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  actor uuid:=public.current_business_auth_id();
  member uuid:=naturecare_private.member_id();
  seller uuid:=case when member is null then naturecare_private.supervisor_storefront_user() end;
begin
  if actor is null or public.nature_ai_identity(actor,p_scope) is null or
     (member is null and seller is null) or p_scope->>'role' is distinct from
        (case when member is null then 'supervisor' else 'marketer' end)
     or not exists(select 1 from naturecare_private.nature_ai_permissions c
      cross join naturecare_private.nature_ai_lab l where c.scope->>'accountId'=actor::text
      and c.scope->>'role'=p_scope->>'role' and c.scope->>'storeId'=p_scope->>'storeId' and c.scope->>'teamId'=p_scope->>'teamId'
      and c.purpose='assistant' and c.expires_at>now() and l.settings->>'enabled'='true'
      and l.settings->'skills' ? 'sale.prepare' and l.settings->'accounts' ? actor::text
      and not (l.paused && array['lab.simulate','sale.prepare'])
      and exists(select from naturecare_private.nature_ai_routes where task='orders' and policy->>'provider'='local'))
     then raise exception 'forbidden'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id',q.id,'order_no',q.order_no,'status',q.status,'created_at',q.created_at,'status_at',q.status_at,'delivered_at',q.delivered_at,
    'pricing',(select jsonb_build_object('id',r.id,'order_id',q.id,'created_at',r.created_at,'status',r.status,
        'items',case when p_order is null then '[]'::jsonb else r.items end)
      from naturecare_private.order_edit_requests r where r.order_id=q.id and r.status='pending'
        and (r.membership_id=member or r.supervisor_auth_id=seller) order by r.created_at desc limit 1),
    'payment',jsonb_build_object('status',q.payment_status,'fulfillment',q.fulfillment_type),'cod',q.cod_state,
    'slot',(select jsonb_build_object('at',coalesce(f.deliver_from,f.due_at),'count',f.postpone_count)
      from naturecare_private.order_followups f where f.order_id=q.id and f.status='open' and f.kind='postpone'
        and f.captain_id=q.captain_id order by f.due_at,f.id limit 1),
    'callback',(select jsonb_build_object('id',m.id,'order_id',q.id,'opened_at',m.opened_at)
      from naturecare_private.marketer_followups m where m.order_id=q.id and m.closed_at is null order by m.opened_at desc limit 1),
    'contact_at',case when q.status='delivered' then (select max(m.confirmed_at)
      from naturecare_private.marketer_followups m where m.order_id=q.id and m.confirmed_at<=q.delivered_at) end,
    'items',case when p_order is not null and q.status='delivered' then
      (select jsonb_agg(jsonb_build_object('product_id',i.product_id,'name',s.product_name,'qty',i.qty,'unit_price',i.unit_price)
       order by i.id) from public.order_items i join public.order_price_snapshots s on s.item_id=i.id where i.order_id=q.id and i.offer->>'role' is distinct from 'free')
      else '[]'::jsonb end) order by q.created_at desc,q.id desc)
    from (select o.* from public.orders o where (o.membership_id=member or
      (o.seller_auth_id=seller and naturecare_private.supervisor_owns_sale(o,seller)))
      and (p_order is null or o.id=p_order) and o.order_source is distinct from 'personal_wallet'
      order by o.created_at desc,o.id desc limit 100) q),'[]'::jsonb);
end $$;
revoke all on function public.nature_ai_orders(jsonb,uuid) from public,anon,authenticated,service_role;
grant execute on function public.nature_ai_orders(jsonb,uuid) to authenticated;


-- Ordinary gallery alerts have no timeout. The assistant never rewrites another existing watch.
alter table public.availability_watches add column assistant_until timestamptz;
create or replace function public.nature_ai_watch(p_product uuid,p_province uuid,p_area uuid,p_qty integer,p_scope jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  member uuid:=naturecare_private.member_id();
  me uuid;
  actor uuid:=public.current_business_auth_id();
  line jsonb;
  deadline timestamptz:=now()+interval '7 days';
  watch_id uuid;
begin
  if member is null then me:=naturecare_private.supervisor_storefront_user(); end if;
  if (member is null and me is null) or actor is null or public.nature_ai_identity(actor,p_scope) is null or p_qty is null or p_qty not between 1 and 10000
    or not exists(select 1 from public.delivery_areas a join public.delivery_provinces d on d.id=a.province_id
      where a.id=p_area and d.id=p_province and a.active and d.active)
    or naturecare_private.marketer_visible_product(p_product) is not true
    or not exists(select 1 from naturecare_private.nature_ai_permissions c
      cross join naturecare_private.nature_ai_lab l where c.scope->>'accountId'=actor::text
      and c.scope->>'storeId'=p_scope->>'storeId' and c.scope->>'teamId'=p_scope->>'teamId'
      and c.scope->>'role'=p_scope->>'role' and l.settings->'accounts' ? actor::text
      and c.scope->>'role'=case when member is null then 'supervisor' else 'marketer' end
      and c.purpose='assistant' and c.expires_at>now() and l.settings->>'enabled'='true'
      and l.settings->'skills' ? 'sale.prepare' and not (l.paused && array['lab.simulate','sale.prepare'])
      and coalesce((select policy->>'provider' from naturecare_private.nature_ai_routes where task='sales'),'manual')='local') then
    raise exception 'forbidden'; end if;
  perform pg_advisory_xact_lock(hashtextextended('availability-watch:'||coalesce(member::text,'supervisor:'||me)||':'||p_product||':'||p_province,0));
  line:=naturecare_private.availability_line(p_product,p_qty,p_province,p_area);
  if line->>'state'='immediate' then return '{"state":"immediate"}'; end if;
  if coalesce(line->>'state','') not in ('on_request','unavailable','blocked') then raise exception 'not_watchable'; end if;
  update public.availability_watches set cancelled_at=now(),updated_at=now()
    where (member_id=member or supervisor_auth_id=me) and product_id=p_product and province_id=p_province
    and notified_at is null and cancelled_at is null and assistant_until<=now();
  insert into public.availability_watches(member_id,supervisor_auth_id,product_id,province_id,area_id,qty,assistant_until)
    values(member,me,p_product,p_province,p_area,p_qty,deadline) on conflict do nothing returning id into watch_id;
  if watch_id is null then return '{"state":"existing"}'; end if;
  return jsonb_build_object('state','watching','until',deadline,'id',watch_id);
end $$;
revoke all on function public.nature_ai_watch(uuid,uuid,uuid,integer,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.nature_ai_watch(uuid,uuid,uuid,integer,jsonb) to authenticated;

-- A separate explicit renewal in the ordinary gallery uses that gallery's original terms.
create function naturecare_private.reset_ai_watch_expiry() returns trigger language plpgsql set search_path='' as $$
begin
  if new.area_id is not null then new.assistant_until:=null; end if;
  return new;
end $$;
revoke all on function naturecare_private.reset_ai_watch_expiry() from public,anon,authenticated;
create trigger availability_gallery_renewal before update of qty,area_id on public.availability_watches
  for each row when (old.assistant_until is not null) execute function naturecare_private.reset_ai_watch_expiry();

create or replace function public.marketer_availability_watches() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); me uuid;
begin
  if member is null then
    me := naturecare_private.supervisor_storefront_user();
    if me is null then raise exception 'يتطلب عضوية فعالة'; end if;
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'product_id', w.product_id, 'product_name', p.name,
      'province_id', w.province_id, 'province_name', v.name, 'area_id', w.area_id, 'area_name', d.name, 'qty', w.qty,
      'created_at', w.created_at, 'notified_at', w.notified_at,
      'inquiry', (select jsonb_build_object('id', i.id, 'status', i.status, 'answer_kind', i.answer_kind, 'answer_text', i.answer_text,
          'answered_at', i.answered_at) from public.availability_inquiries i
        where (i.member_id = w.member_id or i.supervisor_auth_id = w.supervisor_auth_id)
          and i.product_id = w.product_id and i.province_id = w.province_id
        order by i.created_at desc limit 1))
      order by w.created_at desc)
    from public.availability_watches w join public.products p on p.id = w.product_id
    join public.delivery_provinces v on v.id = w.province_id left join public.delivery_areas d on d.id = w.area_id
    where (w.member_id = member or w.supervisor_auth_id = me)
      and w.cancelled_at is null and (w.assistant_until is null or w.assistant_until>now() or w.notified_at is not null)
      and (w.notified_at is null or w.notified_at > now() - interval '30 days')), '[]'::jsonb);
end $$;

create or replace function naturecare_private.refresh_product_availability(p_product uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare w record; line jsonb; ok boolean; pname text; where_name text; a public.product_availability; hash text;
begin
  if p_product is null then return; end if;
  select name into pname from public.products where id = p_product;
  for w in select * from public.availability_watches where product_id = p_product and notified_at is null and cancelled_at is null
    order by created_at for update skip locked loop
    -- Expire on a genuine stock event before sending any one-shot notification.
    if w.assistant_until is not null and (w.assistant_until<=now() or w.area_id is null) then
      update public.availability_watches set cancelled_at=now(),updated_at=now() where id=w.id;
      continue;
    end if;
    line := naturecare_private.availability_line(p_product, w.qty, w.province_id, w.area_id);
    ok := line ->> 'state' = 'immediate' or (line ->> 'state' = 'needs_area'
      and exists (select 1 from jsonb_array_elements(line -> 'areas') x where x ->> 'state' = 'immediate'));
    if ok then
      select coalesce(d.name || '، ', '') || v.name into where_name from public.delivery_provinces v
        left join public.delivery_areas d on d.id = w.area_id where v.id = w.province_id;
      perform naturecare_private.storefront_product_notice(w.member_id, w.supervisor_auth_id,
        'product-watch:' || w.id, p_product, w.province_id, 'عاد ' || pname || ' للطلب',
        case when line ->> 'state' = 'needs_area' then 'متاح الآن في بعض مناطق ' || where_name || '. افتحي المنتج للتحقق من منطقة الزبون.'
          else 'متاح الآن للطلب في ' || where_name || '.' end);
      update public.availability_watches set notified_at = now(), updated_at = now() where id = w.id;
    end if;
  end loop;
  select * into a from public.product_availability where product_id = p_product for update skip locked;
  if a.product_id is not null and a.mode = 'manual' then
    hash := md5(naturecare_private.availability_auto_scope(p_product)::text);
    if a.suggestion_hash is distinct from hash then
      update public.product_availability set suggestion_hash = hash, suggestion_changed_at = now() where product_id = p_product;
      if a.suggestion_hash is not null then
        perform public.notify('admin', null, 'availability_suggestion', 'info', 'تغيّر اقتراح التوفّر',
          pname || ': تغيّرت الكميات في المستودعات. راجعي إدارة التوفّر.', null);
      end if;
    end if;
  end if;
end $$;
commit;
