begin;

-- Keep the existing statement contract and expose a campaign reference on its
-- new ledger kinds. Holds already reduce ledger_balance; the figure below
-- describes outstanding holds without debiting the available balance again.
alter function naturecare_private.statement_json(uuid) rename to statement_json_before_ads;

create function naturecare_private.statement_json(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select result || jsonb_build_object(
    'ads_held', coalesce((
      select -sum(l.amount)
      from naturecare_private.ledger_entries l
      where l.user_id = p_user and l.kind in ('ad_campaign_hold', 'ad_campaign_release')
    ), 0),
    'entries', coalesce((
      select jsonb_agg(entry || case when l.ref_id is not null
        then jsonb_build_object('ad_campaign_id', l.ref_id) else '{}'::jsonb end order by ordinal)
      from jsonb_array_elements(result -> 'entries') with ordinality as x(entry, ordinal)
      left join naturecare_private.ledger_entries l
        on l.id = (entry ->> 'id')::bigint
        and l.user_id = p_user
        and l.kind in ('ad_campaign_hold','ad_campaign_capture','ad_campaign_release')
    ), '[]'::jsonb)
  )
  from (select naturecare_private.statement_json_before_ads(p_user) as result) statement
$$;

revoke all on function naturecare_private.statement_json(uuid) from public, anon, authenticated;
notify pgrst, 'reload schema';
commit;
