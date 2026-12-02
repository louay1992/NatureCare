begin;
-- Captain delivery plan: when he starts a delivery, the captain may keep a private note and a planned time for it
-- (e.g. «المزة · ٤:١٥»). The note is the existing captain_note (its time stamp is kept by trg_order_times); the planned
-- time is new. Both are visible to the administration, as the owner decided. A planned time only means something
-- while the order is in delivery, so it is cleared when the order leaves that state.
alter table public.orders add column if not exists captain_eta timestamptz;

create function naturecare_private.trg_clear_captain_eta() returns trigger
language plpgsql set search_path='' as $$
begin
 if new.status is distinct from old.status and new.status <> 'in_delivery' then new.captain_eta := null; end if;
 return new;
end $$;
revoke all on function naturecare_private.trg_clear_captain_eta() from public, anon, authenticated;
create trigger orders_clear_captain_eta before update of status on public.orders
 for each row execute function naturecare_private.trg_clear_captain_eta();

-- The captain edits his note and planned time on his own order in delivery. An empty note or time clears it.
-- No order_events row: the marketer's timeline lists every event as a step, and a plan is not a step.
-- The time must be within the next 24 hours (or the last hour, for a time he is already running late on).
create function public.captain_set_plan(p_order uuid, p_note text default null, p_eta timestamptz default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid := public.my_captain_id(); o public.orders; n text := nullif(btrim(coalesce(p_note, '')), '');
begin
 if me is null then raise exception 'غير مسموح'; end if;
 select * into o from public.orders where id = p_order for update;
 if not found or o.captain_id is distinct from me then raise exception 'غير مسموح'; end if;
 if o.status <> 'in_delivery' then raise exception 'الملاحظة والوقت للطلبات قيد التوصيل فقط'; end if;
 if n is not null and length(n) > 200 then raise exception 'الملاحظة أطول من 200 حرف'; end if;
 if p_eta is not null and (p_eta < now() - interval '1 hour' or p_eta > now() + interval '24 hours') then
  raise exception 'اختر وقتاً خلال الساعات الأربع والعشرين القادمة';
 end if;
 update public.orders set captain_note = n, captain_eta = p_eta where id = p_order
  returning * into o;
 return jsonb_build_object('captain_note', o.captain_note, 'captain_note_at', o.captain_note_at, 'captain_eta', o.captain_eta);
end $$;
revoke all on function public.captain_set_plan(uuid, text, timestamptz) from public, anon;
grant execute on function public.captain_set_plan(uuid, text, timestamptz) to authenticated;
-- The administration's order rows (list and details) carry the planned time beside the captain's note.
alter function naturecare_private.order_row(public.orders) rename to order_row_before_plan;
create function naturecare_private.order_row(o public.orders) returns jsonb
language sql stable security definer set search_path='' as $$
 select naturecare_private.order_row_before_plan(o)||jsonb_build_object('captain_eta', o.captain_eta)
$$;
revoke all on function naturecare_private.order_row(public.orders), naturecare_private.order_row_before_plan(public.orders)
 from public, anon, authenticated;
commit;
