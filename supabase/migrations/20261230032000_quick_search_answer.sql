-- The quick search of the console answers «وين طلبي؟» without opening the order.
--
-- Why: a result showed the customer's name and the number the employee had just typed. Whoever answered a call still had
-- to open the order to say its state, its captain, its day and its amount.
--
-- What: each order that admin_search returns keeps its six fields (id, order_no, customer, phone, status, total) and
-- gains captain (his name or null), created_at, currency and postponed: null, or the open postponement in the same shape
-- as the order's own row (20261230031000). The order stays: the typed order number first, then the newest, six at most.
-- Products, people and teams are as they were, and so is who may call it: the full administration.
--
-- How: only this fragment of the last definition is replaced, so the rest of the function stays as the chain left it,
-- with 20261230030000 or without it. The migration stops, with nothing changed, if the fragment is not there once.
--
-- To go back: run the block again with old_part and new_part exchanged. No data is written.
do $migration$
declare
  src text := pg_get_functiondef('public.admin_search(text)'::regprocedure);
  old_part constant text := $part$'status', o.status, 'total', o.total) x$part$;
  new_part constant text := $part$'status', o.status, 'total', o.total,
        'captain', (select c.name from public.captains c where c.id = o.captain_id), 'created_at', o.created_at,
        'currency', naturecare_private.currency_label(),
        'postponed', (select jsonb_build_object('id', f.id, 'deliver_from', f.deliver_from, 'deliver_to', f.deliver_to,
            'remind_at', f.due_at, 'confirmed', f.confirmed, 'reason', f.reason, 'outcome', f.outcome,
            'postpone_count', f.postpone_count, 'version', f.version)
          from naturecare_private.order_followups f where f.order_id = o.id and f.kind = 'postpone' and f.status = 'open')) x$part$;
begin
  if (length(src) - length(replace(src, old_part, ''))) / length(old_part) <> 1 then
    raise exception 'unexpected definition of admin_search';
  end if;
  execute replace(src, old_part, new_part);
end $migration$;

notify pgrst, 'reload schema';
