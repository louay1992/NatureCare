-- Private, per-membership opt-out. Never send names for the client to redact.
begin;
create table naturecare_private.wheel_visibility (
  member_id uuid primary key references public.marketer_memberships(id) on delete cascade,
  show_first_name boolean not null
);
alter table naturecare_private.wheel_visibility enable row level security;
revoke all on naturecare_private.wheel_visibility from public,anon,authenticated,service_role;

create function naturecare_private.wheel_name_visible(p_member uuid) returns boolean
language sql stable set search_path='' as $$
  select coalesce((select show_first_name from naturecare_private.wheel_visibility where member_id=p_member),true)
$$;
revoke all on function naturecare_private.wheel_name_visible(uuid) from public,anon,authenticated,service_role;

create function public.marketer_wheel_visibility(p_visible boolean) returns boolean
language plpgsql volatile security definer set search_path='' as $$
declare me uuid:=naturecare_private.reward_wheel_staff();
begin
  if p_visible is null then raise exception 'حددي خيار ظهور الاسم'; end if;
  insert into naturecare_private.wheel_visibility(member_id,show_first_name)
    values(me,p_visible) on conflict(member_id) do update set show_first_name=excluded.show_first_name;
  return p_visible;
end $$;
revoke all on function public.marketer_wheel_visibility(boolean) from public,anon,authenticated,service_role;
grant execute on function public.marketer_wheel_visibility(boolean) to authenticated;
commit;
