begin;
set local lock_timeout = '5s';

create or replace function naturecare_private.console_sections() returns text[]
language sql immutable set search_path = '' as $$
 select array[
  'home','orders','catalogue','teams','coverage','stock','invoices','transfers','shipping','peer-stock',
  'finance','financial-statements','captain-requests','incentives','peer-cash','pickups','followups','decisions',
  'rounds','versions','rewards','profitability','goals','my-goals','points','investments','ad-funding',
  'diagnostics','activity','settings','staff','training'
 ]
$$;

-- An explicitly linked marketer retains access to the old book under the same identity.
-- Never link a legacy payment to a current person by name, phone or team.
create view naturecare_private.financial_people as
 select u.id, 'user'::text as person_type, u.id as user_id, null::uuid as captain_id,
  m.marketer_id as legacy_id, coalesce(m.name, a.name, d.name, nullif(u.raw_user_meta_data->>'name',''), u.email, 'مستخدم') as name,
  coalesce(m.phone, a.phone, u.phone) as phone,
  coalesce(a.role, case when m.id is not null then 'marketer' when d.auth_user_id is not null then 'admin' end, 'user') as role,
  t.name as team, t.join_code as team_code
 from auth.users u
 left join naturecare_private.staff_accounts a on a.user_id = u.id
 left join public.marketer_memberships m on m.auth_user_id = u.id
 left join public.sales_teams t on t.id = m.team_id
 left join lateral (select d.name, d.auth_user_id from public.admins d where d.auth_user_id = u.id limit 1) d on true
 where not exists (select 1 from public.captains c where c.auth_user_id = u.id)
 union all
 select c.id, 'captain', c.auth_user_id, c.id, null, c.name, c.phone, 'captain', null, null from public.captains c
 union all
 select m.id, 'membership', null, null, m.marketer_id, m.name, m.phone, 'marketer', t.name, t.join_code
 from public.marketer_memberships m join public.sales_teams t on t.id = m.team_id where m.auth_user_id is null
 union all
 select m.id, 'legacy', null, null, m.id, m.name, m.phone, 'legacy', null, null
 from public.marketers m where not exists (select 1 from public.marketer_memberships x where x.marketer_id = m.id);

revoke all on naturecare_private.financial_people from public, anon, authenticated;

create function public.admin_financial_people(p_search text default null, p_role text default null, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
 pat text := naturecare_private.like_pattern(left(p_search,120));
 off integer := greatest(coalesce(p_offset,0),0);
begin
 if not public.console_can_access('financial-statements',false) then
  raise sqlstate 'PT403' using message = 'يتطلب كشف الحساب صلاحية قراءة سجل الحركات المالية';
 end if;
 return (
  with page as materialized (
   select p.id, p.person_type, p.name, p.phone, p.role, p.team
   from naturecare_private.financial_people p
   where (p_role is null or p.role = p_role)
     and (pat is null or lower(p.name) like pat or coalesce(p.phone,'') like pat
        or lower(p.team) like pat or lower(p.team_code) like pat or p.id::text = btrim(p_search))
   order by p.name, p.person_type, p.id
   limit 21 offset off
  )
  select jsonb_build_object('has_more',(select count(*) > 20 from page),'rows',coalesce(
   (select jsonb_agg(to_jsonb(r) order by r.name, r.person_type, r.id)
    from (select * from page order by name, person_type, id limit 20) r),'[]'::jsonb))
 );
end $$;

-- New wallet entries timestamp the actual insert after acquiring the person lock.
-- Older entries retain their saved timestamp. Their posting order is still the ledger identity.
alter table naturecare_private.ledger_entries alter column created_at set default clock_timestamp();

-- Keys keep the original sequence within each source when several postings have the same timestamp.
-- The ledger feeds all posted kinds, including newly added ones. CASE only refines a display label.
create function naturecare_private.financial_rows(p_user uuid, p_captain uuid, p_legacy uuid, p_currency text)
returns table (
 book text, entry_key text, at timestamptz, kind text, source_kind text, amount numeric, currency text,
 role text, order_id uuid, ref_id uuid, reason text, actor uuid, detail jsonb, recorded_balance numeric
)
language sql stable set search_path = '' as $$
 select 'wallet', 'l' || lpad(l.id::text,20,'0'), l.created_at,
  case when l.kind = 'admin_reward' and l.dedupe_key like 'marketer-redemption:%' then 'points_cash'
       when l.kind = 'admin_reward' and l.dedupe_key like 'goal-voucher:%' then 'voucher_cash'
       when l.kind in ('withdrawal','withdrawal_release') and l.dedupe_key like 'pickup-edit:%' then 'withdrawal_edit'
       else l.kind end,
  l.kind, l.amount, p_currency, l.role, l.order_id, l.ref_id, l.reason, l.actor,
  case when w.id is not null then jsonb_build_object('request_no', w.request_no, 'status', w.status)
       when po.order_id is not null then jsonb_build_object('status', po.state) end,
  sum(l.amount) over (order by l.id rows unbounded preceding)
 from naturecare_private.ledger_entries l
 left join naturecare_private.withdrawals w on w.id = l.ref_id and w.user_id = p_user
   and l.kind in ('withdrawal','withdrawal_release')
 left join naturecare_private.personal_orders po on po.order_id = l.order_id and po.buyer_id = p_user
   and l.kind in ('personal_order_hold','personal_order_release','personal_order_refund')
 where l.user_id = p_user

 union all
 -- The request reduces available funds when reserved. Paying it is a separate event with zero further debit.
 select 'wallet', 'w' || w.id::text, w.decided_at, 'withdrawal_paid', 'withdrawal_paid', 0, p_currency,
  null, null, w.id, w.note, w.decided_by,
  jsonb_build_object('request_no',w.request_no,'gross',w.amount,'fee',w.fee,'net',w.amount-w.fee), null
 from naturecare_private.withdrawals w
 where w.user_id = p_user and w.status = 'paid' and w.decided_at is not null

 union all
 select 'wallet', 'p' || po.order_id::text, o.delivered_at, 'personal_order_paid', 'personal_order_paid', 0,
  p_currency, po.buyer_role, po.order_id, po.order_id, null, null, jsonb_build_object('gross',po.amount), null
 from naturecare_private.personal_orders po join public.orders o on o.id = po.order_id
 where po.buyer_id = p_user and po.state in ('paid','partially_refunded','refunded') and o.delivered_at is not null

 union all
 select 'investment', 'i' || lpad(i.seq::text,20,'0'), i.created_at, i.kind, i.kind,
  i.amount, i.currency, i.role, null, i.ref_id, i.reason, i.actor,
  jsonb_build_object('reference_type',i.ref_type,'entry_id',i.id,'link_id',i.link_id), i.balance_after
 from naturecare_private.invest_entries i where i.user_id = p_user

 union all
 select 'custody', 'c' || lpad(c.seq::text,20,'0'), c.at, c.kind, c.kind,
  c.amount, c.currency, 'captain', c.order_id, coalesce(c.withdrawal_id,c.payment_id,c.peer_transfer_id,c.invest_deposit_id),
  c.note, null, jsonb_build_object('scope',c.scope,'source',c.source), null
 from naturecare_private.custody_entries c where c.captain_id = p_captain

 union all
 -- Cash receipts from carriers concern the captain, but the company's custody was posted at delivery.
 select 'custody', 'h' || p.id::text || e.suffix, e.at, e.kind, e.kind, 0, p_currency,
  'captain', null, p.id, e.note, null,
  jsonb_build_object('carrier',s.name,'ref',p.payment_no,'gross',p.gross_amount,'fee',p.fees_total,
    'net',p.received_amount,'received_on',p.received_on), null
 from public.captain_carrier_payments p join public.shipping_companies s on s.id = p.company_id
 cross join lateral (values
  ('in',p.created_at,'carrier_receipt',p.note),('void',p.voided_at,'carrier_receipt_void',p.void_reason)
 ) e(suffix,at,kind,note) where p.captain_id = p_captain and e.at is not null

 union all
 select 'incentives', 'n' || lpad(l.entry_no::text,20,'0'), l.created_at, 'incentive_' || l.kind, l.kind,
  case when l.kind = 'payout' then -l.amount else l.amount end, l.currency, 'captain', null, l.statement_id,
  l.note, l.actor_id, jsonb_build_object('month',l.month,'paid_on',l.paid_on,'ref',l.reference), null
 from naturecare_private.captain_incentive_ledger l where l.captain_id = p_captain

 union all
 select 'legacy', 'r' || p.order_id::text, coalesce(p.delivered_at,o.status_at,o.created_at),
  'legacy_profit','legacy_profit',p.profit,p_currency,'marketer',p.order_id,p.order_id,null,null,
  jsonb_build_object('source','reconstructed'),null
 from public.order_profits p join public.orders o on o.id = p.order_id
 where p.marketer_id = p_legacy and p.status = 'delivered' and p.profit <> 0

 union all
 select 'legacy', 'm' || p.id::text, p.created_at, 'legacy_payment','legacy_payment',
  -p.amount,p_currency,'marketer',null,p.id,p.note,null,null,null
 from public.marketer_payments p where p.marketer_id = p_legacy
$$;
revoke all on function naturecare_private.financial_rows(uuid,uuid,uuid,text) from public, anon, authenticated;

create function public.admin_financial_statement(
 p_id uuid, p_person_type text, p_book text default null, p_from date default null, p_to date default null,
 p_flow text default null, p_kind text default null, p_cursor_at timestamptz default null, p_cursor_key text default null,
 p_limit integer default 40
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
 person naturecare_private.financial_people%rowtype;
 start_at timestamptz := naturecare_private.day_start(p_from);
 end_at timestamptz := naturecare_private.day_start(p_to + 1);
 page_size integer := least(greatest(coalesce(p_limit,40),1),100);
 currency_label text := naturecare_private.currency_label();
begin
 if not public.console_can_access('financial-statements',false) then
  raise sqlstate 'PT403' using message = 'يتطلب كشف الحساب صلاحية قراءة سجل الحركات المالية';
 end if;
 if (p_from is not null and not isfinite(p_from)) or (p_to is not null and not isfinite(p_to))
   or p_from > p_to or (p_cursor_at is null) <> (p_cursor_key is null)
   or (p_book is not null and p_book not in ('wallet','investment','custody','incentives','legacy'))
   or (p_flow is not null and p_flow not in ('in','out','event')) then
  raise sqlstate 'PT400' using message = 'فلاتر كشف الحساب غير صالحة';
 end if;
 select * into person from naturecare_private.financial_people p where p.id = p_id and p.person_type = p_person_type;
 if not found then raise sqlstate 'PT404' using message = 'الحساب المطلوب غير موجود'; end if;

 return (
  with raw as materialized (
   select r.* from naturecare_private.financial_rows(person.user_id,person.captain_id,person.legacy_id,currency_label) r
  ),
  books as (
   select 'wallet'::text as book where person.captain_id is null and person.person_type <> 'legacy'
   union select 'custody' where person.captain_id is not null
   union select 'legacy' where person.legacy_id is not null
   union select r.book from raw r
  ),
  balances as (
   select r.*,coalesce(r.recorded_balance, sum(r.amount) over (
      partition by r.book order by r.at,r.entry_key rows unbounded preceding
    )) as balance_after
   from raw r where p_book is null or r.book = p_book
  ),
  period as (
   select b.* from balances b
   where (start_at is null or b.at >= start_at) and (end_at is null or b.at < end_at)
  ),
  selection as materialized (
   select p.* from period p
   where (p_kind is null or p.kind = p_kind)
     and (p_flow is null or case when p.amount > 0 then 'in' when p.amount < 0 then 'out' else 'event' end = p_flow)
     and (p_cursor_at is null or (p.at,p.entry_key) < (p_cursor_at,p_cursor_key))
   order by p.at desc,p.entry_key desc limit page_size + 1
  ),
  page as (
   select * from selection order by at desc,entry_key desc limit page_size
  ),
  summaries as (
   select b.book, coalesce(min(r.currency),currency_label) as currency,
    count(distinct r.currency) > 1 as mixed_labels,
    coalesce(sum(r.amount) filter (where r.at < start_at),0) as opening,
    coalesce(sum(r.amount) filter (where end_at is null or r.at < end_at),0) as closing,
    coalesce(sum(r.amount) filter (where r.amount > 0 and (start_at is null or r.at >= start_at)
      and (end_at is null or r.at < end_at)),0) as total_in,
    coalesce(-sum(r.amount) filter (where r.amount < 0 and (start_at is null or r.at >= start_at)
      and (end_at is null or r.at < end_at)),0) as total_out
   from books b left join raw r on r.book = b.book
   group by b.book
  )
  select jsonb_build_object(
   'person',jsonb_build_object('id',person.id,'person_type',person.person_type,'name',person.name,'role',person.role,'team',person.team),
   'summaries',(select coalesce(jsonb_agg(to_jsonb(s) order by s.book),'[]'::jsonb) from summaries s),
   'kinds',(select coalesce(jsonb_agg(distinct r.kind order by r.kind),'[]'::jsonb)
            from raw r where p_book is null or r.book = p_book),
   'has_more',(select count(*) > page_size from selection),
   'next',(select jsonb_build_object('at',p.at,'key',p.entry_key) from page p order by p.at,p.entry_key limit 1),
   'rows',(select coalesce(jsonb_agg(
    (to_jsonb(p) - 'recorded_balance' - 'actor') || jsonb_build_object(
     'before',p.balance_after-p.amount,'order_no',o.order_no,
     'actor',case when p.actor is not null then naturecare_private.person_name(p.actor) end
    ) order by p.at desc,p.entry_key desc),'[]'::jsonb)
    from page p left join public.orders o on o.id = p.order_id)
  )
 );
end $$;
revoke all on function public.admin_financial_people(text,text,integer),
 public.admin_financial_statement(uuid,text,text,date,date,text,text,timestamptz,text,integer) from public, anon;
grant execute on function public.admin_financial_people(text,text,integer),
 public.admin_financial_statement(uuid,text,text,date,date,text,text,timestamptz,text,integer) to authenticated;

notify pgrst, 'reload schema';
commit;
