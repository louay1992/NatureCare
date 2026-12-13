-- «تحدّي الفريق», version 2, as the supervisor brief settles it (owner's brief, sections 7.3–7.5). Every challenge
-- announced from now on carries `terms.version = 2`; a challenge announced before keeps the terms it was given, so
-- nothing published changes silently.
--
-- 1. Joining is free and voluntary until half the duration has passed (or earlier, if the supervisor closes it
--    earlier). A marketer who joins after the start counts from the moment she joined.
alter table naturecare_private.team_challenges drop constraint team_challenges_check;
alter table naturecare_private.team_challenges add constraint team_challenges_check
  check (starts_at < ends_at and join_closes_at <= starts_at + (ends_at - starts_at) / 2);

create or replace function public.team_challenge_save(p_id uuid, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.challenge_actor(); c naturecare_private.team_challenges;
  v_title text := btrim(coalesce(p_data->>'title', '')); v_metric text := p_data->>'metric'; v_team uuid; v_product uuid;
  v_target numeric; v_min integer; v_prize numeric; v_join timestamptz; v_start timestamptz; v_end timestamptz;
begin
  if p_id is null then raise exception 'معرّف التحدّي مطلوب'; end if;
  if jsonb_typeof(p_data) is distinct from 'object' then raise exception 'بيانات غير صالحة'; end if;
  perform pg_advisory_xact_lock(61377, hashtext(p_id::text));
  select * into c from naturecare_private.team_challenges where id = p_id for update;
  if c.id is not null and c.sponsor_id <> a.user_id then raise exception 'التحدّي غير موجود'; end if;
  if c.id is not null and c.state <> 'draft' then raise exception 'شروط التحدّي لا تتغير بعد إعلانه'; end if;
  begin
    v_team := coalesce((nullif(p_data->>'team_id', ''))::uuid, (select t.id from public.sales_teams t
      where t.active and t.supervisor_auth_id = a.user_id order by t.name, t.id limit 1));
    v_product := (nullif(p_data->>'product_id', ''))::uuid; v_target := (p_data->>'target')::numeric;
    v_min := coalesce((nullif(p_data->>'min_qty', ''))::integer, 1); v_prize := (p_data->>'prize')::numeric;
    v_start := (p_data->>'starts_at')::timestamptz; v_end := (p_data->>'ends_at')::timestamptz;
    -- Joining stays open until half the duration has passed, unless she closes it earlier.
    v_join := coalesce((nullif(p_data->>'join_closes_at', ''))::timestamptz, v_start + (v_end - v_start) / 2);
  exception when others then raise exception 'تحققي من الأرقام والمواعيد'; end;
  if not exists(select 1 from public.sales_teams t where t.id = v_team and t.active and t.supervisor_auth_id = a.user_id) then
    raise exception 'التحدّي تفتحه مشرفة الفريق لفريقها'; end if;
  if length(v_title) not between 1 and 80 then raise exception 'اكتبي اسماً قصيراً للتحدّي (حتى 80 حرفاً)'; end if;
  if v_metric is null or v_metric not in ('orders', 'sales_value', 'product_orders', 'product_units') then raise exception 'المقياس غير معروف'; end if;
  if v_target is null or v_target <= 0 or v_target > 1000000000 or (v_metric <> 'sales_value' and v_target <> trunc(v_target)) then
    raise exception 'اكتبي هدف التحدّي برقم صحيح أكبر من صفر'; end if;
  if v_metric in ('product_orders', 'product_units') then
    if not exists(select 1 from public.products p where p.id = v_product and p.active) then raise exception 'اختاري منتج التحدّي'; end if;
    if v_min not between 1 and 100 then raise exception 'أقل كمية في الطلب بين 1 و100'; end if;
  else
    v_product := null; v_min := 1;
  end if;
  if v_prize is null or v_prize <= 0 or v_prize <> trunc(v_prize) or v_prize > 1000000000 then
    raise exception 'اكتبي الجائزة بالليرة رقماً صحيحاً أكبر من صفر'; end if;
  if v_join is null or v_start is null or v_end is null or v_start >= v_end or v_join > v_start + (v_end - v_start) / 2 then
    raise exception 'المواعيد غير صحيحة: يُغلق الانضمام قبل انقضاء نصف المدة، والنهاية بعد البداية'; end if;
  if c.id is null and (select count(*) from naturecare_private.team_challenges where sponsor_id = a.user_id and state = 'draft') >= 5 then
    raise exception 'لديك خمس مسودات. احذفي واحدة أو أعلنيها أولاً'; end if;
  insert into naturecare_private.team_challenges(id, sponsor_id, team_id, title, metric, target, product_id, min_qty, prize,
      join_closes_at, starts_at, ends_at)
    values (p_id, a.user_id, v_team, v_title, v_metric, v_target, v_product, v_min, v_prize, v_join, v_start, v_end)
    on conflict (id) do update set team_id = excluded.team_id, title = excluded.title, metric = excluded.metric,
      target = excluded.target, product_id = excluded.product_id, min_qty = excluded.min_qty, prize = excluded.prize,
      join_closes_at = excluded.join_closes_at, starts_at = excluded.starts_at, ends_at = excluded.ends_at, updated_at = now()
    returning * into c;
  return naturecare_private.challenge_json(c, a.user_id);
end $$;
