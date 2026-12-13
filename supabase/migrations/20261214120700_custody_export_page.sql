-- The report reader remains the authority for permissions, filters, order and pagination.
-- Completed reports are immutable. Reuse the saved issues and postings without one RPC per line.
create function public.admin_custody_export_page(p_report uuid,p_search text,p_state text,p_offset integer,p_evidence boolean)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare report jsonb; page jsonb;
begin
  if not public.console_can_access('custody-reconciliation',false) then
    raise sqlstate 'PT403' using message='يتطلب التقرير صلاحية قراءة مطابقة العهدة';
  end if;
  report := public.admin_custody_audit_report(p_report,p_search,p_state,p_offset);
  if report->'run'->>'status' is distinct from 'completed' then raise exception 'التقرير المكتمل غير موجود'; end if;
  select coalesce(jsonb_agg(x.row_data || jsonb_build_object('issues',
    case when p_evidence then coalesce(c.item->'issues','[]'::jsonb)
    else coalesce((select jsonb_agg(i.entry-'postings' order by i.pos)
        from jsonb_array_elements(c.item->'issues') with ordinality i(entry,pos)), '[]'::jsonb) end)
      order by x.seq),'[]'::jsonb) into page
  from naturecare_private.custody_audit_runs r
  cross join lateral jsonb_array_elements(r.payload->'captains') c(item)
  join jsonb_array_elements(report->'rows') with ordinality x(row_data,seq)
    on c.item->>'captain_id'=x.row_data->>'captain_id' and c.item->>'currency'=x.row_data->>'currency'
  where r.id=p_report and r.status='completed';
  if jsonb_array_length(page)<>jsonb_array_length(report->'rows') then raise exception 'تعذر تأكيد صفحات الفروق'; end if;
  if pg_column_size(page)>1048576 then return jsonb_build_object('use_detail_pages',true); end if;
  return jsonb_set(report,'{rows}',page);
end $$;
revoke all on function public.admin_custody_export_page(uuid,text,text,integer,boolean) from public,anon;
grant execute on function public.admin_custody_export_page(uuid,text,text,integer,boolean) to authenticated;
