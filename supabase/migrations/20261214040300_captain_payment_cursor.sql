-- The existing single-column index cannot provide the requested order or UUID tie breaker.
create index if not exists captain_payments_recent
on public.captain_payments(captain_id,created_at desc,id desc);
