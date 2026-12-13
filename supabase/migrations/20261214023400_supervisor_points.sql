-- «نقاطي ومستواي» in the supervisor app (review NC355-13, decision 13: her points and her level count from her own
-- sale). A leader account never has a marketer membership, so the club lots, which belong to a membership, never hold
-- her points, and writing hers there would add them to the club totals the administration reads. Her points are read
-- from her own sales instead, by the rules the club lots follow:
--  * a delivered sale earns the seller points of each piece (order_item_capital.marketer_points, as fixed on the line);
--  * a partial return takes back the points of the pieces returned, a whole return all of them;
--  * an exchange adds or takes back its points_delta (none can be opened on her own sale yet: the exchange on her sale
--    waits for a decision of the owner, so this term is zero today and follows the club lots once it opens);
--  * a point expires validity_days after delivery when the club sets a validity, and never otherwise;
--  * her level is the club tier her points delivered in the last level_days reach, after returns.
-- Nothing here is redeemable: redeeming points for rewards that cost the company stays closed for her account until
-- the owner decides its eligibility, and the tiers are read without the benefits written for marketers.

create function naturecare_private.supervisor_point_rows(p_user uuid)
returns table(order_id uuid, order_no bigint, status text, created_at timestamptz, delivered_at timestamptz,
  earned bigint, returned bigint, exchanged bigint, points bigint, expires_at timestamptz, state text)
language sql stable security definer set search_path = '' as $$
  with settings as (select (select validity_days from public.marketer_programme_settings where id) validity_days),
  mine as (
    select o.id, o.order_no, o.status, o.created_at, o.delivered_at,
      coalesce((select sum(i.qty::bigint * c.marketer_points) from public.order_items i
        join public.order_item_capital c on c.item_id = i.id where i.order_id = o.id), 0)::bigint earned,
      coalesce((select sum(i.wallet_returned_qty::bigint * c.marketer_points) from public.order_items i
        join public.order_item_capital c on c.item_id = i.id where i.order_id = o.id), 0)::bigint returned,
      coalesce((select sum((r.terms ->> 'points_delta')::bigint) from naturecare_private.exchange_receipts r
        where r.order_id = o.id), 0)::bigint exchanged
    from public.orders o
    where o.seller_auth_id = p_user and o.seller_role = 'supervisor' and o.membership_id is null and o.status <> 'cancelled'),
  figured as (
    select m.*, case when m.status = 'delivered' then greatest(0, m.earned - m.returned + m.exchanged)
        when m.status = 'returned' then 0 else m.earned end points,
      case when m.status = 'delivered' and s.validity_days is not null
        then coalesce(m.delivered_at, m.created_at) + make_interval(days => s.validity_days) end expires_at
    from mine m cross join settings s)
  select f.id, f.order_no, f.status, f.created_at, f.delivered_at, f.earned, f.returned, f.exchanged, f.points, f.expires_at,
    case when f.status = 'returned' then 'returned'
      when f.status <> 'delivered' then 'waiting'
      when f.expires_at is not null and f.expires_at <= now() then 'expired'
      when f.returned > 0 then 'partly_returned'
      else 'active' end
  from figured f
$$;

-- Her points, her level and her own sales that earned them, newest first, paged on (created_at, id).
create function public.supervisor_points(p_before timestamptz default null, p_before_id uuid default null,
  p_limit integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := naturecare_private.sales_actor(); v_days integer; v_validity integer; v_since timestamptz;
begin
  if me is null or not exists (select 1 from public.sales_teams where supervisor_auth_id = me) then raise exception 'غير مسموح'; end if;
  select coalesce(level_days, 30), validity_days into v_days, v_validity from public.marketer_programme_settings where id;
  v_days := coalesce(v_days, 30);
  v_since := now() - make_interval(days => v_days);
  return (select jsonb_build_object(
      'available', coalesce(sum(r.points) filter (where r.state in ('active', 'partly_returned')), 0),
      'expected', coalesce(sum(r.points) filter (where r.state = 'waiting'), 0),
      'expiring', coalesce(sum(r.points) filter (where r.state in ('active', 'partly_returned')
        and r.expires_at <= now() + interval '30 days'), 0),
      'next_expiry', min(r.expires_at) filter (where r.state in ('active', 'partly_returned') and r.points > 0),
      'level_points', coalesce(sum(r.points) filter (where r.status = 'delivered' and coalesce(r.delivered_at, r.created_at) >= v_since), 0),
      'level_days', v_days, 'validity_days', v_validity, 'redeem', false, 'count', count(*),
      'tiers', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'threshold', t.threshold)
        order by t.threshold, t.id), '[]'::jsonb) from public.marketer_club_tiers t),
      'rows', coalesce((select jsonb_agg(jsonb_build_object('order_id', x.order_id, 'order_no', x.order_no, 'status', x.status,
          'created_at', x.created_at, 'delivered_at', x.delivered_at, 'earned', x.earned, 'returned', x.returned,
          'exchanged', x.exchanged, 'points', x.points, 'expires_at', x.expires_at, 'state', x.state)
          order by x.created_at desc, x.order_id desc)
        from (select * from naturecare_private.supervisor_point_rows(me) p
          where p_before is null or p.created_at < p_before or (p.created_at = p_before and p_before_id is not null and p.order_id < p_before_id)
          order by p.created_at desc, p.order_id desc limit least(greatest(coalesce(p_limit, 30), 1), 100)) x), '[]'::jsonb))
    from naturecare_private.supervisor_point_rows(me) r);
end $$;

revoke all on function naturecare_private.supervisor_point_rows(uuid) from public, anon, authenticated;
revoke all on function public.supervisor_points(timestamptz, uuid, integer) from public, anon;
grant execute on function public.supervisor_points(timestamptz, uuid, integer) to authenticated;
