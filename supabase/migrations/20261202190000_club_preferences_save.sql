-- Club preferences saved together (owner, 2 December 2026). The marketer's «تفضيلات نادي NatureCare» sheet collects
-- her changes in the «N تغييرات» bar and applies them at once: every field is validated first, then all are written in
-- one statement, so a refused field leaves nothing half applied. Only the fields sent change; the same call twice
-- leaves the same state. The single-field marketer_club_preference stays for older app versions and the target and
-- favourite actions. Tested in tests/club-preferences-save.test.cjs.
create function public.marketer_club_preferences_save(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare member uuid:=naturecare_private.member_id();k text;begin
 if member is null then raise exception 'يتطلب عضوية فعالة';end if;
 if p is null or jsonb_typeof(p)<>'object' or p='{}'::jsonb then raise exception 'لا تغييرات للحفظ';end if;
 for k in select jsonb_object_keys(p) loop
  if k not in('garden','expiry_reminders','account_target','remind_days') then raise exception 'تفضيل غير معروف: %',k;end if;
 end loop;
 if p ? 'garden' and(jsonb_typeof(p->'garden')<>'string' or p->>'garden' not in('show','compact','hide')) then raise exception 'طريقة عرض الحديقة غير صالحة';end if;
 if p ? 'expiry_reminders' and jsonb_typeof(p->'expiry_reminders')<>'boolean' then raise exception 'قيمة تنبيه انتهاء النقاط غير صالحة';end if;
 if p ? 'account_target' and jsonb_typeof(p->'account_target')<>'boolean' then raise exception 'قيمة «هدفي في حسابي» غير صالحة';end if;
 if p ? 'remind_days' and(jsonb_typeof(p->'remind_days')<>'number' or p->>'remind_days' not in('3','7','14','30')) then
  raise exception 'موعد التنبيه يكون قبل 3 أو 7 أو 14 أو 30 يوماً';end if;
 perform pg_advisory_xact_lock(61374,hashtext(member::text));
 insert into naturecare_private.marketer_club_preferences(member_id) values(member) on conflict do nothing;
 update naturecare_private.marketer_club_preferences set
  garden=coalesce(p->>'garden',garden),
  expiry_reminders=coalesce((p->>'expiry_reminders')::boolean,expiry_reminders),
  account_target=coalesce((p->>'account_target')::boolean,account_target),
  remind_days=coalesce((p->>'remind_days')::int,remind_days)
 where member_id=member;
 return public.marketer_programme();
end $$;
revoke all on function public.marketer_club_preferences_save(jsonb) from public,anon;
grant execute on function public.marketer_club_preferences_save(jsonb) to authenticated;
