-- The cost of the products and what the company keeps of an order are read by whoever may read them, not by every account
-- that works on orders (owner, 27 December 2026).
--
-- Why: an account with the sections of the orders desk (orders, follow-ups, decisions and shipping to write, stock and
-- coverage to read) got the purchase cost of every product sold and the company's net profit of every order. The console
-- draws them in the order's page and in the exported file, and any other client of the same functions reads them too.
--
-- Who reads them: whoever may read a section whose subject they are. naturecare_private.console_sees_cost() decides, alone.
--   catalogue       it lists and edits the cost of every product, and shows the company's margin on every offer.
--   profitability   it is the report of the cost, the margin and the profit.
--   A full administrator and the owner read every section, so nothing changes for them.
-- Not the others, because none of them shows a product's cost or the company's profit of an order today:
--   finance, rounds, captain-requests, pickups, rewards, custody-reconciliation, peer-cash, incentives and
--   financial-statements are about what the captains, the marketers and their leaders owe, are owed and were paid.
--   investments holds a cost written by hand in the terms of the few products open to investors, not the cost of an order.
--   An account that has one of these with the orders goes on reading it there, and gets no cost in an order.
--
-- What is hidden: three names, wherever they stand in the answers below, and nothing else.
--   cost            of a line, of a whole order, of the product returned and its replacement in an exchange, and of the
--                   gift in the summary of a new direct order.
--   company_net     the company's profit of an order.
--   company_amount  what an order brings the company once the marketer is paid.
-- The answers: admin_order_directory, admin_order_details, admin_order_export, exchange_api (list, context, preview and
-- every decision; the captain and the marketer never had these terms) and commerce_admin_quote_direct_order. Every field
-- stays in its place and is null: never zero, never an error, so the consoles open today go on working. The other reads of
-- these six sections carry none of them: each one was called with costs that no other figure can be mistaken for.
--
-- What stays: the price of the administration and the shares of the marketer, her supervisor and the leaders, which the
-- desk needs to answer them. They add up to the order's total, so company_amount can still be worked out from them, as it
-- could from the price list: it is an income. The profit cannot, because it needs the cost.
--
-- The summary of a new direct order: its revision is a digest of the summary, so it is taken of what the account was
-- shown. With the cost in it, trying costs against the digest would find the cost. create_admin_area_order compares the
-- same digest; one taken before this migration by such an account is refused once with «راجع الملخص وأكد مجددًا».
-- What an order, an exchange or a report keeps is written as before, with its cost.
--
-- One check for each answer, and for each case in a list of exchanges. No table, index, lock or grant changes.
--
-- To go back: run the block below with the values of «old» and «new» exchanged, then
--   drop function naturecare_private.direct_quote_view(jsonb), naturecare_private.console_cost_view(jsonb),
--     naturecare_private.without_cost(jsonb), naturecare_private.console_sees_cost();

create function naturecare_private.console_sees_cost() returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  return public.console_can_access('catalogue', false) or public.console_can_access('profitability', false);
end $$;

-- An answer with the three figures null, however deep they stand.
create function naturecare_private.without_cost(v jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(v) = 'object' then
    return (select coalesce(jsonb_object_agg(e.key, case when e.key in ('cost', 'company_net', 'company_amount') then 'null'::jsonb
        when jsonb_typeof(e.value) in ('object', 'array') then naturecare_private.without_cost(e.value) else e.value end), '{}'::jsonb)
      from jsonb_each(v) e);
  elsif jsonb_typeof(v) = 'array' then
    return (select coalesce(jsonb_agg(naturecare_private.without_cost(e.value) order by e.n), '[]'::jsonb)
      from jsonb_array_elements(v) with ordinality e(value, n));
  end if;
  return v;
end $$;

-- An answer as the account that asks may read it.
create function naturecare_private.console_cost_view(answer jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if naturecare_private.console_sees_cost() then return answer; end if;
  return naturecare_private.without_cost(answer);
end $$;

-- The summary of a new direct order as its account reads it, with the revision she sends back to create it.
create function naturecare_private.direct_quote_view(q jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare shown jsonb := naturecare_private.console_cost_view(q);
begin
  return shown || jsonb_build_object('revision', md5(shown::text));
end $$;

revoke all on function naturecare_private.console_sees_cost(), naturecare_private.without_cost(jsonb),
  naturecare_private.console_cost_view(jsonb), naturecare_private.direct_quote_view(jsonb) from public, anon, authenticated;

do $migration$
declare r record; src text;
begin
  for r in select * from (values
    ('public.admin_order_directory(jsonb, integer, integer)',
$old$'rows', rows, 'facets', facets)$old$,
$new$'rows', naturecare_private.console_cost_view(rows), 'facets', facets)$new$),
    ('public.admin_order_details(uuid)',
$old$      'supervisor_net', gross - deputy));
  end if;
  return r;$old$,
$new$      'supervisor_net', gross - deputy));
  end if;
  return naturecare_private.console_cost_view(r);$new$),
    ('public.admin_order_export(jsonb, integer, timestamptz, uuid)',
$old$  return r || jsonb_build_object('items', coalesce(($old$,
$new$  r := r || jsonb_build_object('items', coalesce(($new$),
    ('public.admin_order_export(jsonb, integer, timestamptz, uuid)',
$old$    left join public.products pr on pr.id = i.product_id), '[]'::jsonb));
end$old$,
$new$    left join public.products pr on pr.id = i.product_id), '[]'::jsonb));
  return naturecare_private.console_cost_view(r);
end$new$),
    ('naturecare_private.exchange_view(naturecare_private.exchanges, text)',
$old$'quote',case when r='admin' then x.quote else$old$,
$new$'quote',case when r='admin' then naturecare_private.console_cost_view(x.quote) else$new$),
    ('public.exchange_api(text, jsonb)',
$old$    q:=q||jsonb_build_object('terms',naturecare_private.exchange_terms(x.item_id,x.parent_id,
      case when solution='same' then x.product_id else replacement end,x.qty,solution,(q->>'price')::numeric));$old$,
$new$    q:=q||jsonb_build_object('terms',naturecare_private.console_cost_view(naturecare_private.exchange_terms(x.item_id,x.parent_id,
      case when solution='same' then x.product_id else replacement end,x.qty,solution,(q->>'price')::numeric)));$new$),
    ('public.commerce_admin_quote_direct_order(uuid, uuid, jsonb)',
$old$ return q||jsonb_build_object('revision',md5(q::text));$old$,
$new$ return naturecare_private.direct_quote_view(q);$new$),
    ('naturecare_private.create_admin_area_order(uuid, text, uuid, uuid, uuid, jsonb, jsonb)',
$old$if p_revision is distinct from md5(q::text) then$old$,
$new$if p_revision is distinct from (naturecare_private.direct_quote_view(q)->>'revision') then$new$)
  ) x(target, old, new) loop
    src := pg_get_functiondef(r.target::regprocedure);
    if (length(src) - length(replace(src, r.old, ''))) / length(r.old) <> 1 then
      raise exception 'unexpected definition of %: %', r.target, r.old;
    end if;
    execute replace(src, r.old, r.new);
  end loop;
end $migration$;

notify pgrst, 'reload schema';
