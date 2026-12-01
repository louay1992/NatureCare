-- Reconcile the independent #95 and peer branches without changing either migration body.
-- #95 appends wallet_fees_total; the peer branch appends peer_net at the same ordinal.
-- Rename that numeric slot before loading the unchanged peer migration. The final
-- combined view restores both names and their correct meanings after both branches.
begin;
alter view public.captain_balances rename column wallet_fees_total to peer_net;
commit;
