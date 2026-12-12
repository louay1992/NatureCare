begin;
set local lock_timeout='5s';
-- Keep the three-argument points RPC for old open web tabs and installed clients. New prizes opt in explicitly.
alter function public.marketer_monthly_activity(text,uuid,integer) rename to monthly_activity_prizes_core;
alter function public.monthly_activity_prizes_core(text,uuid,integer) set schema naturecare_private;
revoke all on function naturecare_private.monthly_activity_prizes_core(text,uuid,integer) from public,anon,authenticated,service_role;
create function public.marketer_monthly_activity_prizes(p_action text default 'view',p_campaign uuid default null,p_step integer default null) returns jsonb
language sql security definer set search_path='' as $$
 select naturecare_private.monthly_activity_prizes_core(p_action,p_campaign,p_step)
$$;
create function public.marketer_monthly_activity(p_action text default 'view',p_campaign uuid default null,p_step integer default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;kind text;
begin
 if naturecare_private.member_id() is null then raise exception 'يلزم حساب مسوّقة معتمد لدخول النشاط الشهري' using errcode='42501';end if;
 if p_action is distinct from 'view' then
  select a.reward_kind into kind from naturecare_private.monthly_activities a where a.id=p_campaign;
  if kind is not null and kind<>'points' then raise exception 'حدّثي تطبيق NatureCare أو أعيدي تحميل الويب لاستلام هذا النوع من الجوائز.' using errcode='PT409';end if;
 end if;
 result:=naturecare_private.monthly_activity_prizes_core(p_action,p_campaign,p_step);
 if coalesce(result->'campaign'->>'reward_kind','points')<>'points' then
  return jsonb_build_object('status','none','campaign',null,'steps','[]'::jsonb,'task',null,'next',null,'completion_id',null,'completed_count',0,'reward',null,
   'message','حدّثي تطبيق NatureCare أو أعيدي تحميل الويب لعرض جائزة النشاط الجديدة.');
 end if;
 return result;
end $$;
revoke all on function public.marketer_monthly_activity(text,uuid,integer),public.marketer_monthly_activity_prizes(text,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.marketer_monthly_activity(text,uuid,integer),public.marketer_monthly_activity_prizes(text,uuid,integer) to authenticated;
notify pgrst,'reload schema';
commit;
