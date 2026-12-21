begin;
set local lock_timeout='5s';
-- No hooks on the business wallet. A closed-lab month is denominated in fictional test credits only.
create table naturecare_private.nature_ai_work (
 scope jsonb not null, purpose text not null default 'assistant' check (purpose='assistant'),
 kind text not null check(kind in ('draft','job','care','attribution','report')), ref uuid not null,
 rev integer not null default 1, payload jsonb not null, expires timestamptz not null,
 changed timestamptz not null default now(), primary key(scope,kind,ref),
 foreign key(scope,purpose) references naturecare_private.nature_ai_permissions(scope,purpose) on delete cascade
);
create index nature_ai_work_expiry on naturecare_private.nature_ai_work(expires);
-- A quota receipt has no product, price or draft. Re-consenting never resets today's usage.
create table naturecare_private.nature_ai_outputs(
 actor uuid not null, ticket uuid not null, issued timestamptz not null default now(),primary key(actor,ticket)
);
alter table naturecare_private.nature_ai_outputs enable row level security;
revoke all on naturecare_private.nature_ai_outputs from public,anon,authenticated,service_role;
create table naturecare_private.nature_ai_trial_accounts (
 actor uuid primary key, balance integer not null default 300 check(balance>=0), until_at timestamptz,
 renewal boolean not null default false, agreed integer, latest uuid, ticket uuid, deadline timestamptz,
 quote integer, quote_revision bigint
);
create table naturecare_private.nature_ai_trial_receipts (
 actor uuid references naturecare_private.nature_ai_trial_accounts(actor) on delete cascade,
 receipt uuid primary key, reference uuid not null, amount integer not null,
 issued timestamptz not null default now(), until_at timestamptz, unique(actor,reference)
);
alter table naturecare_private.nature_ai_work enable row level security;
alter table naturecare_private.nature_ai_trial_accounts enable row level security;
alter table naturecare_private.nature_ai_trial_receipts enable row level security;
revoke all on naturecare_private.nature_ai_work,naturecare_private.nature_ai_trial_accounts,
 naturecare_private.nature_ai_trial_receipts from public,anon,authenticated,service_role;

-- Serialize activity across the app and web. Ticket, activation and reversal each have a distinct identity.
create function naturecare_private.nature_ai_trial(a uuid, action text, d jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
 b naturecare_private.nature_ai_trial_accounts;
 r naturecare_private.nature_ai_trial_receipts;
 price constant integer:=100;
 issued_id uuid:=gen_random_uuid();
 now_at timestamptz:=clock_timestamp();
 ticket_id uuid:=(d->>'key')::uuid;
 rev bigint:=(d->>'revision')::bigint;
begin
 insert into naturecare_private.nature_ai_trial_accounts(actor) values(a) on conflict do nothing;
 select * into strict b from naturecare_private.nature_ai_trial_accounts where actor=a for update;
 if action='previewMonth' then
   if b.until_at>now_at then return '{"ok":false,"code":"active"}'; end if;
   update naturecare_private.nature_ai_trial_accounts set ticket=gen_random_uuid(),deadline=now_at+interval '5 minutes',
     quote=price,quote_revision=rev where actor=a;
 elsif action='activate' then
   if not exists(select from naturecare_private.nature_ai_trial_receipts where actor=a and reference=ticket_id) then
     if b.ticket is distinct from ticket_id or ticket_id is null or b.deadline<=now_at or b.quote is distinct from price
       or b.quote_revision is distinct from rev or b.until_at>now_at or b.balance<price then
       return '{"ok":false,"code":"quote_expired"}';
     end if;
     update naturecare_private.nature_ai_trial_accounts set balance=balance-price,until_at=now_at+interval '1 month',
       renewal=(d->>'auto')::boolean,agreed=price,latest=issued_id,ticket=null,deadline=null where actor=a returning * into b;
     insert into naturecare_private.nature_ai_trial_receipts values(a,issued_id,ticket_id,-price,now_at,b.until_at);
   end if;
 elsif action in ('refund','renewal') then
   select * into r from naturecare_private.nature_ai_trial_receipts
     where receipt=(d->>'receipt')::uuid and actor=a and amount<0;
   if not found then return '{"ok":false,"code":"missing_receipt"}'; end if;
   if action='refund' and exists(select from naturecare_private.nature_ai_trial_receipts where actor=a and reference=r.receipt) then
     null;
   elsif b.latest is distinct from r.receipt or b.until_at is null or b.until_at<=now_at then
     return '{"ok":false,"code":"inactive"}';
   elsif action='refund' then
     insert into naturecare_private.nature_ai_trial_receipts values(a,issued_id,r.receipt,-r.amount,now_at,null);
     update naturecare_private.nature_ai_trial_accounts set balance=balance-r.amount,renewal=false,until_at=null,
       latest=null,ticket=null,deadline=null where actor=a;
   else
     update naturecare_private.nature_ai_trial_accounts set renewal=(d->>'auto')::boolean,agreed=price where actor=a;
   end if;
 elsif action='billing' and b.renewal and b.until_at<=now_at then
   -- No retroactive billing for months missed while the lab was offline.
   if b.balance>=price and b.agreed=price and b.until_at>now_at-interval '48 hours' then
     update naturecare_private.nature_ai_trial_accounts set balance=balance-price,until_at=now_at+interval '1 month',
       latest=issued_id,ticket=null,deadline=null where actor=a returning * into b;
     insert into naturecare_private.nature_ai_trial_receipts values(a,issued_id,gen_random_uuid(),-price,now_at,b.until_at);
   else
     update naturecare_private.nature_ai_trial_accounts set renewal=false where actor=a;
   end if;
 end if;
 select * into b from naturecare_private.nature_ai_trial_accounts where actor=a;
 return jsonb_build_object('ok',true,'trial',true,'price',price,'units',600,'balance',b.balance,'auto',b.renewal,
  'active',coalesce(b.until_at>now_at,false),'until',b.until_at,'latest',b.latest,
  'warning',coalesce(b.until_at between now_at and now_at+interval '48 hours',false),
  'ticket',case when action='previewMonth' then b.ticket end,'deadline',b.deadline,'start',now_at,'end',now_at+interval '1 month',
  'receipts',coalesce((select jsonb_agg(to_jsonb(x) order by issued desc) from
   (select receipt,reference,amount,issued from naturecare_private.nature_ai_trial_receipts where actor=a order by issued desc limit 8)x),'[]'));
end $$;
revoke all on function naturecare_private.nature_ai_trial(uuid,text,jsonb) from public,anon,authenticated,service_role;

-- A single owner section per call. Never project people, auth state, server paths, device IDs or raw logs.
create function naturecare_private.nature_ai_owner_rows(tool text) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare
 result jsonb;
 since_at timestamptz:=date_trunc('day',now() at time zone 'Asia/Damascus') at time zone 'Asia/Damascus' - interval '30 days';
begin
 if tool='shift' then
  select jsonb_agg(to_jsonb(x)) into result from (
   select coalesce(c.name,'بلا إسناد') as captain, count(*) as open_count,
   count(*) filter(where o.captain_id is null) as unassigned,
   count(*) filter(where f.kind='postpone') as deferred, count(*) filter(where f.repeats>1) as repeated,
   count(*) filter(where f.due_at<=now()) as late,min(f.due_at) as next_at,
   (array_agg(o.order_no order by f.due_at,o.created_at))[1:5] as refs
   from public.orders o left join public.captains c on c.id=o.captain_id
   left join lateral (select u.due_at,u.kind,u.postpone_count repeats from naturecare_private.order_followups u
    where u.order_id=o.id and u.status='open' and u.captain_id=o.captain_id order by u.due_at limit 1) f on true
   where o.status not in ('delivered','cancelled','returned','rejected','closed') and o.reassigned_to is null
    and (o.captain_id is null or f.kind is not null or o.status='no_answer')
   group by c.id,c.name order by late desc,open_count desc limit 20)x;
 elsif tool='supply' then
  select jsonb_agg(to_jsonb(x)) into result from (
   with holds as (select warehouse_id,product_id,count(distinct order_id) waiting,sum(short) missing,
    min(short) minimum from public.order_stock_holds where resolved_at is null group by 1,2)
   select w.name as destination,p.name as product,h.waiting,h.missing,h.minimum,coalesce(s.qty,0) as on_hand,
    (select coalesce(sum(qty),0) from public.stock_reservations where warehouse_id=w.id and product_id=p.id) reserved,
    (select coalesce(sum(greatest(i.remaining,0)),0) from public.stock_transfer_items i join public.stock_transfers t on t.id=i.transfer_id
      where t.destination_id=w.id and i.product_id=p.id and t.status in ('in_transit','partial')) incoming,
    (select count(*) from public.stock_transfer_items i join public.stock_transfers t on t.id=i.transfer_id
      where t.destination_id=w.id and i.product_id=p.id and (i.missing+i.damaged+i.excess)>0 and t.updated_at>=since_at) differences,
    donor.name as origin,donor.free as available
   from holds h join public.products p on p.id=h.product_id join public.warehouses w on w.id=h.warehouse_id
   left join public.stock s on s.warehouse_id=w.id and s.product_id=p.id
   left join lateral(select v.name,st.qty-coalesce((select sum(qty) from public.stock_reservations
     where product_id=p.id and warehouse_id=v.id),0)-coalesce((select sum(needed) from public.order_stock_holds
     where product_id=p.id and warehouse_id=v.id and resolved_at is null),0) free
     from public.stock st join public.warehouses v on v.id=st.warehouse_id
     where st.product_id=p.id and st.warehouse_id<>w.id order by free desc limit 1) donor on true
   order by (donor.free>=h.minimum) desc nulls last, h.waiting desc,h.missing desc limit 20)x;
 elsif tool='custody' then
   select jsonb_agg(to_jsonb(x)) into result from (
    select o.order_no as ref,o.shipping_stage as stage,o.cod_state as collection,o.cod_amount as due,o.shipping_confirmed_total as confirmed,
     o.shipping_confirmed_at as confirmed_at,
     (select count(*) from naturecare_private.shipping_receipts r where r.order_id=o.id and r.confirmed_at is not null) as documents,
     (select max(report_no) from naturecare_private.custody_audit_runs where completed_at<=now()
       and completed_at>=o.shipping_confirmed_at and payload is not null) as archive
    from public.orders o where o.shipping_company_id is not null and o.created_at>=since_at
    order by o.created_at desc limit 20)x;
 elsif tool='returns' then
   select jsonb_agg(to_jsonb(x)) into result from (
    select o.order_no as ref,r.created_at as at,r.refund as amount,s.amount as reversal,
      w.request_no as pickup,w.status as state,w.amount as requested,
      (select sum(e.amount) from naturecare_private.ledger_entries e where e.user_id=s.user_id
       and e.ref_id=w.id and e.kind in ('withdrawal','withdrawal_release')) as held,
      (select count(*) from naturecare_private.ledger_entries e where e.user_id=s.user_id and e.order_id=o.id
       and e.kind='order_return' and e.ref_id=r.id) as documents
    from naturecare_private.order_returns r join public.orders o on o.id=r.order_id
    left join naturecare_private.order_return_shares s on s.return_id=r.id and s.role='marketer'
    left join lateral(select * from naturecare_private.withdrawals v where v.user_id=s.user_id
     and v.requested_at<=r.created_at and (v.decided_at is null or v.decided_at>=r.created_at)
     order by v.requested_at desc limit 1)w on true
    where r.created_at>=since_at order by r.created_at desc limit 20)x;
 elsif tool='coverage' then
   select jsonb_agg(to_jsonb(x)) into result from (
    select a.name as region,c.active is true as covered,
    (select count(*) from public.order_stock_holds h join public.orders o on o.id=h.order_id where o.area_id=a.id and h.resolved_at is null) missing,
    (select count(*) from naturecare_private.order_followups f join public.orders o on o.id=f.order_id
      where o.area_id=a.id and f.status='open' and f.due_at<=now()) late,
    (select count(*) from naturecare_private.ads_campaigns ad join naturecare_private.ads_pages pg on pg.id=ad.page_id
     where ad.region=a.name and ad.archived_at is null and pg.access_state='verified' and not pg.simulated and pg.owner_id=ad.owner_id) verified
    from public.delivery_areas a left join public.captains c on c.id=a.captain_id where a.active
    order by missing desc,late desc,a.name limit 20)x;
 elsif tool='partner' then
   select jsonb_agg(to_jsonb(x)) into result from (
    select t.id as ref,t.currency,t.due,t.status as state,q.fee,q.tax,q.total,q.fx_rate,
     t.partner_invoice_ref is not null as invoiced,coalesce(sum(e.amount) filter(where e.kind='payment'),0) as paid,
     coalesce(sum(e.amount) filter(where e.kind='refund'),0) as refunded
    from naturecare_private.ads_partner_statements t join naturecare_private.ads_quotes q on q.id=t.quote_id and q.funding_partner_id=t.partner_id
    left join naturecare_private.ads_partner_ledger e on e.statement_id=t.id and e.partner_id=t.partner_id and e.currency=t.currency
    where t.created_at>=since_at group by t.id,q.id order by t.created_at desc limit 20)x;
 elsif tool='margin' then
   select jsonb_agg(to_jsonb(x)) into result from (
    select product_name product,sum(qty) units,sum(returned_qty) as returned,sum(revenue) as revenue,
     count(*) filter(where has_cost is not true) as missing,
     case when bool_and(has_cost is true) then sum(cost) end as cost,sum(unrecovered_cost) as loss,
     sum(leadership) as shares,sum(delivery_support) support,(array_agg(distinct order_no))[1:3] as refs
    from naturecare_private.profitability_lines where delivered_at>=since_at and status='delivered'
    group by product_id,product_name order by revenue desc nulls last limit 20)x;
 elsif tool='catalogue' then
   select jsonb_agg(to_jsonb(x)) into result from (
    select p.name product, nullif(trim(p.description),'') is null as incomplete, p.updated_at as at,
    not exists(select from public.product_media m where m.product_id=p.id and m.kind='image') as no_image,
    exists(select from public.product_media m join public.product_media b on m.url=b.url and b.product_id<>m.product_id where m.product_id=p.id) as shared,
    exists(select from public.products b where b.id<>p.id and b.active and lower(trim(b.name))=lower(trim(p.name))) as ambiguous
    from public.products p where p.active and p.archived_at is null
    order by no_image desc,incomplete desc,ambiguous desc,shared desc,p.name limit 20)x
    where x.no_image or x.shared or x.ambiguous or x.incomplete;
 elsif tool='system' then
   select jsonb_agg(to_jsonb(x)) into result from (
    select app,latest_build as build,latest_version as version,first_at,last_at,occurrences,severity,state
    from naturecare_private.diagnostics_issues where latest_trusted is true order by last_at desc limit 20)x;
 elsif tool='questions' then
   select jsonb_agg(to_jsonb(x)) into result from (
    select topic,version,stage,live_until,missing,inaccurate from naturecare_private.nature_ai_topics
    where missing+inaccurate>=5 order by missing+inaccurate desc)x;
 elsif tool='testAccounts' then
   select jsonb_build_array(jsonb_build_object('credits',coalesce(sum(-amount),0),'months',count(*) filter(where amount<0),
     'reversals',count(*) filter(where amount>0))) into result from naturecare_private.nature_ai_trial_receipts;
 elsif tool='impact' then
   select jsonb_agg(to_jsonb(x)) into result from (
    with classified as (
     select w.payload->>'arm' as arm,o.id,o.status,o.origin_team_id,
     o.total-coalesce((select sum(r.refund) from naturecare_private.order_returns r where r.order_id=o.id),0) as net
     from naturecare_private.nature_ai_work w join public.orders o on o.id=w.ref
     where w.kind='attribution' and o.created_at>=since_at and w.expires>now()),
    matched as (select origin_team_id from classified where origin_team_id is not null group by origin_team_id
      having count(*) filter(where arm='manual')>=5 and count(*) filter(where arm='assistant')>=5)
    select arm,count(distinct id) as samples,count(*) filter(where status='delivered') as delivered,
      sum(net) filter(where status='delivered') as net
    from classified join matched using(origin_team_id) group by arm having count(distinct id)>=5)x;
 else raise exception 'invalid_section'; end if;
 return coalesce(result,'[]'::jsonb);
end $$;
revoke all on function naturecare_private.nature_ai_owner_rows(text) from public,anon,authenticated,service_role;

-- Scope comes exclusively from the authenticated Edge handler. Never trust an actor, plan or team in the payload.
create function public.nature_ai_expand(p_action text,p_scope jsonb,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 actor_uid uuid:=(p_scope->>'accountId')::uuid;
 team uuid;
 member uuid;
 admin boolean:=p_scope->>'role'='owner' and p_scope->>'mode'='admin';
 supervisor boolean:=p_scope->>'role'='supervisor';
 warda boolean:=coalesce(p_data->>'plan'='warda',false);
 lab naturecare_private.nature_ai_lab;
 work_id uuid:=(p_data->>'key')::uuid;
 entry naturecare_private.nature_ai_work;
 permission_end timestamptz;
 seen_rev integer:=(p_data->>'version')::integer;
 term integer:=(p_data->>'period')::integer;
 today date:=(now() at time zone 'Asia/Damascus')::date;
 boundary timestamptz:=today::timestamp at time zone 'Asia/Damascus';
 seller_route text;
 report jsonb;
 dates jsonb;
 limit_count integer;
 item public.orders;
begin
 if actor_uid is null or p_scope->>'environment' is distinct from 'lab' or p_action is null
    or coalesce(p_scope->>'role','') not in ('owner','supervisor','marketer') then raise exception 'invalid_scope'; end if;
 select * into strict lab from naturecare_private.nature_ai_lab for share;
 if lab.revision is distinct from (p_data->>'revision')::bigint or lab.settings->>'enabled' is distinct from 'true'
    or 'lab.simulate'=any(lab.paused) then return '{"ok":false,"code":"lab_closed"}'; end if;
 if admin then
   return jsonb_build_object('ok',true,'rows',naturecare_private.nature_ai_owner_rows(p_action),'at',now());
 end if;
 if p_scope->>'mode' is distinct from 'personal' or p_scope->>'role'='owner' or 'sale.prepare'=any(lab.paused)
   or not (lab.settings->'skills' ? 'sale.prepare') or not (lab.settings->'accounts' ? actor_uid::text)
   then raise exception 'forbidden'; end if;
 select expires_at into permission_end from naturecare_private.nature_ai_permissions
   where scope=p_scope and purpose='assistant' and expires_at>clock_timestamp()
   and granted_at=(p_data->>'granted')::timestamptz for share;
 if not found then return '{"ok":false,"code":"consent_required"}'; end if;
 team:=(p_scope->>'teamId')::uuid;
 if supervisor then
   if not exists(select from public.sales_teams where id=team and active and supervisor_auth_id=actor_uid) then raise exception 'forbidden'; end if;
 else
   select id into member from public.marketer_memberships where auth_user_id=actor_uid and team_id=team and status='approved';
   if member is null then raise exception 'forbidden'; end if;
 end if;
 seller_route:=case when p_action in ('care','withdraw','remind','complaint','satisfied','attribute') then 'orders'
    when p_action in ('billing','previewMonth','activate','renewal','refund','profit','performance','team','scheduleReport','reports','resumeReport','cancelReport') then 'account' else 'sales' end;
 if not exists(select from naturecare_private.nature_ai_routes where task=seller_route and policy->>'provider'='local')
    then return '{"ok":false,"code":"manual_only"}'; end if;
 if p_action in ('billing','previewMonth','activate','renewal','refund') then
    return naturecare_private.nature_ai_trial(actor_uid,p_action,p_data);
 end if;
 perform pg_advisory_xact_lock(hashtextextended(actor_uid::text,417));
 delete from naturecare_private.nature_ai_work where scope=p_scope and expires<=now();
 if p_action in ('plans','sync','drop','jobs','queue','finish','cancel') then
   if p_action='sync' then
     if not warda or jsonb_array_length(p_data->'lines') not between 1 and 12 or
       exists(select from jsonb_array_elements(p_data->'lines') x where not exists(
       select from public.products p where p.id=(x->>'id')::uuid and p.active and p.app_published and p.archived_at is null))
       or (p_data->>'area' is not null and not exists(select from public.delivery_areas a where a.id=(p_data->>'area')::uuid
          and a.province_id=(p_data->>'province')::uuid and a.active))
       then return '{"ok":false,"code":"forbidden"}'; end if;
     select * into entry from naturecare_private.nature_ai_work where scope=p_scope and kind='draft' and ref=work_id;
     if coalesce(entry.rev,0)<>seen_rev then
       return jsonb_build_object('ok',true,'conflict',true,'remote',entry.payload,'version',entry.rev);
     end if;
     if seen_rev=0 and (select count(*) from naturecare_private.nature_ai_work where scope=p_scope and kind='draft')>=12
       then return '{"ok":false,"code":"capacity"}'; end if;
     insert into naturecare_private.nature_ai_work as work(scope,kind,ref,payload,expires) values(p_scope,'draft',work_id,
       p_data-array['granted','revision','plan','version','key'],least(permission_end,now()+interval '24 hours'))
       on conflict(scope,kind,ref) do update set rev=excluded.rev+work.rev,changed=now(),payload=excluded.payload,expires=excluded.expires;
   elsif p_action='drop' then
     delete from naturecare_private.nature_ai_work w where scope=p_scope and kind='draft' and ref=work_id and w.rev=seen_rev;
     if not found then return '{"ok":false,"code":"stale_revision"}'; end if;
   elsif p_action='queue' then
     if (not warda and p_data->>'job'<>'poster') or not exists(select from public.products
       where id=(p_data->>'product')::uuid and active and app_published and archived_at is null) then
       return '{"ok":false,"code":"forbidden"}'; end if;
     if exists(select from naturecare_private.nature_ai_work w where w.scope=p_scope and w.kind='job' and w.ref=work_id
       and (w.payload-'state')<>(p_data-array['granted','revision','plan','key'])) then return '{"ok":false,"code":"job_changed"}'; end if;
     if not exists(select from naturecare_private.nature_ai_work where scope=p_scope and kind='job' and ref=work_id) and
       (exists(select from naturecare_private.nature_ai_outputs where actor=actor_uid and ticket=work_id) or
       (select count(*) from naturecare_private.nature_ai_work where scope=p_scope and kind='job')>=30) then
       return '{"ok":false,"code":"capacity"}'; end if;
     insert into naturecare_private.nature_ai_work(scope,kind,ref,payload,expires)
       values(p_scope,'job',work_id,(p_data-array['granted','revision','plan','key'])||'{"state":"waiting"}',permission_end)
       on conflict do nothing;
   elsif p_action in ('finish','cancel') then
     select * into entry from naturecare_private.nature_ai_work where scope=p_scope and kind='job' and ref=work_id;
     if not found or (not warda and p_action='finish' and entry.payload->>'job'<>'poster') then
        return '{"ok":false,"code":"forbidden"}'; end if;
     if entry.payload->>'state'='waiting' then
       limit_count:=case when warda then 12 else 2 end;
       if p_action='finish' then
         if not exists(select from public.products where id=(entry.payload->>'product')::uuid and active and app_published and archived_at is null)
           then return '{"ok":false,"code":"unavailable"}'; end if;
         if (select count(*) from naturecare_private.nature_ai_outputs where actor=actor_uid and issued>=boundary)>=limit_count
           then return '{"ok":false,"code":"capacity"}'; end if;
         insert into naturecare_private.nature_ai_outputs(actor,ticket) values(actor_uid,work_id);
       end if;
       update naturecare_private.nature_ai_work w set rev=w.rev+1,changed=now(),payload=payload||
         jsonb_build_object('state',case when p_action='finish' then 'done' else 'cancelled' end)
         where scope=p_scope and kind='job' and ref=work_id;
     end if;
   end if;
   select coalesce(jsonb_agg(w.payload||jsonb_build_object('key',w.ref,'version',w.rev,'expires',w.expires,'changed',w.changed)
     order by w.changed desc),'[]') into report from naturecare_private.nature_ai_work w where w.scope=p_scope
     and w.kind=case when p_action in ('sync','drop','plans') then 'draft' else 'job' end
     and (w.kind='draft' or warda or w.payload->>'job'='poster');
   return jsonb_build_object('ok',true,'rows',report,'at',now());
 end if;

 -- Explicit measurement assignment only. A transition to the cart is not a delivery.
 if p_action='attribute' then
   select * into item from public.orders o where o.id=work_id and o.order_source is distinct from 'personal_wallet'
    and (o.membership_id=member or (supervisor and o.origin_team_id=team and naturecare_private.supervisor_owns_sale(o,actor_uid)));
   if not found or item.created_at<now()-interval '30 days' then return '{"ok":false,"code":"forbidden"}'; end if;
   if p_data->>'arm'='assistant' and not exists(select from naturecare_private.nature_ai_operations op
     where op.account_id=actor_uid::text and op.scope=p_scope and op.operation_id=p_data->>'operation'
     and op.review_state='transferred' and op.reviewed_at<=item.created_at and op.reviewed_at>=item.created_at-interval '1 day'
     and not exists(select from naturecare_private.nature_ai_work w where w.kind='attribution' and w.scope=p_scope
       and w.payload->>'operation'=op.operation_id and w.ref<>work_id))
     then return '{"ok":false,"code":"missing_receipt"}'; end if;
   if exists(select from naturecare_private.nature_ai_work w where scope=p_scope and kind='attribution'
     and ref=work_id and (payload->>'arm' is distinct from p_data->>'arm' or payload->>'operation' is distinct from p_data->>'operation'))
      then return '{"ok":false,"code":"already_tagged"}'; end if;
   insert into naturecare_private.nature_ai_work(scope,kind,ref,payload,expires)
     values(p_scope,'attribution',work_id,jsonb_build_object('arm',p_data->>'arm','operation',p_data->>'operation'),permission_end)
     on conflict do nothing;
   return jsonb_build_object('ok',true,'at',now());
 end if;
 if not warda then return '{"ok":false,"code":"forbidden"}'; end if;
 if p_action in ('scheduleReport','reports','resumeReport','cancelReport') then
   if p_action='scheduleReport' then
     if term is null or term not in (7,30) or
       (select count(*) from naturecare_private.nature_ai_work where scope=p_scope and kind='report')>=8
       then return '{"ok":false,"code":"capacity"}'; end if;
     insert into naturecare_private.nature_ai_work(scope,kind,ref,payload,expires) values
      (p_scope,'report',work_id,jsonb_build_object('period',term,'state','waiting','end',boundary),permission_end)
      on conflict do nothing;
   elsif p_action='cancelReport' then
     update naturecare_private.nature_ai_work set payload=payload||'{"state":"cancelled"}',changed=now()
       where scope=p_scope and kind='report' and ref=work_id and payload->>'state'='waiting';
   elsif p_action='resumeReport' then
     select * into entry from naturecare_private.nature_ai_work where scope=p_scope and kind='report' and ref=work_id;
     if not found or entry.payload->>'state'='cancelled' then return '{"ok":false,"code":"not_eligible"}'; end if;
     term:=(entry.payload->>'period')::integer;
     boundary:=(entry.payload->>'end')::timestamptz;
     -- Reread the fixed window after a restart. No stored profit or downloadable statement.
     p_action:='performance';
     update naturecare_private.nature_ai_work set payload=payload||'{"state":"done"}',changed=now()
      where scope=p_scope and kind='report' and ref=work_id and payload->>'state'='waiting';
   end if;
   if p_action<>'performance' then
     select coalesce(jsonb_agg(payload||jsonb_build_object('key',ref,'expires',expires) order by changed desc),'[]')
      into report from naturecare_private.nature_ai_work where scope=p_scope and kind='report';
     return jsonb_build_object('ok',true,'rows',report);
   end if;
 end if;
 if p_action='team' then
   if not supervisor or term is null or term not in (7,30) then return '{"ok":false,"code":"forbidden"}'; end if;
   select count(*) into limit_count from public.marketer_memberships where team_id=team and status='approved';
   if limit_count<5 then return '{"ok":true,"suppressed":true,"rows":[]}'; end if;
   with members as (select id,decided_at from public.marketer_memberships where team_id=team and status='approved'),
   sales as (select o.id,o.membership_id,o.status from public.orders o join members m on m.id=o.membership_id
    where o.created_at>=boundary-term*interval '1 day' and o.created_at<boundary and o.order_source is distinct from 'personal_wallet'
    and exists(select from naturecare_private.membership_periods v where v.team_id=team and v.member_id=m.id and v.started_at<=o.created_at and v.ended_at is null)),
   leaders as (select p.name,sum(i.qty-coalesce(r.qty,0)) units from sales s join public.order_items i on i.order_id=s.id
    join public.products p on p.id=i.product_id left join lateral(select sum(z.qty) qty from naturecare_private.order_return_items z
     where z.item_id=i.id)r on true where s.status='delivered' and i.offer->>'role' is distinct from 'free'
     group by p.id,p.name having count(distinct s.membership_id)>=5 order by units desc limit 3)
   select jsonb_build_object('members',limit_count,'orders',count(*),'delivered',count(*) filter(where status='delivered'),
    'late',count(*) filter(where status='no_answer'),'active',count(distinct membership_id),
    'newcomers',(select count(*) from members where decided_at>=boundary-term*interval '1 day'),
    'leaders',coalesce((select jsonb_agg(to_jsonb(leaders)) from leaders),'[]')) into report from sales;
   return jsonb_build_object('ok',true,'summary',report,'at',now(),'end',boundary);
 end if;
 if p_action='performance' and term in (7,30) then
   with windows as (select i,boundary-(i+1)*term*interval '1 day' lo,boundary-i*term*interval '1 day' hi from generate_series(0,1) i)
   select jsonb_agg(summary order by n) into report from (select w.i as n,jsonb_build_object('start',lo,'end',hi,'accepted',count(o.id),
    'delivered',count(o.id) filter(where o.status='delivered'),'profit',
    case when count(o.id) filter(where o.status='delivered' and g.amount is null)>0 then null else coalesce(sum(g.amount),0) end)
    summary from windows w left join public.orders o on
     o.created_at>=lo and o.created_at<hi and o.order_source is distinct from 'personal_wallet' and
     (o.membership_id=member or (supervisor and o.origin_team_id=team and naturecare_private.supervisor_owns_sale(o,actor_uid)))
    left join lateral(select sum(e.amount) amount from naturecare_private.ledger_entries e where e.user_id=actor_uid and e.order_id=o.id
     and e.role=p_scope->>'role' and e.kind in ('order_profit','order_return','exchange_profit'))g on true group by w.i,w.lo,w.hi) grouped;
 end if;

 if p_action='profit' then
   select jsonb_build_object('ref',o.order_no,'id',o.id,'expected',
     (select sum(i.qty*s.marketer_profit) from public.order_items i join public.order_price_snapshots s on s.item_id=i.id where i.order_id=o.id),
     'entries',coalesce((select jsonb_agg(jsonb_build_object('ref',e.id,'at',e.created_at,'kind',e.kind,'amount',e.amount) order by e.created_at)
      from naturecare_private.ledger_entries e where e.user_id=actor_uid and e.order_id=o.id and e.role=p_scope->>'role'
      and e.kind in ('order_profit','order_return','exchange_profit')),'[]')) into report
    from public.orders o where o.id=work_id and o.order_source is distinct from 'personal_wallet'
     and (o.membership_id=member or (supervisor and o.origin_team_id=team and naturecare_private.supervisor_owns_sale(o,actor_uid)));
   if not found then return '{"ok":false,"code":"forbidden"}'; end if;
   return jsonb_build_object('ok',true,'detail',report,'at',now());
 elsif p_action='adReview' then
   select jsonb_build_object('covered',a.active and (coalesce(c.active,false) or a.shipping_company_id is not null),
    'meta',exists(select from naturecare_private.ads_pages where owner_id=actor_uid and access_state='verified' and not simulated),
    'approved',exists(select from public.products where active and app_published and archived_at is null and id=(p_data->>'product')::uuid))
    into report from public.delivery_areas a left join public.captains c on c.id=a.captain_id where a.id=(p_data->>'area')::uuid;
   return jsonb_build_object('ok',true,'ad',report,'at',now());
 elsif p_action='campaign' then
   select jsonb_agg(to_jsonb(x)) into report from (
    select ad.title,count(*) as samples,count(*) filter(where o.status='delivered') as delivered,
     sum(o.total-coalesce(r.refund,0)) filter(where o.status='delivered') as net
    from naturecare_private.ads_campaigns ad join naturecare_private.ads_order_attribution a on a.campaign_id=ad.id and a.verified_at is not null
    join public.orders o on o.id=a.order_id left join lateral(select sum(refund) refund from naturecare_private.order_returns where order_id=o.id)r on true
    where ad.owner_id=actor_uid and o.created_at>=boundary-interval '30 days' and
     (o.membership_id=member or (supervisor and o.origin_team_id=team and naturecare_private.supervisor_owns_sale(o,actor_uid)))
    group by ad.id,ad.title having count(*)>=5 order by samples desc limit 10)x;
 elsif p_action in ('care','remind','withdraw','complaint','satisfied') then
   if p_action='withdraw' then
     update naturecare_private.nature_ai_work set payload=payload-array['day','consented'],changed=now()
      where scope=p_scope and kind='care' and ref=work_id;
   elsif p_action<>'care' then
     select * into item from public.orders o where o.id=work_id and o.status='delivered' and o.delivered_at is not null
      and o.order_source is distinct from 'personal_wallet' and (o.membership_id=member or
        (supervisor and o.origin_team_id=team and naturecare_private.supervisor_owns_sale(o,actor_uid)));
     if not found then return '{"ok":false,"code":"forbidden"}'; end if;
     select * into entry from naturecare_private.nature_ai_work where scope=p_scope and kind='care' and ref=work_id;
     if p_action<>'complaint' and (entry.payload ? 'complaint' or exists(select from naturecare_private.order_returns where order_id=item.id)
       or (p_action='remind' and ((p_data->>'day')::date<today or (p_data->>'day')::date>today+1
        or ((p_data->>'day')::date+time '10:00') at time zone 'Asia/Damascus'>=permission_end
        or ((p_data->>'day')::date=today and extract(hour from now() at time zone 'Asia/Damascus')>=19)))
       or (p_action='satisfied' and (entry.payload ? 'asked' or extract(hour from now() at time zone 'Asia/Damascus') not between 10 and 18)))
       then return '{"ok":false,"code":"not_eligible"}'; end if;
     dates:=case p_action when 'complaint' then jsonb_build_object('complaint',now())
       when 'remind' then coalesce(entry.payload,'{}')||jsonb_build_object('day',p_data->>'day','consented',now())
       else coalesce(entry.payload,'{}')||jsonb_build_object('asked',now()) end;
     insert into naturecare_private.nature_ai_work(scope,kind,ref,payload,expires) values(p_scope,'care',work_id,dates,permission_end)
      on conflict(scope,kind,ref) do update set payload=excluded.payload,changed=now();
   end if;
   select jsonb_agg(to_jsonb(x)) into report from (
     select o.id,o.order_no as ref,o.delivered_at as at,w.payload as consent,
      exists(select from naturecare_private.order_returns r where r.order_id=o.id) as returned,
      exists(select from public.orders n join public.order_items ni on ni.order_id=n.id
       join public.order_items oi on oi.order_id=o.id and ni.product_id=oi.product_id
       where n.customer_account_id=o.customer_account_id and n.id<>o.id and n.created_at>o.delivered_at
       and (n.membership_id=member or (supervisor and n.origin_team_id=team and naturecare_private.supervisor_owns_sale(n,actor_uid)))
       and n.status not in ('cancelled','returned')) as repeated
      from public.orders o left join naturecare_private.nature_ai_work w on w.scope=p_scope and w.ref=o.id and w.kind='care'
      where o.status='delivered' and o.delivered_at is not null and o.order_source is distinct from 'personal_wallet'
       and (o.membership_id=member or (supervisor and o.origin_team_id=team and naturecare_private.supervisor_owns_sale(o,actor_uid)))
      order by w.changed desc nulls last,o.delivered_at desc limit 30)x;
 end if;
 if p_action not in ('care','remind','withdraw','complaint','satisfied','performance','campaign') then raise exception 'unknown_tool'; end if;
 return jsonb_build_object('ok',true,'rows',coalesce(report,'[]'),'at',now(),'expires',permission_end);
end $$;
revoke all on function public.nature_ai_expand(text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.nature_ai_expand(text,jsonb,jsonb) to service_role;
commit;
