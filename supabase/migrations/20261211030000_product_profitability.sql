begin;
set local lock_timeout='5s';

-- A reporting-only expense journal. It never writes custody, wallets or investment contracts.
create table naturecare_private.profitability_expenses (
 id uuid primary key, at date not null, category text not null check(category in ('packaging','marketing','operating','inventory','other')),
 amount numeric(14,2) not null check(amount>0), currency text not null,
 product_id uuid references public.products(id), reference text not null check(length(btrim(reference)) between 3 and 120),
 reason text not null check(length(btrim(reason)) between 3 and 500), actor uuid not null, created_at timestamptz not null default clock_timestamp(),
 reversed_at timestamptz, reversed_by uuid, reverse_reason text,
 unique(reference)
);
alter table naturecare_private.profitability_expenses enable row level security;
revoke all on naturecare_private.profitability_expenses from public,anon,authenticated;

create function public.admin_profitability_expense(p_id uuid,p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare old naturecare_private.profitability_expenses; fresh naturecare_private.profitability_expenses; cur text:=naturecare_private.currency_label();
begin
 if not public.console_can_access('profitability',true) then raise sqlstate 'PT403' using message='يتطلب توثيق المصروف صلاحية تعديل الربحية'; end if;
 if p_id is null or p is null or jsonb_typeof(p)<>'object' then raise sqlstate 'PT400' using message='بيانات المصروف غير مكتملة'; end if;
 if p->>'action'='reverse' then
  select * into old from naturecare_private.profitability_expenses where id=p_id for update;
  if old.id is null then raise sqlstate 'PT404' using message='المصروف غير موجود';end if;
  if length(btrim(coalesce(p->>'reason','')))<3 then raise sqlstate 'PT400' using message='اكتب سبب عكس المصروف';end if;
  if old.reversed_at is null then update naturecare_private.profitability_expenses set reversed_at=clock_timestamp(),reversed_by=public.current_business_auth_id(),reverse_reason=p->>'reason' where id=p_id;end if;
  return jsonb_build_object('id',p_id,'reversed',true);
 end if;
 fresh.id:=p_id;fresh.at:=(p->>'at')::date;fresh.category:=p->>'category';fresh.amount:=(p->>'amount')::numeric;
 fresh.currency:=coalesce(nullif(p->>'currency',''),cur);fresh.product_id:=nullif(p->>'product','')::uuid;
 fresh.reference:=btrim(p->>'reference');fresh.reason:=btrim(p->>'reason');fresh.actor:=public.current_business_auth_id();
 if fresh.at is null or fresh.at>(now() at time zone 'Asia/Damascus')::date or fresh.amount is null or fresh.amount<=0 or fresh.amount>9999999999.99
 or (p->>'amount')::numeric<>round((p->>'amount')::numeric,2)
 or fresh.category is null or fresh.category not in ('packaging','marketing','operating','inventory','other') or fresh.currency<>cur
 or length(coalesce(fresh.reference,'')) not between 3 and 120 or length(coalesce(fresh.reason,'')) not between 3 and 500 then
  raise sqlstate 'PT400' using message='راجع تاريخ المصروف ومبلغه وتصنيفه ومرجعه وسببه والعملة';end if;
 insert into naturecare_private.profitability_expenses(id,at,category,amount,currency,product_id,reference,reason,actor)
 values(fresh.id,fresh.at,fresh.category,fresh.amount,fresh.currency,fresh.product_id,fresh.reference,fresh.reason,fresh.actor)
 on conflict(id) do nothing;
 select * into old from naturecare_private.profitability_expenses where id=p_id;
 if (old.at,old.category,old.amount,old.currency,old.product_id,old.reference,old.reason) is distinct from
 (fresh.at,fresh.category,fresh.amount,fresh.currency,fresh.product_id,fresh.reference,fresh.reason) then
 raise sqlstate 'PT409' using message='هذا المرجع سبق توثيقه ببيانات مختلفة';end if;
 return jsonb_build_object('id',old.id,'reversed',old.reversed_at is not null);
end $$;

-- Allocate order-wide amounts ONCE over the original invoice, before any report filter.
-- Cumulative rounding preserves the exact invoice total, including the last cent.
create view naturecare_private.profitability_lines as
with original as (
 select o.id order_id,o.order_no,o.created_at,o.delivered_at,o.status,o.status_at,o.province_id,o.area_id,o.captain_id,
  coalesce(o.fulfillment_warehouse_id,o.ship_warehouse) warehouse_id,o.order_source,coalesce(o.fulfillment_type,'delivery') fulfillment_type,
  coalesce(w.discount,o.discount) discount,coalesce(w.delivery_discount,o.delivery_discount) delivery_discount,
  rv.discount voucher_discount,rv.qty voucher_qty,
  case when w.order_id is not null then jsonb_build_object('id','personal-'||o.id,'title','عروض شراء من الرصيد','applied',w.offer) else o.offer end order_offer,i.id item_id,i.product_id,p.category_id,
  coalesce(pl.product_name,s.product_name,p.name) product_name,i.qty original_qty,
  case when o.status='returned' then i.qty else i.wallet_returned_qty end returned_qty,i.unit_price,i.offer,
  coalesce(pl.admin_price,s.admin_price,least(c.capital,i.unit_price)) admin_price,coalesce(pl.cost,c.cost) unit_cost,(pl.item_id is not null or c.item_id is not null) has_cost,(pl.item_id is not null or s.item_id is not null) has_price,
  case when pl.item_id is not null then coalesce((select sum((x->>'amount')::numeric) from jsonb_array_elements(pl.shares) x where x->>'role' in ('manager','deputy')),0) else coalesce(s.manager_share,0)+coalesce(s.deputy_share,0) end leadership_unit,
  coalesce(s.team_id,w.team_id) team_id,s.membership_id,s.supervisor_auth_id,s.manager_auth_id,s.deputy_auth_id,
  greatest(i.unit_price*i.qty,0) basis,
  case when w.order_id is not null then
    coalesce((select sum((x->>'discount')::numeric) from jsonb_array_elements(coalesce(w.offer,'[]'::jsonb)) x where x->>'scope'='product' and x->>'product_id'=i.product_id::text),0)
    +coalesce((select sum((x->>'discount')::numeric) from jsonb_array_elements(coalesce(w.offer,'[]'::jsonb)) x where x->>'scope'='order'),0)*i.unit_price*i.qty/nullif(o.items_total,0)
   when coalesce(i.offer->>'role','')='basket' and i.offer->>'id'=o.offer->>'id' then coalesce((i.offer->>'regular_admin_price')::numeric,s.admin_price,c.capital)*i.qty
   when i.offer is null or i.offer='{}'::jsonb then coalesce(s.admin_price,c.capital,i.unit_price)*i.qty else 0 end discount_basis,
  coalesce((select sum(x.qty) from naturecare_private.order_return_items x join naturecare_private.order_returns r on r.id=x.return_id where x.item_id=i.id and r.restock),0)
   +coalesce((select sum(x.qty) from naturecare_private.personal_return_items x join naturecare_private.personal_returns r on r.id=x.return_id where x.item_id=i.id and r.restock),0) restocked_qty
 from public.orders o join public.order_items i on i.order_id=o.id join public.products p on p.id=i.product_id
 left join public.order_price_snapshots s on s.item_id=i.id left join public.order_item_capital c on c.item_id=i.id
 left join naturecare_private.reward_order_lines rv on rv.item_id=i.id
 left join naturecare_private.personal_orders w on w.order_id=o.id left join naturecare_private.personal_order_lines pl on pl.item_id=i.id
 where o.status in ('delivered','returned') and o.delivered_at is not null
), weights as (
 select x.*,sum(discount_basis) over(partition by order_id) discount_denominator,
  sum(discount_basis) over(partition by order_id order by item_id rows unbounded preceding) discount_running,
  sum(basis) over(partition by order_id) denominator,
  sum(basis) over(partition by order_id order by item_id rows unbounded preceding) running,
  row_number() over(partition by order_id order by item_id) ordinal
 from original x
), amounts as (
 select x.*,
  case when voucher_qty is not null then voucher_discount when discount_denominator>0 then round(discount*discount_running/discount_denominator,2)-round(discount*(discount_running-discount_basis)/discount_denominator,2) when denominator>0 then round(discount*running/denominator,2)-round(discount*(running-basis)/denominator,2) when ordinal=1 then discount else 0 end line_order_discount,
  case when denominator>0 then round(delivery_discount*running/denominator,2)-round(delivery_discount*(running-basis)/denominator,2) when ordinal=1 then delivery_discount else 0 end delivery_support
 from weights x
), retained as (
 select a.*,case when voucher_qty is not null then
   line_order_discount-round(line_order_discount*least(returned_qty,voucher_qty)/voucher_qty,2)
  else round(line_order_discount*(original_qty-returned_qty)/original_qty,2) end retained_discount
 from amounts a
)
select a.*,original_qty-returned_qty qty,
 retained_discount order_discount,
 admin_price*(original_qty-returned_qty)-retained_discount revenue,
 unit_cost*(original_qty-returned_qty) cost,
 unit_cost*greatest(returned_qty-restocked_qty,0) unrecovered_cost,
 leadership_unit*(original_qty-returned_qty) leadership,
 case when coalesce(offer->>'role','')='free' then original_qty-returned_qty else 0 end free_qty,
 case when coalesce(offer->>'role','')='free' then 0 else greatest(coalesce((offer->>'regular_admin_price')::numeric,admin_price)-admin_price,0)*(original_qty-returned_qty) end line_discount
from retained a;
revoke all on naturecare_private.profitability_lines from public,anon,authenticated;

-- The journal imports source identities, not their duplicate appearances in wallet/custody statements.
create view naturecare_private.profitability_costs as
 select 'expense:'||e.id key,e.at::timestamp at time zone 'Asia/Damascus' at,e.category kind,e.product_id,null::uuid order_id,
 null::uuid captain_id,null::uuid warehouse_id,e.amount,e.currency,e.reference,e.reason,e.id manual_id
 from naturecare_private.profitability_expenses e where e.reversed_at is null
 union all
 select 'captain:'||r.id,r.decided_at,'captain_expense',null,null,r.captain_id,null,r.amount,naturecare_private.currency_label(),
 '#'||r.request_no,coalesce(r.note,'مصاريف عمل معتمدة'),null
 from naturecare_private.captain_payment_requests r where r.kind='expense' and r.status='approved'
 union all
 select 'incentive:'||l.id,l.created_at,'incentive',null,null,l.captain_id,null,
 case when l.kind='adjustment' then l.amount else l.amount end,l.currency,'حافز '||l.month,'استحقاق حافز معتمد، خارج أجرة التوصيل',null
 from naturecare_private.captain_incentive_ledger l where l.kind in ('accrual','adjustment')
 union all
 select 'reward-delivery:'||d.claim_id,d.created_at,'reward_delivery',f.product_id,null,d.captain_id,f.warehouse_id,d.amount,d.currency,
 '#'||f.request_no,'أجرة توصيل جائزة تمولها الشركة',null
 from naturecare_private.reward_delivery_payments d join naturecare_private.marketer_reward_fulfilment f on f.claim_id=d.claim_id
 union all
 select 'reward-product:'||f.claim_id,coalesce(c.decided_at,f.updated_at),'reward_product',f.product_id,null,f.captain_id,f.warehouse_id,
 f.company_cost,naturecare_private.currency_label(),'#'||f.request_no,'تكلفة الجائزة المثبتة عند إصدارها',null
 from naturecare_private.marketer_reward_fulfilment f join naturecare_private.marketer_reward_claims c on c.id=f.claim_id
 where c.state='fulfilled' and c.kind<>'cash' and f.company_cost>0
 union all
 select 'wallet-reward:'||l.id,l.created_at,'financial_reward',null,l.order_id,null,null,l.amount,naturecare_private.currency_label(),
 coalesce(l.ref_id::text,l.id::text),coalesce(l.reason,'مكافأة ممولة من الشركة'),null
 from naturecare_private.ledger_entries l where l.kind='admin_reward' and l.amount>0
 union all
 select 'ads:'||r.campaign_id,r.settled_at,'ads_overrun',c.product_id,null,null,null,r.company_covered_amount,q.wallet_currency,
 c.title,'تجاوز إعلان معتمد على الشركة فقط؛ ميزانية العضوة خارج تكلفة المنتج',null
 from naturecare_private.ads_receipts r join naturecare_private.ads_campaigns c on c.id=r.campaign_id
 join naturecare_private.ads_quotes q on q.id=r.quote_id where r.company_covered_amount>0;
revoke all on naturecare_private.profitability_costs from public,anon,authenticated;

create function public.admin_profitability_options() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.console_can_access('profitability',false) then raise sqlstate 'PT403' using message='يتطلب قراءة الربحية';end if;
 return jsonb_build_object('products',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name) order by name),'[]') from public.products),
 'categories',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name) order by name),'[]') from public.product_categories),
 'provinces',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name) order by name),'[]') from public.delivery_provinces),
 'areas',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'province_id',province_id) order by name),'[]') from public.delivery_areas),
 'captains',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name) order by name),'[]') from public.captains),
 'warehouses',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name) order by name),'[]') from public.warehouses),
 'teams',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name) order by name),'[]') from public.sales_teams),
 'currency',naturecare_private.currency_label(),'can_write',public.console_can_access('profitability',true));
end $$;

create function public.admin_profitability_report(p jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare dfrom date;dto date;date_basis_v text:=coalesce(nullif(p->>'date_basis',''),'delivered');pat text;
 product uuid:=nullif(p->>'product','')::uuid;category uuid:=nullif(p->>'category','')::uuid;province uuid:=nullif(p->>'province','')::uuid;
 area uuid:=nullif(p->>'area','')::uuid;captain uuid:=nullif(p->>'captain','')::uuid;warehouse uuid:=nullif(p->>'warehouse','')::uuid;team uuid:=nullif(p->>'team','')::uuid;
 off integer:=greatest(coalesce((p->>'offset')::integer,0),0);lim integer:=least(greatest(coalesce((p->>'limit')::integer,40),1),5000);
 cur text:=naturecare_private.currency_label();result jsonb;
begin
 if not public.console_can_access('profitability',false) then raise sqlstate 'PT403' using message='يتطلب قراءة الربحية';end if;
 if p is null or jsonb_typeof(p)<>'object' then raise sqlstate 'PT400' using message='فلاتر الربحية غير صالحة';end if;
 dfrom:=nullif(p->>'from','')::date;dto:=nullif(p->>'to','')::date;
 if dfrom>dto or date_basis_v not in ('created','delivered') or coalesce(p->>'profit','') not in ('','positive','negative','zero')
 or coalesce(p->>'quality','') not in ('','complete','missing') or coalesce(p->>'funding','') not in ('','company','investment')
 or coalesce(p->>'offer','') not in ('','with','without') or coalesce(p->>'returns','') not in ('','with','without')
 or coalesce(p->>'source','') not in ('','marketer_app','operations','captain_sale','personal_wallet')
 or coalesce(p->>'fulfillment','') not in ('','delivery','shipping') or coalesce(p->>'sort','') not in ('','profit_desc','profit_asc','revenue_desc','margin_desc','name') then
  raise sqlstate 'PT400' using message='راجع فترة التقرير وخيارات الفلاتر';end if;
 pat:=naturecare_private.like_pattern(left(p->>'search',120));
 return (
 with investment_links as materialized (
  select l.*,coalesce(s.unit_profit,c.unit_profit) unit_profit,coalesce(s.unit_cost,c.unit_cost) unit_principal,
   coalesce(s.currency,c.currency) investment_currency,
   sum(l.qty) over(partition by l.run_id,coalesce(l.position_id,l.campaign_id)) run_qty,
   sum(l.qty) over(partition by l.run_id,coalesce(l.position_id,l.campaign_id) order by l.id rows unbounded preceding) run_running,
   (select sum(p.profit) from naturecare_private.invest_payouts p join naturecare_private.invest_positions q on q.id=p.position_id
    where p.run_id=l.run_id and (q.id=l.position_id or (l.campaign_id is not null and q.campaign_id=l.campaign_id))) run_profit,
   (select sum(p.principal) from naturecare_private.invest_payouts p join naturecare_private.invest_positions q on q.id=p.position_id
    where p.run_id=l.run_id and (q.id=l.position_id or (l.campaign_id is not null and q.campaign_id=l.campaign_id))) run_principal
  from naturecare_private.invest_links l left join naturecare_private.invest_positions s on s.id=l.position_id
  left join naturecare_private.invest_campaigns c on c.id=l.campaign_id where l.status in ('eligible','settled','disputed')
 ), invest as materialized (
  select l.item_id,sum(case when l.run_id is not null then
    round(l.run_profit*l.run_running/l.run_qty,2)-round(l.run_profit*(l.run_running-l.qty)/l.run_qty,2) else l.qty*l.unit_profit end) amount,
   sum(round(l.run_profit*l.run_running/l.run_qty,2)-round(l.run_profit*(l.run_running-l.qty)/l.run_qty,2)) filter(where l.run_id is not null) paid,
   sum(l.qty*l.unit_principal) principal,
   sum(round(l.run_principal*l.run_running/l.run_qty,2)-round(l.run_principal*(l.run_running-l.qty)/l.run_qty,2)) filter(where l.run_id is not null) recovered,
   sum(l.qty) linked_qty,count(*) filter(where l.status='disputed') disputed,
   bool_or(l.investment_currency<>cur or (l.run_id is not null and l.run_profit is null)) mixed
  from investment_links l group by l.item_id
 ), scope as materialized (
  select l.*,case when v.mixed then null else coalesce(v.amount,0) end investment,case when v.mixed then null else coalesce(v.paid,0) end investment_paid,coalesce(v.principal,0) investment_principal,coalesce(v.recovered,0) recovered_principal,
   (coalesce(v.linked_qty,0)>l.qty or (coalesce(v.linked_qty,0)>0 and l.free_qty>0)) investment_review,coalesce(v.disputed,0) disputes,coalesce(v.mixed,false) mixed_investment,
   l.revenue-l.cost-l.unrecovered_cost-l.leadership-l.delivery_support-coalesce(v.amount,0) profit
  from naturecare_private.profitability_lines l left join invest v on v.item_id=l.item_id
  where (dfrom is null or (case when date_basis_v='created' then l.created_at else l.delivered_at end at time zone 'Asia/Damascus')::date>=dfrom)
   and (dto is null or (case when date_basis_v='created' then l.created_at else l.delivered_at end at time zone 'Asia/Damascus')::date<=dto)
   and (product is null or l.product_id=product) and (category is null or l.category_id=category) and (province is null or l.province_id=province)
   and (area is null or l.area_id=area) and (captain is null or l.captain_id=captain) and (warehouse is null or l.warehouse_id=warehouse)
   and (team is null or l.team_id=team) and (pat is null or lower(l.product_name) like pat or l.order_no::text like pat)
   and (nullif(p->>'source','') is null or l.order_source=p->>'source')
   and (nullif(p->>'fulfillment','') is null or l.fulfillment_type=p->>'fulfillment')
   and (nullif(p->>'offer','') is null or ((l.offer is not null and l.offer<>'{}'::jsonb) or l.discount>0 or l.delivery_discount>0)=(p->>'offer'='with'))
   and (nullif(p->>'returns','') is null or (l.returned_qty>0)=(p->>'returns'='with'))
   and (nullif(p->>'funding','') is null or (v.item_id is not null)=(p->>'funding'='investment'))
 ), filtered as materialized (
  select * from scope where (nullif(p->>'quality','') is null or (has_cost and has_price and unit_cost is not null and admin_price is not null and not mixed_investment)=(p->>'quality'='complete'))
 ), cost_scope as materialized (
  select e.*,pr.name product_name from naturecare_private.profitability_costs e left join public.products pr on pr.id=e.product_id
  where e.currency=cur and (dfrom is null or (e.at at time zone 'Asia/Damascus')::date>=dfrom) and (dto is null or (e.at at time zone 'Asia/Damascus')::date<=dto)
   and (product is null or e.product_id=product) and (category is null or pr.category_id=category)
   and (captain is null or e.captain_id=captain) and (warehouse is null or e.warehouse_id=warehouse)
   and (province is null and area is null and team is null and nullif(p->>'source','') is null and nullif(p->>'offer','') is null
        and nullif(p->>'funding','') is null and nullif(p->>'returns','') is null and nullif(p->>'fulfillment','') is null and nullif(p->>'quality','') is null)
   and (pat is null or lower(coalesce(pr.name,'')) like pat)
 ), product_keys as (select product_id from filtered union select product_id from cost_scope where product_id is not null),
 products as materialized (
  select k.product_id id,coalesce((select min(product_name) from filtered f where f.product_id=k.product_id),(select pr.name from public.products pr where pr.id=k.product_id)) name,
   coalesce(f.qty,0) qty,coalesce(f.free_qty,0) free_qty,coalesce(f.returned_qty,0) returned_qty,coalesce(f.orders,0) orders,
   f.revenue,f.cost,f.unrecovered_cost,f.leadership,f.delivery_support,f.investment,f.investment_paid,f.line_discount,f.order_discount,
   coalesce(f.missing,0) missing,coalesce(f.disputes,0) disputes,coalesce(e.amount,0) expenses,
   case when coalesce(f.missing,0)>0 then null else coalesce(f.profit,0)-coalesce(e.amount,0) end profit
  from product_keys k left join lateral (
   select sum(qty) qty,sum(free_qty) free_qty,sum(returned_qty) returned_qty,count(distinct order_id) orders,
    sum(revenue) revenue,sum(cost) cost,sum(unrecovered_cost) unrecovered_cost,sum(leadership) leadership,sum(delivery_support) delivery_support,
    sum(investment) investment,sum(investment_paid) investment_paid,sum(line_discount) line_discount,sum(order_discount) order_discount,
    count(*) filter(where not has_cost or not has_price or unit_cost is null or admin_price is null or mixed_investment) missing,sum(disputes) disputes,sum(profit) profit
   from filtered f where f.product_id=k.product_id
  ) f on true left join lateral (select sum(amount) amount from cost_scope e where e.product_id=k.product_id) e on true
 ), chosen as materialized (
  select *,case when revenue>0 then round(profit/revenue*100,2) end margin from products
  where nullif(p->>'profit','') is null or (p->>'profit'='positive' and profit>0) or (p->>'profit'='negative' and profit<0) or (p->>'profit'='zero' and profit=0)
 ), totals as (
  select count(*) products,coalesce(sum(qty),0) qty,coalesce(sum(free_qty),0) free_qty,coalesce(sum(returned_qty),0) returned_qty,
   coalesce(sum(revenue),0) revenue,coalesce(sum(cost),0) cost,coalesce(sum(unrecovered_cost),0) unrecovered_cost,
   coalesce(sum(leadership),0) leadership,coalesce(sum(delivery_support),0) delivery_support,coalesce(sum(investment),0) investment,
   coalesce(sum(investment_paid),0) investment_paid,coalesce(sum(expenses),0) expenses,
   coalesce(sum(missing),0) missing,coalesce(sum(disputes),0) disputes,coalesce(sum(line_discount),0) line_discount,coalesce(sum(order_discount),0) order_discount,
   case when coalesce(sum(missing),0)>0 then null else coalesce(sum(profit),0) end profit
  from chosen
 ), page as (
  select * from chosen order by
   case when coalesce(p->>'sort','profit_desc')='profit_desc' then profit end desc nulls last,
   case when p->>'sort'='profit_asc' then profit end asc nulls last,
   case when p->>'sort'='revenue_desc' then revenue end desc nulls last,
   case when p->>'sort'='margin_desc' then margin end desc nulls last,name,id limit lim offset off
 )
 select jsonb_build_object('schema',1,'as_of',now(),'currency',cur,'filters',p,'date_basis',date_basis_v,'offset',off,'limit',lim,
 'total',(select count(*) from chosen),'has_more',(select count(*) from chosen)>off+lim,
 'totals',(select to_jsonb(t) from totals t),'rows',coalesce((select jsonb_agg(to_jsonb(x)) from page x),'[]'::jsonb),
 'unallocated',coalesce((select sum(amount) from cost_scope where product_id is null),0),
 'costs',coalesce((select jsonb_agg(to_jsonb(e)) from (select * from cost_scope order by at desc,key limit 200) e),'[]'::jsonb),
 'costs_total',(select count(*) from cost_scope),
 'orders',coalesce((select jsonb_agg(to_jsonb(x)) from (
  select f.order_id id,f.order_no,min(f.delivered_at) at,sum(f.revenue) revenue,sum(f.cost) cost,sum(f.investment) investment,
   case when count(*) filter(where not f.has_cost or not f.has_price or f.admin_price is null or f.unit_cost is null or f.mixed_investment)>0 then null else sum(f.profit) end profit
  from filtered f join chosen c on c.id=f.product_id group by f.order_id,f.order_no order by f.order_no desc limit 100) x),'[]'::jsonb),
 'offers',coalesce((select jsonb_agg(to_jsonb(x)) from (
  select coalesce(f.offer->>'id',f.order_offer->>'id','none') id,
   coalesce(f.offer->>'title',f.order_offer->>'title','عرض طلب') name,count(distinct f.order_id) orders,
   sum(f.line_discount) line_discount,sum(f.order_discount) order_discount,sum(f.delivery_support) delivery_support,
   sum(f.free_qty) free_qty,case when count(*) filter(where f.free_qty>0 and (not f.has_cost or f.unit_cost is null))>0 then null else sum(f.unit_cost*f.free_qty) end free_cost,sum(f.revenue) revenue,case when count(*) filter(where not f.has_cost or not f.has_price or f.admin_price is null or f.unit_cost is null or f.mixed_investment)>0 then null else sum(f.profit) end profit
  from filtered f join chosen c on c.id=f.product_id
  where (f.offer is not null and f.offer<>'{}'::jsonb) or f.discount>0 or f.delivery_discount>0
  group by 1,2 order by sum(f.line_discount+f.order_discount+f.delivery_support) desc limit 100) x),'[]'::jsonb),
 'investments',coalesce((select jsonb_agg(to_jsonb(x)) from (
  select f.order_id,f.order_no,f.product_id,f.product_name,f.qty,f.returned_qty,f.investment,f.investment_paid,f.investment_principal,f.recovered_principal,f.investment_review,f.disputes,
   f.profit+f.investment before_investment,f.profit after_investment
  from filtered f join chosen c on c.id=f.product_id where f.investment>0 or f.disputes>0 or f.mixed_investment order by f.order_no desc,f.item_id limit 100) x),'[]'::jsonb),
 'coverage',jsonb_build_object('status','provisional','unrecovered_units',(select coalesce(sum(greatest(returned_qty-restocked_qty,0)),0) from filtered),
  'investment_review',(select count(*) from filtered where investment_review),
  'investment_incomplete',(select count(*) from filtered where mixed_investment),
  'foreign_costs',(select count(*) from naturecare_private.profitability_costs e where e.currency<>cur and (dfrom is null or (e.at at time zone 'Asia/Damascus')::date>=dfrom) and (dto is null or (e.at at time zone 'Asia/Damascus')::date<=dto)),
  'missing_dates',(select count(*) from public.orders where status in ('delivered','returned') and delivered_at is null),
  'unknown_reward_cost',(select count(*) from naturecare_private.marketer_reward_fulfilment f join naturecare_private.marketer_reward_claims c on c.id=f.claim_id where c.state='fulfilled' and c.kind='product' and f.company_cost=0),
  'policy','invoice-proportional-v1','warnings',jsonb_build_array(
   'ربحية طلبات الفترة حتى تاريخ التحديث؛ المصاريف بتاريخ اعتمادها. ليست قائمة دخل محاسبية مقفلة.',
   'المصاريف العامة بلا إسناد تبقى غير موزعة. الفلاتر التي لا يملك المصروف بياناتها تستبعده من النطاق ولا توزعه افتراضياً.',
   'المبالغ المرتجعة دون إعادة للجرد تظهر كتكلفة غير مستردة، وتحتاج تحديد حالة القطعة.',
   'الاستثمار من الروابط المسجلة؛ العقود والأهلية لا تتغير. رأس المال والصرف والتحويلات خارج الربح.',
   'الفواتير العامة والضرائب وفروق الصرف غير المسجلة لا تفترض صفراً. النتيجة مؤقتة حتى اكتمال المطابقة.')))
 );
end $$;
revoke all on function public.admin_profitability_options(),public.admin_profitability_report(jsonb),public.admin_profitability_expense(uuid,jsonb) from public,anon;
grant execute on function public.admin_profitability_options(),public.admin_profitability_report(jsonb),public.admin_profitability_expense(uuid,jsonb) to authenticated;
insert into naturecare_private.console_rpc_access(rpc,section,write_required) values
 ('admin_profitability_options','profitability',false),('admin_profitability_report','profitability',false),('admin_profitability_expense','profitability',true);
commit;
