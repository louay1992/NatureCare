-- A follow-up key sent again is confirmed only while its follow-up is still in force (review NC355-78, round trip).
--
-- She chose one hour and lost the reply, chose three hours and lost that reply too (three hours replaced one hour),
-- then chose one hour again under its first key: the server answered with the replaced row and the app confirmed one
-- hour while three hours was the follow-up in force. A key whose follow-up was replaced, cancelled, resolved or ended
-- with its team is now refused, and the message names the follow-up in force on the item, if any, so the app never
-- confirms a time that will not remind her. The app keeps a key only for consecutive attempts at the same choice.
--
-- The previous public function (20261214002300) becomes naturecare_private.supervisor_follow_up_before_replay; the
-- public name, its arguments and its grants are unchanged.

alter function public.supervisor_follow_up(uuid, uuid, text, uuid, timestamptz) rename to supervisor_follow_up_before_replay;
alter function public.supervisor_follow_up_before_replay(uuid, uuid, text, uuid, timestamptz) set schema naturecare_private;
revoke all on function naturecare_private.supervisor_follow_up_before_replay(uuid, uuid, text, uuid, timestamptz)
  from public, anon, authenticated;

create function public.supervisor_follow_up(p_request uuid, p_team uuid, p_kind text, p_ref uuid, p_at timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare f naturecare_private.supervisor_follow_ups; current_due timestamptz;
begin
  select * into f from naturecare_private.supervisor_follow_ups where id = p_request;
  if f.id is not null and f.cancelled_at is not null and f.kind = p_kind and f.ref_id = p_ref then
    perform naturecare_private.my_team(p_team);
    if f.supervisor_auth_id = naturecare_private.sales_actor() then
      select x.due_at into current_due from naturecare_private.supervisor_follow_ups x
      where x.supervisor_auth_id = f.supervisor_auth_id and x.kind = p_kind and x.ref_id = p_ref and x.cancelled_at is null
      order by x.created_at desc limit 1;
      if current_due is not null then
        raise exception 'لم تعد هذه المتابعة سارية؛ الموعد الساري الآن %. حدّثي القائمة ثم اختاري الموعد من جديد',
          to_char(current_due at time zone 'Asia/Damascus', 'YYYY-MM-DD HH24:MI');
      end if;
      raise exception 'لم تعد هذه المتابعة سارية؛ حدّثي القائمة ثم اختاري الموعد من جديد';
    end if;
  end if;
  return naturecare_private.supervisor_follow_up_before_replay(p_request, p_team, p_kind, p_ref, p_at);
end $$;
revoke all on function public.supervisor_follow_up(uuid, uuid, text, uuid, timestamptz) from public, anon;
grant execute on function public.supervisor_follow_up(uuid, uuid, text, uuid, timestamptz) to authenticated;
