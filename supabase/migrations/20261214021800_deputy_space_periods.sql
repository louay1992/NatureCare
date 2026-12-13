-- «مساحة نائبة المشرفة» (owner's brief, section 6): beside the post in force, the rate change that waits for its time;
-- and every post she held as one period, from the moment it took effect to the moment it ended, with the rates it went
-- through and what it earned her: credited, still waiting and taken back by returns. A post keeps its earnings after it
-- ends: the orders created while it was in force stay hers when they are delivered later. Her own posts and money only.

-- The post a term belongs to: the latest promotion of the same deputy on the same team saved before it.
create or replace function naturecare_private.deputy_post_of(t naturecare_private.team_deputy_terms) returns uuid
language sql stable security definer set search_path = '' as $$
  select p.id from naturecare_private.team_deputy_terms p
  where p.kind = 'promote' and p.team_id = t.team_id and p.deputy_auth_id = t.deputy_auth_id and p.created_at <= t.created_at
  order by p.created_at desc, p.id desc limit 1
$$;

create or replace function naturecare_private.deputy_posts(p_me uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.post order by x.started_at desc), '[]'::jsonb) from (
    select p.effective_at started_at, jsonb_build_object(
      'id', p.id, 'team_id', p.team_id, 'team', (select s.name from public.sales_teams s where s.id = p.team_id),
      'rate', p.rate, 'started_at', p.effective_at, 'ended_at', p.ended_at, 'close_reason', p.close_reason, 'close_note', p.close_note,
      'rate_now', (select r.rate from naturecare_private.team_deputy_terms r
        where naturecare_private.deputy_post_of(r) = p.id and r.cancelled_at is null and r.effective_at <= coalesce(p.ended_at, clock_timestamp())
        order by r.effective_at desc, r.created_at desc limit 1),
      'rates', (select coalesce(jsonb_agg(naturecare_private.deputy_term_json(r) order by r.created_at, r.id), '[]'::jsonb)
        from naturecare_private.team_deputy_terms r where naturecare_private.deputy_post_of(r) = p.id),
      'credited', coalesce(m.credited, 0), 'returned', coalesce(m.returned, 0), 'waiting', coalesce(w.waiting, 0)) post
    from naturecare_private.team_deputy_terms p
    left join lateral (
      select sum(e.amount) filter (where e.kind in ('order_profit', 'exchange_profit')) credited,
        -sum(e.amount) filter (where e.kind = 'order_return') returned
      from naturecare_private.ledger_entries e join public.orders o on o.id = e.order_id
      where e.user_id = p_me and e.role = 'team_deputy' and e.kind in ('order_profit', 'exchange_profit', 'order_return')
        and o.origin_team_id = p.team_id and o.created_at >= p.effective_at and (p.ended_at is null or o.created_at < p.ended_at)
    ) m on true
    left join lateral (
      select sum(s.team_deputy_share * (i.qty - i.wallet_returned_qty)) waiting
      from public.order_price_snapshots s join public.order_items i on i.id = s.item_id join public.orders o on o.id = i.order_id
      where s.team_deputy_auth_id = p_me and o.origin_team_id = p.team_id and naturecare_private.order_awaits_credit(o)
        and o.created_at >= p.effective_at and (p.ended_at is null or o.created_at < p.ended_at)
    ) w on true
    where p.deputy_auth_id = p_me and p.kind = 'promote' and p.cancelled_at is null and p.effective_at <= clock_timestamp()
  ) x
$$;

alter function public.marketer_deputy_space() rename to marketer_deputy_space_v2;
alter function public.marketer_deputy_space_v2() set schema naturecare_private;
revoke all on function naturecare_private.marketer_deputy_space_v2() from public, anon, authenticated;
create or replace function public.marketer_deputy_space()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare base jsonb := naturecare_private.marketer_deputy_space_v2(); me uuid := naturecare_private.sales_actor();
  live naturecare_private.team_deputy_terms; nxt naturecare_private.team_deputy_terms;
begin
  if base -> 'post' is not null and base -> 'post' <> 'null'::jsonb then
    select * into live from naturecare_private.team_deputy_terms where id = (base -> 'post' ->> 'id')::uuid;
    if live.effective_at <= clock_timestamp() then
      select * into nxt from naturecare_private.team_deputy_terms t
      where t.deputy_auth_id = me and t.team_id = live.team_id and t.cancelled_at is null and t.ended_at is null
        and t.effective_at > clock_timestamp()
      order by t.effective_at desc, t.created_at desc limit 1;
    end if;
  end if;
  return base || jsonb_build_object('next', case when nxt.id is not null then naturecare_private.deputy_term_json(nxt) end,
    'posts', naturecare_private.deputy_posts(me));
end $$;
revoke all on function naturecare_private.deputy_post_of(naturecare_private.team_deputy_terms),
  naturecare_private.deputy_posts(uuid) from public, anon, authenticated;
revoke all on function public.marketer_deputy_space() from public, anon;
grant execute on function public.marketer_deputy_space() to authenticated;
