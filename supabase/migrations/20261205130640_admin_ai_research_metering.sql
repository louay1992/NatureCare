begin;

alter table naturecare_private.admin_ai_model_calls
  add column web_searches integer not null default 0 check (web_searches between 0 and 30);

-- A Standard Responses search action costs $10 per 1000 calls.
-- https://developers.openai.com/api/docs/pricing
create function public.admin_ai_complete_model_call(
  p_id uuid, p_input integer, p_cached integer, p_output integer, p_classified boolean, p_web_searches integer
) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_classified is null or p_web_searches is null or p_web_searches not between 0 and 30 then
    raise exception 'نتيجة غير صالحة' using errcode = '22023';
  end if;
  update naturecare_private.admin_ai_model_calls c
  set classified = p_classified, input_tokens = p_input, cached_tokens = p_cached, output_tokens = p_output,
      web_searches = p_web_searches,
      estimated_usd = ((p_input - p_cached) * m.input_rate + p_cached * m.cached_rate + p_output * m.output_rate) / 1000000
        + p_web_searches * 0.01
  from naturecare_private.admin_ai_models m
  where c.id = p_id and c.model = m.id and c.classified is null;
end $$;

-- The previous Edge deployment still uses this signature during rollout.
create or replace function public.admin_ai_complete_model_call(
  p_id uuid, p_input integer, p_cached integer, p_output integer, p_classified boolean
) returns void
language sql volatile security definer set search_path = '' as $$
  select public.admin_ai_complete_model_call(p_id, p_input, p_cached, p_output, p_classified, 0)
$$;

revoke all on function public.admin_ai_complete_model_call(uuid, integer, integer, integer, boolean, integer)
  from public, anon, authenticated;
grant execute on function public.admin_ai_complete_model_call(uuid, integer, integer, integer, boolean, integer)
  to service_role;

create or replace function public.admin_ai_model_settings(p_previous boolean default false) returns jsonb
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
        sum(c.web_searches) as web_searches,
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
      'web_searches', coalesce(sum(web_searches), 0),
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

notify pgrst, 'reload schema';
commit;
