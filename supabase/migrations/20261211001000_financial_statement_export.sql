begin;

-- A STABLE RPC keeps every existing paginated read on the calling query's snapshot.
-- Use the same authorization, balances and filters as the interactive statement.
create function public.admin_financial_statement_export(
 p_id uuid, p_person_type text, p_book text default null, p_from date default null,
 p_to date default null, p_flow text default null, p_kind text default null
) returns jsonb language plpgsql stable security invoker set search_path = public, pg_temp as $$
declare
 page jsonb;
 result jsonb;
 movements jsonb := '[]'::jsonb;
 cursor_at timestamptz;
 cursor_key text;
 next_key text;
begin
 loop
  page := public.admin_financial_statement(
   p_id,p_person_type,p_book,p_from,p_to,p_flow,p_kind,cursor_at,cursor_key,100
  );
  if result is null then result := page - 'rows' - 'next' - 'has_more'; end if;
  movements := movements || (page->'rows');
  if jsonb_array_length(movements) > 5000 or
     (jsonb_array_length(movements) = 5000 and (page->>'has_more')::boolean) then
   raise exception 'الكشف يتجاوز 5000 حركة. حدّد فترة أقصر ثم أعد التصدير.';
  end if;
  exit when not (page->>'has_more')::boolean;
  next_key := page->'next'->>'key';
  if next_key is null or next_key = cursor_key then
   raise exception 'تعذّر إكمال الكشف. أعد المحاولة.';
  end if;
  cursor_at := (page->'next'->>'at')::timestamptz;
  cursor_key := next_key;
 end loop;
 return result || jsonb_build_object('rows',movements,'total',jsonb_array_length(movements),
  'issued_at',statement_timestamp(),'filters',jsonb_build_object(
   'book',p_book,'from',p_from,'to',p_to,'flow',p_flow,'kind',p_kind));
end $$;

revoke all on function public.admin_financial_statement_export(uuid,text,text,date,date,text,text) from public, anon;
grant execute on function public.admin_financial_statement_export(uuid,text,text,date,date,text,text) to authenticated;
notify pgrst, 'reload schema';
commit;
