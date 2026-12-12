-- Apply only alongside the console profitability report. Legacy release rehearsals
-- predate that report. Missing report contracts still abort this migration.
begin;
do $patch$
declare
 d text;
 patch record;
begin
 for patch in select * from (values
   ('public.admin_profitability_report(jsonb)',
    'l.revenue-l.cost-l.unrecovered_cost-l.leadership-l.delivery_support-coalesce(v.amount,0) profit',
    'coalesce(wheel.wheel_sale_unit,0)*l.qty wheel_bonus,
     l.revenue-l.cost-l.unrecovered_cost-l.leadership-l.delivery_support-coalesce(v.amount,0)-coalesce(wheel.wheel_sale_unit,0)*l.qty profit'),
   ('public.admin_profitability_report(jsonb)',
    'from naturecare_private.profitability_lines l left join invest v on v.item_id=l.item_id',
    'from naturecare_private.profitability_lines l left join invest v on v.item_id=l.item_id
     left join naturecare_private.reward_order_lines wheel on wheel.item_id=l.item_id'),
   ('public.admin_profitability_report(jsonb)',
    'sum(disputes) disputes,sum(profit) profit',
    'sum(disputes) disputes,sum(profit) profit,sum(wheel_bonus) wheel_bonus'),
   ('public.admin_profitability_report(jsonb)',
    'coalesce(e.amount,0) expenses,',
    'coalesce(e.amount,0)+coalesce(f.wheel_bonus,0) expenses,')
 ) as patches(sig,needle,replacement)
 loop
  d:=pg_get_functiondef(patch.sig::regprocedure);
  if position(patch.needle in d)=0 then raise exception 'Wheel stock contract changed: %',patch.sig; end if;
  execute replace(d,patch.needle,patch.replacement);
 end loop;
end $patch$;
commit;
