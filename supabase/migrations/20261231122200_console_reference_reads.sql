-- The original no-argument reads still serve installed clients. The required, named
-- p_known argument selects the conditional variant. Each calls the same authorised
-- read with the same request.path before looking at anything supplied by the caller.
-- These are response-size optimisations. No balance, fee, deadline, audience,
-- availability or permission is taken from a previous response.
create function public.admin_shipping_overview(p_known text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare doc jsonb := public.admin_shipping_overview(); rev text;
begin
  select md5(coalesce(jsonb_object_agg(c->>'id',jsonb_build_array(c->'name',c->'tracking_url')),'{}'::jsonb)::text)
    into rev from jsonb_array_elements(doc->'companies') c;
  if rev=p_known then
    doc:=jsonb_set(doc,'{companies}',coalesce((select jsonb_agg(c-'name'-'tracking_url' order by n)
      from jsonb_array_elements(doc->'companies') with ordinality as x(c,n)),'[]'::jsonb));
  end if;
  return doc || jsonb_build_object('names_revision',rev);
end $$;

create function public.admin_area_coverage_options(p_known text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare doc jsonb := public.admin_area_coverage_options(); rev text; field text;
begin
  select md5(jsonb_build_array(
    (select jsonb_object_agg(a->>'id',a->'name') from jsonb_array_elements(doc->'areas') a),
    (select jsonb_object_agg(c->>'id',c->'name') from jsonb_array_elements(doc->'companies') c)
  )::text) into rev;
  if rev=p_known then
    foreach field in array array['areas','companies'] loop
      doc:=jsonb_set(doc,array[field],coalesce((select jsonb_agg(r-'name' order by n)
        from jsonb_array_elements(doc->field) with ordinality as x(r,n)),'[]'::jsonb));
    end loop;
  end if;
  return doc || jsonb_build_object('names_revision',rev);
end $$;

-- Stock counts are always present. Names, including the names of assigned
-- captains, are withheld only if the whole directory still matches.
create function public.admin_inventory_warehouses(p_known text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare doc jsonb := public.admin_inventory_warehouses(); rev text;
begin
  select md5(coalesce(jsonb_object_agg(w->>'id',jsonb_build_array(w->'name',w->'province',w->'captains')),'{}'::jsonb)::text)
    into rev from jsonb_array_elements(doc) w;
  if rev=p_known then
    doc:=coalesce((select jsonb_agg(w-'name'-'province'-'captains' order by n)
      from jsonb_array_elements(doc) with ordinality as x(w,n)),'[]'::jsonb);
  end if;
  return jsonb_build_object('warehouses',doc,'names_revision',rev);
end $$;

create function public.seller_pricing_plans(p_known bigint) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare doc jsonb := public.seller_pricing_plans();
begin
  if (doc->>'revision')::bigint=p_known then return jsonb_build_object('unchanged',true,'revision',p_known); end if;
  return doc;
end $$;

-- The spec on a published or historical campaign version is immutable. Even for a
-- known serial the list of members and the edit/approve flags must come from now.
create function public.admin_design_studio(p_known jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare doc jsonb := public.admin_design_studio();
begin
  if jsonb_typeof(p_known)='object' and p_known<>'{}'::jsonb then
    doc:=jsonb_set(doc,'{campaigns}',coalesce((
      select jsonb_agg(case when p_known->(c->>'id')=c->'serial' then
        jsonb_set(c,'{versions}',coalesce((select jsonb_agg(v-'spec' order by m)
          from jsonb_array_elements(c->'versions') with ordinality as versions(v,m)),'[]'::jsonb))
        else c end order by n)
      from jsonb_array_elements(doc->'campaigns') with ordinality as campaigns(c,n)
    ),'[]'::jsonb));
  end if;
  return doc;
end $$;

revoke all on function public.admin_shipping_overview(text),public.admin_area_coverage_options(text),public.admin_inventory_warehouses(text),
  public.seller_pricing_plans(bigint),public.admin_design_studio(jsonb) from public,anon,service_role;
grant execute on function public.admin_shipping_overview(text),public.admin_area_coverage_options(text),public.admin_inventory_warehouses(text),
  public.seller_pricing_plans(bigint),public.admin_design_studio(jsonb) to authenticated;
notify pgrst, 'reload schema';
