-- The proposed transfer of a captain's warehouse says how many days each product lasts (idea 4, the owner's choice of 27
-- December 2026). admin_low_stock_draft lifted a low product just above its limit and gave no reason, and it said nothing of
-- a product above the limit that sells fast enough to run out next week.
--
-- What: the same function and argument. Each line gains
--   state, daily (pieces sold a day), days_left and days_reason;
--   incoming, on its way, and preparing, in a transfer that has not left: what a draft asks for or what was prepared of it.
--     Without it a second press would send the same weeks of sales again;
--   openable and source_openable, what the unopened boxes of a sachet hold here and in the main warehouse, beside the loose
--     pieces it had already (source_available), with pack_of and pack_size, the box and its pieces.
-- The answer gains
--   more: the rest of the list, that is the low products after the first 150 and then those above the limit that run out in
--     less than max_cover days (30, the longest cover the console offers);
--   boxes: the boxes that are in neither list and hold a sachet that is. One opened for its sachets is no longer there to be
--     sold, so the console has to count it once;
--   waiting: the transfers to this warehouse that have not left, to open one instead of making another; none for an account
--     that may not read the transfers;
--   max_cover: how far the list reaches; its absence means a server without this file.
-- items followed by more is the order of admin_stock_runout for this warehouse. The console works the quantities out for the
-- cover that is chosen, so choosing another one asks the server nothing.
--
-- A console released before it reads items alone and sends all of them. So items keeps the low products only, 150 at most,
-- with the quantity it knows (suggested): a product above the limit would have reached its transfer as a line of one piece.
-- Where more than 150 are low, they are now the 150 that run out soonest, not the 150 with the fewest pieces.
--
-- One rule: the days, the sales behind them and the state are the helpers of 20261231040000 (stock_demand, stock_days_left,
-- stock_positions). The daily rate divides what they counted by the days they observed, and is there only when they name a
-- day. tests/stock-transfer-draft.test.cjs compares every line with admin_stock_runout and with the function as it was.
--
-- Who may call it is unchanged: an account that reads the warehouses or the transfers (both are in console_rpc_access since
-- 20261206060000). What the second learns is more: an account with the transfers alone now sees the daily sales and the days of
-- a warehouse's products here, and admin_stock_runout refuses it. They are the reason of each quantity it sends, and pieces only,
-- never a price. An account with the warehouses alone sees in preparing how much waits in transfers it cannot open. The words of
-- the refusals are unchanged too; they have a code now.
--
-- To go back (before 20261231040000): docs/verification/transfer-draft-days-rollback.sql, the function of
-- 20261202030100_console_home_insights.sql. Its grants stay, and nothing is stored.
do $$
begin
  if (select md5(prosrc) from pg_proc where oid = 'public.admin_low_stock_draft(uuid)'::regprocedure) <> 'af64da89341cbe397fe136a9c6eb7dcc' then
    raise exception 'unexpected definition of admin_low_stock_draft';
  end if;
end $$;

create or replace function public.admin_low_stock_draft(p_warehouse uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare today date := (now() at time zone 'Asia/Damascus')::date; low integer := naturecare_private.inventory_threshold();
  longest constant integer := 30; w public.warehouses; source public.warehouses; moves boolean := public.console_can_access('transfers', false);
begin
  if not (moves or public.console_can_access('stock', false)) then
    raise sqlstate 'PT403' using message = 'غير مسموح';
  end if;
  select * into w from public.warehouses where id = p_warehouse;
  if not found then raise sqlstate 'PT400' using message = 'المستودع غير موجود'; end if;
  if w.is_main then raise sqlstate 'PT400' using message = 'المستودع الرئيسي هو مصدر المناقلات؛ اختر مستودع كابتن'; end if;
  select * into source from public.warehouses where is_main order by name, id limit 1;
  return (with here as materialized (
    select product_id, state, available from naturecare_private.stock_positions where warehouse_id = p_warehouse
  ), there as materialized (
    select product_id, available from naturecare_private.stock_positions where warehouse_id = source.id
  ), coming as (
    select i.product_id, sum(i.remaining) filter (where t.status in ('in_transit', 'partial')) incoming,
      sum(case t.status when 'draft' then i.requested when 'ready' then i.prepared end) preparing
    from public.stock_transfers t join public.stock_transfer_items i on i.transfer_id = t.id
    where t.destination_id = p_warehouse and t.status in ('draft', 'ready', 'in_transit', 'partial') group by i.product_id
  ), lines as (
    select h.product_id, p.name, h.state, h.available, coalesce(c.incoming, 0) incoming, coalesce(c.preparing, 0) preparing,
      p.pack_of, p.pack_size, coalesce(greatest(hb.available, 0) * p.pack_size, 0) openable,
      case when l.days_left is not null then d.units::float8 / least(30, today - d.first_sale) end daily, l.days_left,
      -- The reasons of admin_stock_runout, word for word.
      case when coalesce(d.units, 0) = 0 and coalesce(d.sold_28, 0) = 0 then 'no_sales' when d.orders < 3 then 'few_orders'
        when today - d.first_sale < 14 then 'new' end days_reason,
      coalesce(t.available, 0) source_available, coalesce(greatest(tb.available, 0) * p.pack_size, 0) source_openable,
      greatest(0, low + 1 - h.available) suggested, coalesce(d.sold_28, 0) sold_28
    from here h join public.products p on p.id = h.product_id
    left join naturecare_private.stock_demand(today, p_warehouse) d on d.product_id = h.product_id
    cross join lateral (select naturecare_private.stock_days_left(h.available, d.units, d.orders, d.first_sale, today) days_left) l
    left join coming c on c.product_id = h.product_id
    left join there t on t.product_id = h.product_id
    left join here hb on hb.product_id = p.pack_of
    left join there tb on tb.product_id = p.pack_of
  ), listed as (
    select *, row_number() over (order by array_position(array['out', 'low', 'ok'], state), days_left nulls last, sold_28 desc, available, name, product_id) rn
    from lines where state <> 'ok' or days_left < longest
  ), drawn as (
    -- A transfer holds at most 150 products; the most urgent go first.
    select rn, state <> 'ok' short, state <> 'ok' and rn <= 150 fits, to_jsonb(listed) - 'rn' - 'sold_28' line from listed
  )
  select jsonb_build_object('threshold', low, 'max_cover', longest, 'warehouse_id', w.id, 'warehouse', w.name,
    'source_id', source.id, 'source', source.name, 'total', count(*) filter (where short),
    'captains', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.name)
      from public.captains c where c.warehouse_id = w.id and c.active), '[]'::jsonb),
    'items', coalesce(jsonb_agg(line order by rn) filter (where fits), '[]'::jsonb),
    'more', coalesce(jsonb_agg(line order by rn) filter (where not fits), '[]'::jsonb),
    'boxes', coalesce((select jsonb_agg(to_jsonb(b) - 'sold_28' order by b.name, b.product_id) from lines b
      where b.product_id in (select pack_of from listed) and b.product_id not in (select product_id from listed)), '[]'::jsonb),
    'waiting', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'transfer_no', t.transfer_no, 'status', t.status) order by t.updated_at desc, t.id)
      from public.stock_transfers t where t.destination_id = p_warehouse and t.status in ('draft', 'ready') and moves), '[]'::jsonb)) from drawn);
end $$;
