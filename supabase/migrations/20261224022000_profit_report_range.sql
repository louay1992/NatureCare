-- The profit report reads the orders of its period only (load test of 23 December 2026, docs/perf/scale-review-2026-12.ar.md).
-- The console's home asks it for one day at every load, and it worked out every order ever delivered first: 7.5 seconds at
-- 150,000 orders, a month 16 seconds. Now 0.14 and under 2 seconds. The figures are the same;
-- tests/profit-report-range.test.cjs compares them with the definitions this file replaces.
--
-- * The windows of profitability_invoice_lines are per order. An order has one creation and one delivery time, so naming
--   them beside it changes no window, and lets PostgreSQL apply a filter on them before the windows and not after.
-- * profitability_lines reads those lines twice. PostgreSQL keeps a full copy of a CTE read twice, and no filter enters it:
--   NOT MATERIALIZED reads them where they are needed.
-- * The report added up each product by reading all the lines again for it. It now groups them once.
-- Columns, order, owner and grants stay.
create or replace view naturecare_private.profitability_invoice_lines as
 WITH original AS (
         SELECT o.id AS order_id,
            o.order_no,
            o.created_at,
            o.delivered_at,
            o.status,
            o.status_at,
            o.province_id,
            o.area_id,
            o.captain_id,
            COALESCE(o.fulfillment_warehouse_id, o.ship_warehouse) AS warehouse_id,
            o.order_source,
            COALESCE(o.fulfillment_type, 'delivery'::text) AS fulfillment_type,
            (COALESCE(w.discount, o.discount) - COALESCE(( SELECT sum(d.discount) AS sum
                   FROM naturecare_private.reward_order_lines d
                     JOIN order_items j ON j.id = d.item_id
                  WHERE j.order_id = o.id AND d.supervisor_voucher_id IS NOT NULL), 0::numeric))::numeric(12,2) AS discount,
            COALESCE(w.delivery_discount, o.delivery_discount) AS delivery_discount,
            rv.discount AS voucher_discount,
            rv.qty AS voucher_qty,
                CASE
                    WHEN w.order_id IS NOT NULL THEN jsonb_build_object('id', 'personal-'::text || o.id, 'title', 'عروض شراء من الرصيد', 'applied', w.offer)
                    ELSE o.offer
                END AS order_offer,
            i.id AS item_id,
            i.product_id,
            p.category_id,
            COALESCE(pl.product_name, s.product_name, p.name) AS product_name,
            i.qty AS original_qty,
                CASE
                    WHEN o.status = 'returned'::text THEN i.qty
                    ELSE i.wallet_returned_qty
                END AS returned_qty,
            i.unit_price,
            i.offer,
            COALESCE(pl.admin_price, s.admin_price, LEAST(c.capital, i.unit_price)) AS admin_price,
            COALESCE(pl.cost, c.cost) AS unit_cost,
            pl.item_id IS NOT NULL OR c.item_id IS NOT NULL AS has_cost,
            pl.item_id IS NOT NULL OR s.item_id IS NOT NULL AS has_price,
                CASE
                    WHEN pl.item_id IS NOT NULL THEN COALESCE(( SELECT sum((x.value ->> 'amount'::text)::numeric) AS sum
                       FROM jsonb_array_elements(pl.shares) x(value)
                      WHERE (x.value ->> 'role'::text) = ANY (ARRAY['manager'::text, 'deputy'::text])), 0::numeric)
                    ELSE COALESCE(s.manager_share, 0::numeric) + COALESCE(s.deputy_share, 0::numeric)
                END AS leadership_unit,
            COALESCE(s.team_id, w.team_id) AS team_id,
            s.membership_id,
            s.supervisor_auth_id,
            s.manager_auth_id,
            s.deputy_auth_id,
            GREATEST(i.unit_price * i.qty::numeric, 0::numeric) AS basis,
                CASE
                    WHEN w.order_id IS NOT NULL THEN COALESCE(( SELECT sum((x.value ->> 'discount'::text)::numeric) AS sum
                       FROM jsonb_array_elements(COALESCE(w.offer, '[]'::jsonb)) x(value)
                      WHERE (x.value ->> 'scope'::text) = 'product'::text AND (x.value ->> 'product_id'::text) = i.product_id::text), 0::numeric) + COALESCE(( SELECT sum((x.value ->> 'discount'::text)::numeric) AS sum
                       FROM jsonb_array_elements(COALESCE(w.offer, '[]'::jsonb)) x(value)
                      WHERE (x.value ->> 'scope'::text) = 'order'::text), 0::numeric) * i.unit_price * i.qty::numeric / NULLIF(o.items_total, 0::numeric)
                    WHEN COALESCE(i.offer ->> 'role'::text, ''::text) = 'basket'::text AND (i.offer ->> 'id'::text) = (o.offer ->> 'id'::text) THEN COALESCE((i.offer ->> 'regular_admin_price'::text)::numeric, s.admin_price, c.capital) * i.qty::numeric
                    WHEN i.offer IS NULL OR i.offer = '{}'::jsonb THEN COALESCE(s.admin_price, c.capital, i.unit_price) * i.qty::numeric
                    ELSE 0::numeric
                END AS discount_basis,
            COALESCE(( SELECT sum(x.qty) AS sum
                   FROM naturecare_private.order_return_items x
                     JOIN naturecare_private.order_returns r ON r.id = x.return_id
                  WHERE x.item_id = i.id AND r.restock), 0::bigint) + COALESCE(( SELECT sum(x.qty) AS sum
                   FROM naturecare_private.personal_return_items x
                     JOIN naturecare_private.personal_returns r ON r.id = x.return_id
                  WHERE x.item_id = i.id AND r.restock), 0::bigint) AS restocked_qty
           FROM orders o
             JOIN order_items i ON i.order_id = o.id
             JOIN products p ON p.id = i.product_id
             LEFT JOIN order_price_snapshots s ON s.item_id = i.id
             LEFT JOIN order_item_capital c ON c.item_id = i.id
             LEFT JOIN naturecare_private.reward_order_lines rv ON rv.item_id = i.id AND rv.supervisor_voucher_id IS NULL
             LEFT JOIN naturecare_private.personal_orders w ON w.order_id = o.id
             LEFT JOIN naturecare_private.personal_order_lines pl ON pl.item_id = i.id
          WHERE (o.status = ANY (ARRAY['delivered'::text, 'returned'::text])) AND o.delivered_at IS NOT NULL
        ), weights AS (
         SELECT x.order_id,
            x.order_no,
            x.created_at,
            x.delivered_at,
            x.status,
            x.status_at,
            x.province_id,
            x.area_id,
            x.captain_id,
            x.warehouse_id,
            x.order_source,
            x.fulfillment_type,
            x.discount,
            x.delivery_discount,
            x.voucher_discount,
            x.voucher_qty,
            x.order_offer,
            x.item_id,
            x.product_id,
            x.category_id,
            x.product_name,
            x.original_qty,
            x.returned_qty,
            x.unit_price,
            x.offer,
            x.admin_price,
            x.unit_cost,
            x.has_cost,
            x.has_price,
            x.leadership_unit,
            x.team_id,
            x.membership_id,
            x.supervisor_auth_id,
            x.manager_auth_id,
            x.deputy_auth_id,
            x.basis,
            x.discount_basis,
            x.restocked_qty,
            sum(x.discount_basis) OVER (PARTITION BY x.order_id, x.created_at, x.delivered_at) AS discount_denominator,
            sum(x.discount_basis) OVER (PARTITION BY x.order_id, x.created_at, x.delivered_at ORDER BY x.item_id ROWS UNBOUNDED PRECEDING) AS discount_running,
            sum(x.basis) OVER (PARTITION BY x.order_id, x.created_at, x.delivered_at) AS denominator,
            sum(x.basis) OVER (PARTITION BY x.order_id, x.created_at, x.delivered_at ORDER BY x.item_id ROWS UNBOUNDED PRECEDING) AS running,
            row_number() OVER (PARTITION BY x.order_id, x.created_at, x.delivered_at ORDER BY x.item_id) AS ordinal
           FROM original x
        ), amounts AS (
         SELECT x.order_id,
            x.order_no,
            x.created_at,
            x.delivered_at,
            x.status,
            x.status_at,
            x.province_id,
            x.area_id,
            x.captain_id,
            x.warehouse_id,
            x.order_source,
            x.fulfillment_type,
            x.discount,
            x.delivery_discount,
            x.voucher_discount,
            x.voucher_qty,
            x.order_offer,
            x.item_id,
            x.product_id,
            x.category_id,
            x.product_name,
            x.original_qty,
            x.returned_qty,
            x.unit_price,
            x.offer,
            x.admin_price,
            x.unit_cost,
            x.has_cost,
            x.has_price,
            x.leadership_unit,
            x.team_id,
            x.membership_id,
            x.supervisor_auth_id,
            x.manager_auth_id,
            x.deputy_auth_id,
            x.basis,
            x.discount_basis,
            x.restocked_qty,
            x.discount_denominator,
            x.discount_running,
            x.denominator,
            x.running,
            x.ordinal,
                CASE
                    WHEN x.voucher_qty IS NOT NULL THEN x.voucher_discount
                    WHEN x.discount_denominator > 0::numeric THEN round(x.discount * x.discount_running / x.discount_denominator, 2) - round(x.discount * (x.discount_running - x.discount_basis) / x.discount_denominator, 2)
                    WHEN x.denominator > 0::numeric THEN round(x.discount * x.running / x.denominator, 2) - round(x.discount * (x.running - x.basis) / x.denominator, 2)
                    WHEN x.ordinal = 1 THEN x.discount
                    ELSE 0::numeric
                END AS line_order_discount,
                CASE
                    WHEN x.denominator > 0::numeric THEN round(x.delivery_discount * x.running / x.denominator, 2) - round(x.delivery_discount * (x.running - x.basis) / x.denominator, 2)
                    WHEN x.ordinal = 1 THEN x.delivery_discount
                    ELSE 0::numeric
                END AS delivery_support
           FROM weights x
        ), retained AS (
         SELECT a_1.order_id,
            a_1.order_no,
            a_1.created_at,
            a_1.delivered_at,
            a_1.status,
            a_1.status_at,
            a_1.province_id,
            a_1.area_id,
            a_1.captain_id,
            a_1.warehouse_id,
            a_1.order_source,
            a_1.fulfillment_type,
            a_1.discount,
            a_1.delivery_discount,
            a_1.voucher_discount,
            a_1.voucher_qty,
            a_1.order_offer,
            a_1.item_id,
            a_1.product_id,
            a_1.category_id,
            a_1.product_name,
            a_1.original_qty,
            a_1.returned_qty,
            a_1.unit_price,
            a_1.offer,
            a_1.admin_price,
            a_1.unit_cost,
            a_1.has_cost,
            a_1.has_price,
            a_1.leadership_unit,
            a_1.team_id,
            a_1.membership_id,
            a_1.supervisor_auth_id,
            a_1.manager_auth_id,
            a_1.deputy_auth_id,
            a_1.basis,
            a_1.discount_basis,
            a_1.restocked_qty,
            a_1.discount_denominator,
            a_1.discount_running,
            a_1.denominator,
            a_1.running,
            a_1.ordinal,
            a_1.line_order_discount,
            a_1.delivery_support,
                CASE
                    WHEN a_1.voucher_qty IS NOT NULL THEN a_1.line_order_discount - round(a_1.line_order_discount * LEAST(a_1.returned_qty, a_1.voucher_qty)::numeric / a_1.voucher_qty::numeric, 2)
                    ELSE round(a_1.line_order_discount * (a_1.original_qty - a_1.returned_qty)::numeric / a_1.original_qty::numeric, 2)
                END AS retained_discount
           FROM amounts a_1
        )
 SELECT order_id,
    order_no,
    created_at,
    delivered_at,
    status,
    status_at,
    province_id,
    area_id,
    captain_id,
    warehouse_id,
    order_source,
    fulfillment_type,
    discount,
    delivery_discount,
    voucher_discount,
    voucher_qty,
    order_offer,
    item_id,
    product_id,
    category_id,
    product_name,
    original_qty,
    returned_qty,
    unit_price,
    offer,
    admin_price,
    unit_cost,
    has_cost,
    has_price,
    leadership_unit,
    team_id,
    membership_id,
    supervisor_auth_id,
    manager_auth_id,
    deputy_auth_id,
    basis,
    discount_basis,
    restocked_qty,
    discount_denominator,
    discount_running,
    denominator,
    running,
    ordinal,
    line_order_discount,
    delivery_support,
    retained_discount,
    original_qty - returned_qty AS qty,
    retained_discount AS order_discount,
    admin_price * (original_qty - returned_qty)::numeric - retained_discount AS revenue,
    unit_cost * (original_qty - returned_qty)::numeric AS cost,
    unit_cost * GREATEST(returned_qty - restocked_qty, 0::bigint)::numeric AS unrecovered_cost,
    leadership_unit * (original_qty - returned_qty)::numeric AS leadership,
        CASE
            WHEN COALESCE(offer ->> 'role'::text, ''::text) = 'free'::text THEN original_qty - returned_qty
            ELSE 0
        END AS free_qty,
        CASE
            WHEN COALESCE(offer ->> 'role'::text, ''::text) = 'free'::text THEN 0::numeric
            ELSE GREATEST(COALESCE((offer ->> 'regular_admin_price'::text)::numeric, admin_price) - admin_price, 0::numeric) * (original_qty - returned_qty)::numeric
        END AS line_discount
   FROM retained a;

create or replace view naturecare_private.profitability_lines as
 WITH movement AS MATERIALIZED (
         SELECT r.exchange_id,
            r.request_no,
            r.order_id,
            r.item_id,
            r.parent_id,
            r.replacement_id,
            r.qty,
            r.captain_id,
            r.currency,
            r.customer_delta,
            r.fee,
            r.marketer_fee,
            r.new_total,
            r.new_profit,
            r.terms,
            r.posted_at,
            x.warehouse_id,
            x.reason,
            x.solution,
            (r.terms #>> '{old,original}'::text[])::boolean AS from_invoice,
            (r.terms #>> '{new,original}'::text[])::boolean AS on_invoice,
            (r.terms #>> '{old,cost}'::text[])::numeric AS old_cost,
            (r.terms #>> '{new,cost}'::text[])::numeric AS new_cost,
            (r.terms #>> '{new,admin}'::text[])::numeric AS new_admin,
            ((r.terms #>> '{new,manager}'::text[])::numeric) + ((r.terms #>> '{new,deputy}'::text[])::numeric) AS new_leadership,
            q.disposition = 'restock'::text OR x.reason = 'wrong'::text AS recovered
           FROM naturecare_private.exchange_receipts r
             JOIN naturecare_private.exchanges x ON x.id = r.exchange_id
             JOIN naturecare_private.exchange_quarantine q ON q.exchange_id = r.exchange_id
        ), departed AS (
         SELECT movement.item_id,
            COALESCE(sum(movement.qty) FILTER (WHERE NOT movement.on_invoice), 0::bigint)::integer AS gone,
            COALESCE(sum(movement.qty) FILTER (WHERE NOT movement.on_invoice AND movement.recovered), 0::bigint) AS back,
            sum(movement.qty::numeric * (
                CASE
                    WHEN movement.on_invoice THEN movement.new_cost
                    ELSE 0::numeric
                END - movement.old_cost)) AS cost_delta,
            COALESCE(sum(movement.qty::numeric * movement.old_cost) FILTER (WHERE NOT movement.on_invoice AND NOT movement.recovered), 0::numeric) AS loss
           FROM movement
          WHERE movement.from_invoice
          GROUP BY movement.item_id
        ), invoiced AS NOT MATERIALIZED (
         SELECT a.order_id,
            a.order_no,
            a.created_at,
            a.delivered_at,
            a.status,
            a.status_at,
            a.province_id,
            a.area_id,
            a.captain_id,
            a.warehouse_id,
            a.order_source,
            a.fulfillment_type,
            a.discount,
            a.delivery_discount,
            a.voucher_discount,
            a.voucher_qty,
            a.order_offer,
            a.item_id,
            a.product_id,
            a.category_id,
            a.product_name,
            a.original_qty,
            a.returned_qty,
            a.unit_price,
            a.offer,
            a.admin_price,
            a.unit_cost,
            a.has_cost,
            a.has_price,
            a.leadership_unit,
            a.team_id,
            a.membership_id,
            a.supervisor_auth_id,
            a.manager_auth_id,
            a.deputy_auth_id,
            a.basis,
            a.discount_basis,
            a.restocked_qty,
            a.discount_denominator,
            a.discount_running,
            a.denominator,
            a.running,
            a.ordinal,
            a.line_order_discount,
            a.delivery_support,
            a.retained_discount,
            a.qty,
            a.order_discount,
            a.revenue,
            a.cost,
            a.unrecovered_cost,
            a.leadership,
            a.free_qty,
            a.line_discount,
            COALESCE(d.gone, 0) AS gone,
            COALESCE(d.back, 0::bigint) AS back,
            COALESCE(d.cost_delta, 0::numeric) AS cost_delta,
            COALESCE(d.loss, 0::numeric) AS loss,
                CASE
                    WHEN COALESCE(d.gone, 0) = 0 THEN a.order_discount
                    WHEN a.voucher_qty IS NOT NULL THEN a.line_order_discount - round(a.line_order_discount * LEAST(a.returned_qty + d.gone, a.voucher_qty)::numeric / a.voucher_qty::numeric, 2)
                    ELSE round(a.line_order_discount * (a.qty - d.gone)::numeric / a.original_qty::numeric, 2)
                END AS kept_discount
           FROM naturecare_private.profitability_invoice_lines a
             LEFT JOIN departed d ON d.item_id = a.item_id
        ), children AS (
         SELECT movement.parent_id,
            sum(movement.qty)::integer AS gone,
            COALESCE(sum(movement.qty) FILTER (WHERE movement.recovered), 0::bigint) AS back
           FROM movement
          WHERE movement.parent_id IS NOT NULL
          GROUP BY movement.parent_id
        )
 SELECT invoiced.order_id,
    invoiced.order_no,
    invoiced.created_at,
    invoiced.delivered_at,
    invoiced.status,
    invoiced.status_at,
    invoiced.province_id,
    invoiced.area_id,
    invoiced.captain_id,
    invoiced.warehouse_id,
    invoiced.order_source,
    invoiced.fulfillment_type,
    invoiced.discount,
    invoiced.delivery_discount,
    invoiced.voucher_discount,
    invoiced.voucher_qty,
    invoiced.order_offer,
    invoiced.item_id,
    invoiced.product_id,
    invoiced.category_id,
    invoiced.product_name,
    invoiced.original_qty,
    invoiced.returned_qty + invoiced.gone AS returned_qty,
    invoiced.unit_price,
    invoiced.offer,
    invoiced.admin_price,
    invoiced.unit_cost,
    invoiced.has_cost,
    invoiced.has_price,
    invoiced.leadership_unit,
    invoiced.team_id,
    invoiced.membership_id,
    invoiced.supervisor_auth_id,
    invoiced.manager_auth_id,
    invoiced.deputy_auth_id,
    invoiced.basis,
    invoiced.discount_basis,
    invoiced.restocked_qty + invoiced.back AS restocked_qty,
    invoiced.discount_denominator,
    invoiced.discount_running,
    invoiced.denominator,
    invoiced.running,
    invoiced.ordinal,
    invoiced.line_order_discount,
    invoiced.delivery_support,
    invoiced.kept_discount AS retained_discount,
    invoiced.qty - invoiced.gone AS qty,
    invoiced.kept_discount AS order_discount,
    invoiced.admin_price * (invoiced.qty - invoiced.gone)::numeric - invoiced.kept_discount AS revenue,
    invoiced.cost + invoiced.cost_delta AS cost,
    invoiced.unrecovered_cost + invoiced.loss AS unrecovered_cost,
    invoiced.leadership_unit * (invoiced.qty - invoiced.gone)::numeric AS leadership,
    GREATEST(invoiced.free_qty - invoiced.gone, 0) AS free_qty,
        CASE
            WHEN invoiced.gone = 0 THEN invoiced.line_discount
            ELSE invoiced.line_discount * (invoiced.qty - invoiced.gone)::numeric / NULLIF(invoiced.qty, 0)::numeric
        END AS line_discount
   FROM invoiced
UNION ALL
 SELECT a.order_id,
    a.order_no,
    a.created_at,
    a.delivered_at,
    a.status,
    a.status_at,
    a.province_id,
    a.area_id,
    a.captain_id,
    m.warehouse_id,
    a.order_source,
    a.fulfillment_type,
    0 AS discount,
    0 AS delivery_discount,
    NULL::numeric AS voucher_discount,
    NULL::integer AS voucher_qty,
    NULL::jsonb AS order_offer,
    m.exchange_id AS item_id,
    m.replacement_id AS product_id,
    p.category_id,
    m.terms #>> '{new,name}'::text[] AS product_name,
    m.qty AS original_qty,
    COALESCE(ch.gone, 0) AS returned_qty,
    m.new_total / m.qty::numeric AS unit_price,
    NULL::jsonb AS offer,
    m.new_admin AS admin_price,
    m.new_cost AS unit_cost,
    m.new_cost IS NOT NULL AS has_cost,
    m.new_admin IS NOT NULL AS has_price,
    m.new_leadership AS leadership_unit,
    a.team_id,
    a.membership_id,
    a.supervisor_auth_id,
    a.manager_auth_id,
    a.deputy_auth_id,
    m.new_total AS basis,
    0 AS discount_basis,
    COALESCE(ch.back, 0::bigint) AS restocked_qty,
    0 AS discount_denominator,
    0 AS discount_running,
    0 AS denominator,
    0 AS running,
    a.ordinal,
    0 AS line_order_discount,
    0 AS delivery_support,
    0 AS retained_discount,
    m.qty - COALESCE(ch.gone, 0) AS qty,
    0 AS order_discount,
    m.new_admin * (m.qty - COALESCE(ch.gone, 0))::numeric AS revenue,
    m.new_cost * (m.qty - COALESCE(ch.gone, 0))::numeric AS cost,
    m.new_cost * (COALESCE(ch.gone, 0) - COALESCE(ch.back, 0::bigint))::numeric AS unrecovered_cost,
    m.new_leadership * (m.qty - COALESCE(ch.gone, 0))::numeric AS leadership,
    0 AS free_qty,
    0 AS line_discount
   FROM movement m
     JOIN invoiced a ON a.item_id = m.item_id
     JOIN products p ON p.id = m.replacement_id
     LEFT JOIN children ch ON ch.parent_id = m.exchange_id
  WHERE NOT m.on_invoice;

CREATE OR REPLACE FUNCTION public.admin_profitability_report(p jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
   coalesce(wheel.wheel_sale_unit,0)*l.qty wheel_bonus,
     l.revenue-l.cost-l.unrecovered_cost-l.leadership-l.delivery_support-coalesce(v.amount,0)-coalesce(wheel.wheel_sale_unit,0)*l.qty profit
  from naturecare_private.profitability_lines l left join invest v on v.item_id=l.item_id
     left join naturecare_private.reward_order_lines wheel on wheel.item_id=l.item_id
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
  select k.product_id id,coalesce(f.product_name,(select pr.name from public.products pr where pr.id=k.product_id)) name,
   coalesce(f.qty,0) qty,coalesce(f.free_qty,0) free_qty,coalesce(f.returned_qty,0) returned_qty,coalesce(f.orders,0) orders,
   f.revenue,f.cost,f.unrecovered_cost,f.leadership,f.delivery_support,f.investment,f.investment_paid,f.line_discount,f.order_discount,
   coalesce(f.missing,0) missing,coalesce(f.disputes,0) disputes,coalesce(e.amount,0)+coalesce(f.wheel_bonus,0) expenses,
   case when coalesce(f.missing,0)>0 then null else coalesce(f.profit,0)-coalesce(e.amount,0) end profit
  from product_keys k left join (
   select product_id,min(product_name) product_name,sum(qty) qty,sum(free_qty) free_qty,sum(returned_qty) returned_qty,count(distinct order_id) orders,
    sum(revenue) revenue,sum(cost) cost,sum(unrecovered_cost) unrecovered_cost,sum(leadership) leadership,sum(delivery_support) delivery_support,
    sum(investment) investment,sum(investment_paid) investment_paid,sum(line_discount) line_discount,sum(order_discount) order_discount,
    count(*) filter(where not has_cost or not has_price or unit_cost is null or admin_price is null or mixed_investment) missing,sum(disputes) disputes,sum(profit) profit,sum(wheel_bonus) wheel_bonus
   from filtered group by product_id
  ) f on f.product_id=k.product_id left join lateral (select sum(amount) amount from cost_scope e where e.product_id=k.product_id) e on true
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
end $function$;
