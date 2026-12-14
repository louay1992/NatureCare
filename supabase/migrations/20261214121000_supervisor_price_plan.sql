-- A personal sale is always quoted at the administration price. This planner
-- only writes the chosen team's margin and its existing family overrides.
begin;
set local lock_timeout = '5s';

-- A 50 SYP margin on 600 is 8.33333…%, not 8.33% (49.98). Drop the scale
-- coercion, keeping the values and exact scale of all historical snapshots.
-- Twelve fractional percentage digits give an error < 0.00005 SYP even at
-- the largest numeric(12,2) price. Verify the promised amount again in the plan.
alter table public.team_product_margins alter column margin type numeric;
alter table public.order_price_snapshots alter column supervisor_margin type numeric;
alter table public.team_product_margins add constraint team_product_margin_precision
  check (margin=round(margin,12));
alter table public.order_price_snapshots add constraint snapshot_supervisor_margin_precision
  check (supervisor_margin between 0 and 1000 and supervisor_margin=round(supervisor_margin,12)) not valid;

-- A zero base has no unique conversion. For a live amount pin the caller
-- handles a zero amount separately and keeps any other promise pending.
create function naturecare_private.supervisor_amount_rate(p_base numeric,p_amount numeric)
returns numeric language sql immutable strict set search_path = '' as $$
  select case when p_base>0 and p_amount between 0 and 10*p_base then round(100*p_amount/p_base,12) end
$$;
revoke all on function naturecare_private.supervisor_amount_rate(numeric,numeric)
  from public, anon, authenticated, service_role;

-- Fixed target percentages by regular administration price. Keep the two
-- endpoints of the 1,500–2,000 band distinct, interpolate to six places,
-- then enforce the live administration bounds before rounding the unit.
create function naturecare_private.supervisor_strategy_rate(
  p_price numeric, p_min numeric, p_max numeric, p_strategy text
) returns numeric language plpgsql immutable strict set search_path = '' as $$
declare
  anchors constant integer[] := array[300,1000,1500,2000,3000,6000];
  rates numeric[];
  x numeric := least(6000,greatest(300,p_price));
  i integer := case when x<=1000 then 1 when x<=1500 then 2 when x<=2000 then 3
                    when x<=3000 then 4 else 5 end;
begin
  case p_strategy
    when 'balanced' then rates:=array[12,11,10.4,9.6,9,8];
    when 'boost' then rates:=array[10,9,8.4,7.6,7,6];
    when 'fast' then rates:=array[8,7.25,6.8,6.2,5.75,5];
    else raise exception 'اختاري طريقة تسعير متاحة';
  end case;
  return greatest(p_min,least(p_max,round(
    ((anchors[i+1]-x)*rates[i]+(x-anchors[i])*rates[i+1])/
    (anchors[i+1]-anchors[i]),6)));
end $$;

-- Only the private, freshly computed book is trusted. The client sends a
-- rule, never the rows, their prices, their protection flags or their limits.
create function naturecare_private.supervisor_pricing_preview(p_meta jsonb,p_plan jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  kind text := p_plan->>'kind';
  lo numeric := (p_meta->>'min')::numeric;
  hi numeric := (p_meta->>'max')::numeric;
  category text;
  product text;
  base numeric;
  amount numeric;
  rate numeric;
  core_only boolean:=false;
  lower_only boolean:=false;
  part jsonb;
  changes jsonb;
  result jsonb;
begin
  if jsonb_typeof(p_plan) is distinct from 'object' or length(p_plan::text)>512 then
    raise exception 'راجعي تفاصيل التسعير';
  end if;
  if kind in ('percent','strategy','bands') then
    -- A missing category must never turn a malformed request into a change
    -- to the entire team. Explicit null is the only team-wide scope.
    if not (p_plan?'category') or jsonb_typeof(p_plan->'category') not in ('null','string') then
      raise exception 'اختاري تصنيفاً أو كل المنتجات';
    end if;
    category:=p_plan->>'category';
    if category is not null and not exists(select 1 from jsonb_array_elements(p_meta->'products')
        where value->>'category_id'=category) then
      raise exception 'لا توجد منتجات متاحة لهذا التصنيف';
    end if;
    if kind='percent' then
      if p_plan-array['kind','category','rate']<>'{}'::jsonb or jsonb_typeof(p_plan->'rate') is distinct from 'number' then
        raise exception 'راجعي نسبة الربح';
      end if;
      rate:=(p_plan->>'rate')::numeric;
      if rate not between lo and hi or rate<>round(rate,2) then
        raise exception 'أدخلي نسبة ضمن حدود الإدارة بمنزلتين عشريتين على الأكثر';
      end if;
    elsif kind='strategy' and not naturecare_private.supervisor_strategy_valid(p_plan-'category') then
      raise exception 'اختاري طريقة تسعير متاحة';
    elsif kind='bands' and not naturecare_private.supervisor_bands_valid(p_plan-'category',p_meta) then
      raise exception 'راجعي نسب الشرائح الست وآخر اقتراحات الإدارة';
    else
      core_only:=coalesce((p_plan->>'coreOnly')::boolean,false);
      lower_only:=coalesce((p_plan->>'lowerOnly')::boolean,false);
    end if;
  elsif kind in ('amount','inherit') then
    product:=p_plan->>'product';
    select value into part from jsonb_array_elements(p_meta->'products') where value->>'id'=product;
    if part is null then raise exception 'تغيّرت قائمة المنتجات، اختاري المنتج من جديد'; end if;
    if (part->>'locked')::boolean and (p_meta->'locked_categories')?(part->>'category_id') then
      raise exception 'ألغِي تثبيت المنتج وتصنيفه قبل تعديل الربح';
    elsif (part->>'locked')::boolean then
      raise exception 'ألغِي تثبيت المنتج قبل تعديل الربح';
    elsif (p_meta->'locked_categories')?(part->>'category_id') then
      raise exception 'ألغِي تثبيت التصنيف قبل تعديل ربح هذا المنتج';
    end if;
    if kind='inherit' then
      if p_plan-array['kind','product']<>'{}'::jsonb or not (part->>'custom')::boolean then
        raise exception 'راجعي الربح المخصّص للمنتج';
      end if;
      rate:=(p_meta->>'margin')::numeric;
      if rate not between lo and hi then raise exception 'عدّلي نسبة الفريق لتوافق حدود الإدارة أولاً'; end if;
    else
      if p_plan-array['kind','product','amount']<>'{}'::jsonb or jsonb_typeof(p_plan->'amount') is distinct from 'number' then
        raise exception 'راجعي مبلغ الربح';
      end if;
      base:=(part->>'base')::numeric;
      amount:=(p_plan->>'amount')::numeric;
      if base<=0 then raise exception 'لا يمكن تخصيص ربح لمنتج سعره صفر'; end if;
      -- Test the unrounded amount before deriving a rate. Rounding the lower
      -- or upper limit to the nearest cent could cross an administration bound.
      if amount<>round(amount,2) or 100*amount not between lo*base and hi*base then
        raise exception 'أدخلي مبلغ ربح ضمن حدود الإدارة بمنزلتين عشريتين على الأكثر';
      end if;
      if base+amount<>round(base+amount) then
        raise exception 'اختاري ربحاً يجعل سعر المسوّقة عدداً صحيحاً من الليرات';
      end if;
      if base+amount>9999999999.99 then raise exception 'سعر المسوّقة يتجاوز الحد المسموح للطلب'; end if;
      rate:=naturecare_private.supervisor_amount_rate(base,amount);
      if rate is null or rate not between lo and hi
         or naturecare_private.supervisor_unit_price(base,rate) is distinct from base+amount then
        raise exception 'تعذّر حفظ مبلغ الربح بدقة، راجعي سعر المنتج';
      end if;
    end if;
  else
    raise exception 'اختاري طريقة تسعير متاحة';
  end if;

  with scoped as (
    select doc->>'id' id,n,(doc->>'base')::numeric price,(doc->>'before')::numeric old_price,
      (doc->>'margin')::numeric current_rate,
      (doc->>'locked')::boolean or (p_meta->'locked_categories')?(doc->>'category_id') protected
    from jsonb_array_elements(p_meta->'products') with ordinality as x(doc,n)
    where (category is null or doc->>'category_id'=category) and (product is null or doc->>'id'=product)
      and (not core_only or (doc->>'base')::numeric between 1500 and 2000)
      and (kind<>'bands' or (doc->>'base')::numeric>0)
  ), rated as (
    select *, case when protected then current_rate
        when kind='strategy' then naturecare_private.supervisor_strategy_rate(price,lo,hi,p_plan->>'strategy')
        when kind='bands' then (p_plan->'rates'->>(case
          when price<=1000 then 0 when price<=2000 then 1 when price<=3000 then 2
          when price<=4000 then 3 when price<=5000 then 4 else 5 end))::numeric
        else rate end new_rate from scoped
  ), priced as (
    select *,case when protected then old_price else naturecare_private.supervisor_unit_price(price,new_rate) end new_price
      from rated
  )
  select jsonb_agg(jsonb_build_object('id',id,'margin',new_rate,'before',old_price,'protected',protected,
    'after',new_price) order by n)
    into changes from priced
    -- Include protected products for explanation, never as write targets.
    -- A lower percentage alone is insufficient if the whole-lira price is equal.
    where protected or not lower_only or (old_price is not null and new_price<old_price);
  if changes is null then
    if not (core_only or lower_only or kind='bands') then raise exception 'لا توجد منتجات متاحة لهذا الاختيار'; end if;
    changes:='[]'::jsonb;
  end if;
  if exists(select from jsonb_array_elements(changes) r
    where not (r->>'protected')::boolean and r->>'after' is null) then
    raise exception 'سعر المسوّقة بعد التقريب أقل من سعر الإدارة أو يتجاوز الحد المسموح للطلب';
  end if;

  result:=jsonb_build_object('team_id',p_meta->'team_id','rows',changes);
  return result || jsonb_build_object('revision',md5(jsonb_build_array(p_meta->'revision',p_plan,result)::text));
end $$;
revoke all on function naturecare_private.supervisor_strategy_rate(numeric,numeric,numeric,text),
  naturecare_private.supervisor_pricing_preview(jsonb,jsonb) from public, anon, authenticated, service_role;

create function public.supervisor_price_plan(p_team uuid,p_plan jsonb,p_revision text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare meta jsonb:=naturecare_private.supervisor_pricing_meta(p_team);
begin
  if p_revision is null or p_revision is distinct from (meta->>'revision') then
    raise exception 'تغيّرت الأسعار أو حدود الإدارة، حدّثي قائمة المنتجات قبل المعاينة';
  end if;
  return naturecare_private.supervisor_pricing_preview(meta,p_plan);
end $$;

create function public.supervisor_price_apply(p_team uuid,p_plan jsonb,p_revision text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare review jsonb; kind text:=p_plan->>'kind';
begin
  perform naturecare_private.supervisor_pricing_lock(p_team);
  review:=naturecare_private.supervisor_pricing_preview(naturecare_private.supervisor_pricing_meta(p_team),p_plan);
  if p_revision is null or p_revision is distinct from (review->>'revision') then
    raise exception 'تغيّر التسعير منذ المعاينة، راجعي الأسعار الجديدة قبل الحفظ';
  end if;
  if kind in ('strategy','bands') and not exists(select 1 from jsonb_array_elements(review->'rows') r
      where not (r->>'protected')::boolean) then
    raise exception 'لا توجد أسعار قابلة للتعديل ضمن هذا الاختيار';
  end if;

  if kind='inherit' or (kind='percent' and p_plan->>'category' is null) then
    if kind='percent' then
      perform public.staff_set_default_margin(p_team,(p_plan->>'rate')::numeric);
    end if;
    -- The old null-selection setter deletes all exceptions. Only release
    -- reviewed, unlocked family roots. Locked and unpublished overrides stay.
    delete from public.team_product_margins m using jsonb_to_recordset(review->'rows') x(id uuid,protected boolean)
      where m.team_id=p_team and m.product_id=x.id and not x.protected;
  else
    -- Product, category and strategy adjustments are explicit overrides. The
    -- existing family triggers propagate each root to all of its actual SKUs.
    insert into public.team_product_margins as m(team_id,product_id,margin)
      select p_team,id,margin from jsonb_to_recordset(review->'rows') x(id uuid,margin numeric,protected boolean)
      where not protected order by id
    on conflict(team_id,product_id) do update set margin=excluded.margin,pin_blocked=false
      where m.margin is distinct from excluded.margin or m.pin_blocked;
  end if;
  return public.supervisor_pricing_book(p_team);
end $$;

revoke all on function public.supervisor_price_plan(uuid,jsonb,text),
  public.supervisor_price_apply(uuid,jsonb,text) from public, anon;
grant execute on function public.supervisor_price_plan(uuid,jsonb,text),
  public.supervisor_price_apply(uuid,jsonb,text) to authenticated;
notify pgrst,'reload schema';
commit;
