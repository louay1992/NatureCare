-- One paid AI call per question: catalogue-companion (policy.js, remembered()) keeps the model's choice for a week and gives
-- it again when the same question comes with the same product facts. A row is a fingerprint of the question and one of a
-- fixed list of choices: no words of a customer, no account, no price. Only the Edge Functions' service key reaches it.
-- The functions work before this migration too: a read that fails counts as "no kept answer".
-- Rollback: drop function public.ai_answer_read(text), public.ai_answer_keep(text,jsonb); drop table naturecare_private.ai_answers;
begin;
create table naturecare_private.ai_answers(
  key text primary key check (key ~ '^[0-9a-f]{64}$'),
  answer jsonb not null check (pg_column_size(answer) < 2048),
  until timestamptz not null default now() + interval '7 days'
);
create index ai_answers_until on naturecare_private.ai_answers(until);
alter table naturecare_private.ai_answers enable row level security;
revoke all on naturecare_private.ai_answers from public, anon, authenticated;

create function public.ai_answer_read(p_key text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select a.answer from naturecare_private.ai_answers a where a.key = p_key and a.until > now();
$$;

create function public.ai_answer_keep(p_key text, p_answer jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  -- The expired ones go as new ones come, a few at a time: the table needs no job of its own.
  delete from naturecare_private.ai_answers a
    where a.key in (select x.key from naturecare_private.ai_answers x where x.until <= now() order by x.until limit 50 for update skip locked);
  insert into naturecare_private.ai_answers(key, answer) values (p_key, p_answer)
    on conflict (key) do update set answer = excluded.answer, until = excluded.until;
  return true;
end $$;
revoke all on function public.ai_answer_read(text) from public, anon, authenticated;
revoke all on function public.ai_answer_keep(text, jsonb) from public, anon, authenticated;
grant execute on function public.ai_answer_read(text) to service_role;
grant execute on function public.ai_answer_keep(text, jsonb) to service_role;
commit;
