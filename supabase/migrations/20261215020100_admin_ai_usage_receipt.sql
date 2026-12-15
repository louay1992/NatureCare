-- The original completion RPC deliberately returns void, including on a replay.
-- Record and check the same reservation in one transaction. No second charge on a lost response.
create function public.admin_ai_confirm_model_call(
  p_id uuid, p_input integer, p_cached integer, p_output integer,
  p_classified boolean, p_web_searches integer default 0
) returns boolean language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_classified and num_nulls(p_input,p_cached,p_output)>0 then return false; end if;
  perform public.admin_ai_complete_model_call(p_id,p_input,p_cached,p_output,p_classified,p_web_searches);
  return exists(
    select 1 from naturecare_private.admin_ai_model_calls c
    where c.id=p_id and c.classified=p_classified and c.web_searches=p_web_searches
      and c.input_tokens is not distinct from p_input
      and c.cached_tokens is not distinct from p_cached
      and c.output_tokens is not distinct from p_output
      and (not p_classified or c.estimated_usd is not null)
  );
end $$;
revoke all on function public.admin_ai_confirm_model_call(uuid,integer,integer,integer,boolean,integer)
from public, anon, authenticated;
grant execute on function public.admin_ai_confirm_model_call(uuid,integer,integer,integer,boolean,integer)
to service_role;
