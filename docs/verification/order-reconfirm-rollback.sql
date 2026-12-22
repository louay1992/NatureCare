-- Rollback of 20261222130000_order_reconfirm.sql: takes away customer_order_answer, the only thing it added. Safe to run
-- twice; it changes no data. tests/customer-order-answer.test.cjs runs it.
--
-- After it a customer whose answer was lost cannot ask whether her order arrived: the store says it could not check and
-- sends nothing. Attempts that were closed stay closed (customer_submit_order answers 'conflict' for them), so no old
-- send can become an order. Put the store's previous web version back with it.
drop function if exists public.customer_order_answer(uuid, boolean);
notify pgrst, 'reload schema';
