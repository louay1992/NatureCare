-- A confirmed switch is one transaction. Never expose a separate "leave, then try to join" interval.
-- Lock in the same UUID order as the scheduler, then serialize on the approved membership as in join.
create function public.team_challenge_switch(p_previous uuid, p_next uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a naturecare_private.staff_accounts := naturecare_private.challenge_actor();
  v_member uuid := naturecare_private.member_id();
  v_team uuid;
  src naturecare_private.team_challenges;
  dst naturecare_private.team_challenges;
  v_previous jsonb;
  v_next jsonb;
  v_at timestamptz;
begin
  if a.role <> 'marketer' or v_member is null or p_previous is null or p_next is null or p_previous = p_next then
    raise exception 'تعذّر تبديل التحدّي';
  end if;
  perform pg_advisory_xact_lock(61377, hashtext(least(p_previous, p_next)::text));
  perform pg_advisory_xact_lock(61377, hashtext(greatest(p_previous, p_next)::text));
  select m.team_id into v_team from public.marketer_memberships m
    where m.id = v_member and m.auth_user_id = a.user_id and m.status = 'approved' for no key update;
  if v_team is null then raise exception 'الانضمام للمسوّقات المعتمدات في الفريق'; end if;

  select * into dst from naturecare_private.team_challenges
    where id = p_next and team_id = v_team and published_at is not null and sponsor_id <> a.user_id for update;
  if dst.id is null then raise exception 'التحدّي الجديد غير متاح'; end if;
  select * into src from naturecare_private.team_challenges t
    where t.id = p_previous and t.published_at is not null and exists (
      select 1 from naturecare_private.team_challenge_members m
        where m.challenge_id = t.id and m.member_id = v_member and m.user_id = a.user_id
    ) for update;
  if src.id is null then
    -- A lost reply can be verified without either repeating a write or revealing information from a former team.
    if exists(select 1 from naturecare_private.team_challenge_members m
        where m.challenge_id = p_next and m.member_id = v_member and m.user_id = a.user_id)
        and dst.state in ('open', 'reached') then
      return jsonb_build_object('previous', jsonb_build_object('id',p_previous,'joined',false),
        'next', naturecare_private.challenge_json(dst, a.user_id));
    end if;
    raise exception 'تغيّرت مشاركتكِ. راجعي التحدّيات من جديد';
  end if;

  v_at := clock_timestamp();
  if src.state <> 'open' or v_at >= src.join_closes_at then
    raise exception 'أُغلق الانسحاب من التحدّي الحالي. بقيت مشاركتكِ كما هي';
  end if;
  if dst.state <> 'open' or v_at >= dst.join_closes_at then
    raise exception 'أُغلق الانضمام إلى التحدّي الجديد. بقيت مشاركتكِ كما هي';
  end if;
  -- Reuse the two canonical checks and their event logs. An exception in join rolls back leave as well.
  perform public.team_challenge_leave(p_previous);
  v_next := public.team_challenge_join(p_next);
  if clock_timestamp() >= src.join_closes_at then
    raise exception 'أُغلق الانسحاب من التحدّي الحالي. بقيت مشاركتكِ كما هي';
  end if;
  -- Refresh can_join after the new membership exists. A former team's roster is no longer visible.
  v_previous := case when src.team_id = v_team then naturecare_private.challenge_json(src, a.user_id)
    else jsonb_build_object('id', p_previous, 'joined', false) end;
  return jsonb_build_object('previous', v_previous, 'next', v_next);
end $$;
revoke all on function public.team_challenge_switch(uuid,uuid) from public, anon, service_role;
grant execute on function public.team_challenge_switch(uuid,uuid) to authenticated;

-- Keep the review copy consistent with the actual registration window and eligibility rules.
create or replace function naturecare_private.challenge_rules() returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_agg(jsonb_build_object('code', x.code, 'text', x.text) order by x.n) from (values
    (1, 'join', 'الانضمام مجاني واختياري حتى الموعد المحدّد أعلاه أو بلوغ الهدف. يبدأ احتساب كل مسوّقة من بداية التحدّي أو لحظة انضمامها، أيهما أحدث.'),
    (2, 'counts', 'تُحتسب طلبات زبونات المسوّقة ومشترياتها من رصيدها إذا أُنشئ الطلب وسُلّم ضمن المدة. بيعكِ أنتِ لا يُحتسب في التحدّي.'),
    (3, 'returns', 'المرتجع قبل الصرف يُنقص القطع والقيمة، ويبقى الطلب في عدد الطلبات ما دام فيه جزء مؤهل.'),
    (4, 'close', 'يُغلق التحدّي عند بلوغ الهدف أو بانتهاء المدة، أيهما أسبق. إن لم يتحقق الهدف عادت الجائزة كاملة إلى رصيدكِ.'),
    (5, 'payout', 'عند النجاح يُعاد التحقق من الطلبات، ثم تُوزَّع الجائزة حسب مساهمة كل مسوّقة في دورة المعالجة التالية، دون مهلة تثبيت.'),
    (6, 'after_payout', 'المرتجع بعد الصرف لا يسترد جائزة التحدّي، وتُعكس عمولات البيع المعتادة، وتصل إشارة إلى الإدارة.'),
    (7, 'transfer', 'لكل مسوّقة مشاركة واحدة جارية. نقلها إلى فريق آخر لا يلغي مشاركتها. يمكنها التبديل إذا سُمح بالانسحاب من الحالي والانضمام للجديد.')
  ) x(n, code, text)
$$;
