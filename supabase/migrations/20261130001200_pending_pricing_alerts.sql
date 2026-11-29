-- Owner decisions (29 Nov 2026) on two suggestions:
--  * A pending price approval (a product a captain added without the marketer's saved profit) is announced to the
--    marketer (push, already sent), to her supervisor (her sales page lists it with the marketer's number) and to the
--    administration (inbox notice and the console home under "needs your action"). From the console the
--    administration can open the order, approve on her behalf without profit, or reject.
--  * Withdrawal area: the statement tells the marketer app the area of her last withdrawal, so it can be suggested
--    by default; the app keeps that choice as her preference (suggest the last area, a fixed area, or none).

begin;
set local lock_timeout = '5s';

-- 1) Announce every new pending approval to the administration.
create function naturecare_private.announce_order_edit() returns trigger
language plpgsql security definer set search_path='' as $$
declare o public.orders; cap text; member text; supervisor text;
begin
 select * into o from public.orders where id=new.order_id;
 select name into cap from public.captains where id=new.captain_id;
 select m.name, coalesce(a.name,'المشرفة') into member, supervisor from public.marketer_memberships m
  join public.sales_teams t on t.id=m.team_id left join naturecare_private.staff_accounts a on a.user_id=t.supervisor_auth_id
  where m.id=new.membership_id;
 perform public.notify('admin',null,'order_edit','warn','منتجات بانتظار تسعير المسوّقة — طلب #'||o.order_no,
  'أضاف الكابتن '||coalesce(cap,'')||': '||(select string_agg((x->>'name')||' ×'||(x->>'qty'),'، ') from jsonb_array_elements(new.items) x)
  ||E'\nالمسوّقة: '||coalesce(member,'')||' · المشرفة: '||supervisor,o.id);
 return null;
end $$;
create trigger nc_announce_order_edit after insert on naturecare_private.order_edit_requests
 for each row execute function naturecare_private.announce_order_edit();

-- 2) One decision path for the marketer and for the administration acting on her behalf.
create function naturecare_private.decide_order_edit(p_request uuid, p_accept boolean, p_profits jsonb, p_note text, p_remember boolean, p_by text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r naturecare_private.order_edit_requests; o public.orders; x jsonb; q jsonb; quoted jsonb; lines jsonb := '[]'; line uuid; t numeric;
 n text := nullif(btrim(coalesce(p_note,'')),''); amount numeric; who text := case p_by when 'admin' then 'الإدارة نيابة عن المسوّقة' else 'المسوّقة' end;
begin
 select order_id into o.id from naturecare_private.order_edit_requests where id=p_request;
 if o.id is null then raise exception 'الطلب غير موجود'; end if;
 select * into o from public.orders where id=o.id for update;
 select * into r from naturecare_private.order_edit_requests where id=p_request for update;
 if r.status<>'pending' then raise exception 'تم البت في هذا التعديل'; end if;
 if length(coalesce(n,''))>500 then raise exception 'الملاحظة أطول من 500 حرف'; end if;
 if not coalesce(p_accept,false) then
  update naturecare_private.order_edit_requests set status='rejected', decided_at=now(), decision_note=n where id=r.id;
  insert into public.order_events(order_id,status,note) values(o.id,o.status,'رفضت '||who||' إضافة المنتجات'||coalesce(' — '||n,''));
  perform public.notify('captain',o.captain_id,'order_edit','warn','رُفضت المنتجات المضافة للطلب #'||o.order_no,coalesce(n,'بقي الطلب كما هو'),o.id);
  if p_by='admin' then perform naturecare_private.push_marketer_order(o.id,'رفضت الإدارة المنتجات التي أضافها الكابتن'); end if;
  return jsonb_build_object('status','rejected');
 end if;
 if o.status not in ('assigned','in_delivery','no_answer','closed','other') then
  update naturecare_private.order_edit_requests set status='expired', decided_at=now() where id=r.id;
  raise exception 'تغيّرت حالة الطلب؛ لم يعد التعديل متاحًا';
 end if;
 if jsonb_typeof(coalesce(p_profits,'{}')) is distinct from 'object' then raise exception 'راجع مبالغ الربح'; end if;
 for x in select value from jsonb_array_elements(r.items) loop
  if exists(select 1 from public.order_items where order_id=o.id and product_id=(x->>'product_id')::uuid) then
   update naturecare_private.order_edit_requests set status='expired', decided_at=now() where id=r.id;
   raise exception 'تغيّرت منتجات الطلب منذ إرسال التعديل؛ لم يعد متاحًا';
  end if;
  amount := coalesce(nullif(p_profits->>(x->>'product_id'),'')::numeric,0);
  lines := lines||jsonb_build_array(jsonb_build_object('product_id',x->>'product_id','qty',(x->>'qty')::int,'profit',amount));
 end loop;
 perform pg_advisory_xact_lock(61371,1); perform pg_advisory_xact_lock(61372,1);
 q := naturecare_private.quote_order(o.membership_id,o.province_id,o.area_id,lines);
 for quoted in select value from jsonb_array_elements(q->'items') loop
  insert into public.order_items(order_id,product_id,qty,unit_price,list_price)
   values(o.id,(quoted->>'product_id')::uuid,(quoted->>'qty')::int,(quoted->>'unit_price')::numeric,(quoted->>'unit_price')::numeric) returning id into line;
  perform naturecare_private.fix_line(line,o.membership_id,quoted);
  if coalesce(p_remember,false) then
   insert into naturecare_private.marketer_saved_profits(membership_id,product_id,amount) values(o.membership_id,(quoted->>'product_id')::uuid,(quoted->>'profit')::numeric)
    on conflict (membership_id,product_id) do update set amount=excluded.amount;
  end if;
 end loop;
 perform naturecare_private.sync_order_reservation(o.id);
 t := naturecare_private.retotal_order(o.id);
 update public.price_requests set status='rejected', admin_note='أُلغي لأن منتجات الطلب تغيّرت', decided_at=now() where order_id=o.id and status='pending';
 update naturecare_private.order_edit_requests set status='approved', decided_at=now(), decision_note=n,
  decided_profits=(select jsonb_object_agg(i->>'product_id',(i->>'profit')::numeric) from jsonb_array_elements(q->'items') i) where id=r.id;
 insert into public.order_events(order_id,status,note) values(o.id,o.status,'اعتمدت '||who||' المنتجات المضافة: '
  ||(select string_agg((i->>'name')||' ×'||(i->>'qty')||' بربح '||(i->>'profit'),'، ') from jsonb_array_elements(q->'items') i)||coalesce(' — '||n,''));
 perform public.notify('captain',o.captain_id,'order_edit','info','اعتُمدت المنتجات المضافة للطلب #'||o.order_no,'الإجمالي الجديد '||t,o.id);
 if p_by='admin' then perform naturecare_private.push_marketer_order(o.id,'اعتمدت الإدارة المنتجات التي أضافها الكابتن'); end if;
 return jsonb_build_object('status','approved','total',t);
end $$;

create or replace function public.marketer_decide_order_edit(p_request uuid, p_accept boolean, p_profits jsonb default '{}', p_note text default null, p_remember boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare member uuid := naturecare_private.member_id();
begin
 if member is null then raise exception 'يتطلب عضوية فعالة'; end if;
 if not exists(select 1 from naturecare_private.order_edit_requests where id=p_request and membership_id=member) then raise exception 'الطلب غير موجود'; end if;
 return naturecare_private.decide_order_edit(p_request,p_accept,p_profits,p_note,p_remember,'marketer');
end $$;

-- The administration decides on her behalf: approve without profit (her price only) or reject.
create function public.admin_decide_order_edit(p_request uuid, p_accept boolean, p_note text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 return naturecare_private.decide_order_edit(p_request,p_accept,'{}'::jsonb,p_note,false,'admin');
end $$;

-- 3) Pending approvals on the console home ("needs your action"), with what is needed to act.
alter function public.admin_attention() set schema naturecare_private;
alter function naturecare_private.admin_attention() rename to attention_base;
revoke all on function naturecare_private.attention_base() from public, anon, authenticated;

create function public.admin_attention() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare items jsonb := '[]'; r record; base jsonb; rows jsonb;
begin
 if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
 base := naturecare_private.attention_base();
 items := coalesce(base->'items','[]'::jsonb);
 select count(*) n, min(created_at) oldest into r from naturecare_private.order_edit_requests where status='pending';
 if r.n > 0 then
  select coalesce(jsonb_agg(x order by x->>'created_at'),'[]'::jsonb) into rows from (
   select jsonb_build_object('id',q.id,'order_id',q.order_id,'order_no',o.order_no,'created_at',q.created_at,'captain',c.name,
    'marketer',m.name,'marketer_phone',m.phone,'supervisor',coalesce(a.name,''),
    'items',(select string_agg((i->>'name')||' ×'||(i->>'qty'),'، ') from jsonb_array_elements(q.items) i)) x
   from naturecare_private.order_edit_requests q join public.orders o on o.id=q.order_id join public.captains c on c.id=q.captain_id
   join public.marketer_memberships m on m.id=q.membership_id left join public.sales_teams t on t.id=m.team_id
   left join naturecare_private.staff_accounts a on a.user_id=t.supervisor_auth_id
   where q.status='pending' order by q.created_at limit 10) v;
  items := jsonb_build_array(jsonb_build_object('id','order_edits','tone','amber','count',r.n,'oldest',r.oldest,'route','orders','rows',rows)) || items;
 end if;
 return jsonb_build_object('items', items, 'at', now());
end $$;

-- 4) The supervisor's sales page lists her marketers' pending approvals (to follow up with them).
create or replace function public.commerce_team_console(p_team uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.subscription_is_current() or not public.owner_runtime_available() or not exists(select 1 from public.sales_teams
 where id=p_team and supervisor_auth_id=naturecare_private.sales_actor() and active) then raise exception 'غير مسموح'; end if;
 return jsonb_build_object('members',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,'phone',m.phone,'status',m.status,'requested_at',m.requested_at) order by m.requested_at)
 from public.marketer_memberships m where m.team_id=p_team),'[]'::jsonb),
 'limits',(select jsonb_build_object('min',s.supervisor_min,'max',s.supervisor_max) from public.commerce_settings s where id),
 'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'price',p.price,'margin',coalesce(m.margin,t.default_margin)))
 from public.products p join public.sales_teams t on t.id=p_team left join public.team_product_margins m on m.team_id=p_team and m.product_id=p.id
 where p.active and p.app_published),'[]'::jsonb),
 'pricing',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'order_no',o.order_no,'marketer',m.name,'phone',m.phone,'captain',c.name,'created_at',q.created_at,
   'items',(select string_agg((i->>'name')||' ×'||(i->>'qty'),'، ') from jsonb_array_elements(q.items) i)) order by q.created_at)
 from naturecare_private.order_edit_requests q join public.marketer_memberships m on m.id=q.membership_id and m.team_id=p_team
 join public.orders o on o.id=q.order_id join public.captains c on c.id=q.captain_id where q.status='pending'),'[]'::jsonb));
end $$;

-- 5) The marketer app suggests the area of her last withdrawal.
create or replace function naturecare_private.statement_json(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'balance', naturecare_private.ledger_balance(p_user),
    'held', coalesce((select sum(amount) from naturecare_private.withdrawals where user_id = p_user and status = 'pending'), 0),
    'entries', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'role', e.role, 'amount', e.amount,
        'order_no', o.order_no, 'reason', e.reason, 'at', e.created_at) order by e.created_at desc, e.id desc)
      from (select * from naturecare_private.ledger_entries where user_id = p_user order by created_at desc, id desc limit 300) e
      left join public.orders o on o.id = e.order_id), '[]'::jsonb),
    'withdrawals', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'request_no', w.request_no, 'amount', w.amount, 'fee', w.fee,
        'net', w.amount - w.fee, 'status', w.status, 'stage', w.stage, 'area_id', w.area_id, 'area', a.name, 'captain', c.name,
        'requested_at', w.requested_at, 'decided_at', w.decided_at, 'note', w.note) order by w.requested_at desc)
      from (select * from naturecare_private.withdrawals where user_id = p_user order by requested_at desc limit 50) w
      left join public.delivery_areas a on a.id = w.area_id left join public.captains c on c.id = coalesce(w.delivered_by_captain, w.captain_id)), '[]'::jsonb),
    'last_area', (select jsonb_build_object('id', a.id, 'name', a.name, 'province_id', a.province_id)
      from naturecare_private.withdrawals w join public.delivery_areas a on a.id = w.area_id and a.active
      where w.user_id = p_user order by w.requested_at desc limit 1),
    'settings', (select jsonb_build_object('enabled', coalesce(s.withdrawals_enabled, false), 'min', coalesce(s.withdrawal_min, 0),
        'note', coalesce(s.withdrawal_note, ''), 'fee', coalesce(s.withdrawal_fee, 0)) from (select 1) x left join public.commerce_settings s on s.id))
$$;

revoke all on function naturecare_private.announce_order_edit(), naturecare_private.decide_order_edit(uuid,boolean,jsonb,text,boolean,text),
 naturecare_private.statement_json(uuid) from public, anon, authenticated;
revoke all on function public.marketer_decide_order_edit(uuid,boolean,jsonb,text,boolean), public.admin_decide_order_edit(uuid,boolean,text),
 public.admin_attention(), public.commerce_team_console(uuid) from public, anon;
grant execute on function public.marketer_decide_order_edit(uuid,boolean,jsonb,text,boolean), public.admin_decide_order_edit(uuid,boolean,text),
 public.admin_attention(), public.commerce_team_console(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
