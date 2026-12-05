begin;

-- Standard text rates in USD per million tokens, checked 2026-12-05.
-- https://developers.openai.com/api/docs/pricing
create table naturecare_private.admin_ai_models (
  id text primary key,
  label text not null,
  input_rate numeric not null check (input_rate >= 0),
  cached_rate numeric not null check (cached_rate >= 0),
  output_rate numeric not null check (output_rate >= 0)
);
insert into naturecare_private.admin_ai_models values
  ('gpt-6-luna', 'GPT-6 Luna', 0.10, 0.01, 0.50),
  ('gpt-5.4-mini-2026-03-17', 'GPT-5.4 mini', 0.75, 0.075, 4.50),
  ('gpt-5.4-2026-03-05', 'GPT-5.4', 2.50, 0.25, 15.00);

create table naturecare_private.admin_ai_model_config (
  singleton boolean primary key default true check (singleton),
  model text not null references naturecare_private.admin_ai_models(id)
);
insert into naturecare_private.admin_ai_model_config (model) values ('gpt-5.4-mini-2026-03-17');

-- One row per reserved request, with no account, question, answer or order information.
create table naturecare_private.admin_ai_model_calls (
  id uuid primary key default gen_random_uuid(),
  month date not null references naturecare_private.admin_ai_usage_monthly(month) on delete cascade,
  model text not null references naturecare_private.admin_ai_models(id),
  input_tokens integer check (input_tokens >= 0),
  cached_tokens integer check (cached_tokens between 0 and input_tokens),
  output_tokens integer check (output_tokens >= 0),
  estimated_usd numeric check (estimated_usd >= 0),
  classified boolean,
  check (num_nonnulls(input_tokens, cached_tokens, output_tokens, estimated_usd) in (0, 4))
);
create index admin_ai_model_calls_month on naturecare_private.admin_ai_model_calls(month);
alter table naturecare_private.admin_ai_models enable row level security;
alter table naturecare_private.admin_ai_model_config enable row level security;
alter table naturecare_private.admin_ai_model_calls enable row level security;
revoke all on naturecare_private.admin_ai_models, naturecare_private.admin_ai_model_config,
  naturecare_private.admin_ai_model_calls from public, anon, authenticated, service_role;

create function naturecare_private.admin_ai_reserve_slot(p_month date) returns boolean
language plpgsql volatile set search_path = '' as $$
begin
  delete from naturecare_private.admin_ai_usage_monthly where month < p_month - interval '1 month';
  insert into naturecare_private.admin_ai_usage_monthly as usage (month, calls) values (p_month, 1)
  on conflict (month) do update set calls = usage.calls + 1 where usage.calls < 1000;
  return found;
end $$;
revoke all on function naturecare_private.admin_ai_reserve_slot(date) from public, anon, authenticated, service_role;

-- Keep the previous edge deployment compatible during a rolling release.
create or replace function public.admin_ai_reserve_model_call() returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  if public.is_admin() is distinct from true then raise exception 'غير مسموح' using errcode = '42501'; end if;
  return naturecare_private.admin_ai_reserve_slot(date_trunc('month', now() at time zone 'UTC')::date);
end $$;

create function public.admin_ai_begin_model_call() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  month_start date := date_trunc('month', now() at time zone 'UTC')::date;
  started naturecare_private.admin_ai_model_calls;
begin
  if not naturecare_private.admin_ai_reserve_slot(month_start) then return null; end if;
  insert into naturecare_private.admin_ai_model_calls (month, model)
  select month_start, model from naturecare_private.admin_ai_model_config where singleton
  returning * into strict started;
  return jsonb_build_object('id', started.id, 'model', started.model);
end $$;

create function public.admin_ai_complete_model_call(
  p_id uuid, p_input integer, p_cached integer, p_output integer, p_classified boolean
) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_classified is null then raise exception 'نتيجة غير صالحة' using errcode = '22023'; end if;
  update naturecare_private.admin_ai_model_calls c
  set classified = p_classified, input_tokens = p_input, cached_tokens = p_cached, output_tokens = p_output,
      estimated_usd = ((p_input - p_cached) * m.input_rate + p_cached * m.cached_rate + p_output * m.output_rate) / 1000000
  from naturecare_private.admin_ai_models m
  where c.id = p_id and c.model = m.id and c.classified is null;
end $$;

create function public.admin_ai_model_settings(p_previous boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  month_start date := date_trunc('month', now() at time zone 'UTC')::date;
  reserved integer;
begin
  if public.my_access()->>'is_owner' is distinct from 'true' then
    raise exception 'غير مسموح' using errcode = '42501';
  end if;
  if p_previous then month_start := (month_start - interval '1 month')::date; end if;
  select calls into reserved from naturecare_private.admin_ai_usage_monthly where month = month_start;

  return (
    with by_model as (
      select c.model, m.label, count(*) as attempts, count(c.estimated_usd) as measured,
        count(*) filter (where c.classified is false) as failed,
        coalesce(sum(c.input_tokens), 0) as input_tokens, coalesce(sum(c.cached_tokens), 0) as cached_tokens,
        coalesce(sum(c.output_tokens), 0) as output_tokens, sum(c.estimated_usd) as estimated_usd
      from naturecare_private.admin_ai_model_calls c
      join naturecare_private.admin_ai_models m on m.id = c.model
      where c.month = month_start
      group by c.model, m.label
    )
    select jsonb_build_object(
      'month', month_start,
      'limit', 1000,
      'attempts', coalesce(reserved, 0),
      'measured', coalesce(sum(measured), 0),
      'failed', coalesce(sum(failed), 0),
      'input_tokens', coalesce(sum(input_tokens), 0),
      'cached_tokens', coalesce(sum(cached_tokens), 0),
      'output_tokens', coalesce(sum(output_tokens), 0),
      'estimated_usd', sum(estimated_usd),
      'by_model', coalesce(jsonb_agg(to_jsonb(by_model) order by attempts desc, model), '[]'::jsonb),
      'selected', (select model from naturecare_private.admin_ai_model_config where singleton),
      'models', (select jsonb_agg(to_jsonb(m) order by input_rate, id) from naturecare_private.admin_ai_models m))
    from by_model
  );
end $$;

create function public.admin_ai_set_model(p_model text, p_previous boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  if public.my_access()->>'is_owner' is distinct from 'true' then
    raise exception 'غير مسموح' using errcode = '42501';
  end if;
  if not exists (select 1 from naturecare_private.admin_ai_models where id = p_model) then
    raise exception 'موديل غير متاح' using errcode = '22023';
  end if;
  update naturecare_private.admin_ai_model_config set model = p_model where singleton;
  return public.admin_ai_model_settings(p_previous);
end $$;

revoke all on function public.admin_ai_begin_model_call(), public.admin_ai_complete_model_call(uuid, integer, integer, integer, boolean)
  from public, anon, authenticated;
grant execute on function public.admin_ai_begin_model_call(), public.admin_ai_complete_model_call(uuid, integer, integer, integer, boolean)
  to service_role;
revoke all on function public.admin_ai_model_settings(boolean), public.admin_ai_set_model(text, boolean) from public, anon, service_role;
grant execute on function public.admin_ai_model_settings(boolean), public.admin_ai_set_model(text, boolean) to authenticated;
notify pgrst, 'reload schema';
commit;
