-- PostgreSQL 17. Single read-only statement. Run with the same audit role on
-- each candidate. Inspects schema and cumulative counters only, never app rows.
-- No resets, planner switches, DDL, or recommendations to drop an index.
with relations as materialized (
  select c.oid, n.nspname as schema_name, c.relname as table_name,
         c.relkind, c.relrowsecurity, c.relforcerowsecurity,
         st.n_live_tup, st.last_analyze, st.last_autoanalyze
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid=c.relnamespace
  left join pg_catalog.pg_stat_user_tables st on st.relid=c.oid
  where n.nspname in ('public','naturecare_private') and c.relkind in ('r','p')
), indexes as materialized (
  select i.indrelid as relid, i.indexrelid, ix.relname as index_name, am.amname,
         i.indkey, i.indnkeyatts, i.indisvalid, i.indisready, i.indislive,
         i.indisunique, i.indisprimary, i.indisreplident, i.indisclustered,
         i.indpred is not null as partial,
         pg_catalog.pg_get_expr(i.indpred,i.indrelid) as predicate,
         -- Include key order, INCLUDE columns, opclasses, collation, direction,
         -- expressions, predicate, uniqueness and null semantics. A candidate
         -- pair may still have different dependencies or storage requirements.
         jsonb_build_array(am.amname,i.indkey::text,i.indnkeyatts,i.indclass::text,
           i.indcollation::text,i.indoption::text,i.indisunique,i.indisexclusion,
           i.indimmediate,i.indnullsnotdistinct,pg_catalog.pg_get_expr(i.indexprs,i.indrelid),
           pg_catalog.pg_get_expr(i.indpred,i.indrelid)) as shape
  from pg_catalog.pg_index i
  join relations r on r.oid=i.indrelid
  join pg_catalog.pg_class ix on ix.oid=i.indexrelid
  join pg_catalog.pg_am am on am.oid=ix.relam
), foreign_keys as (
  select fk.conrelid as relid, fk.conname, fk.convalidated,
         fk.confrelid::regclass::text as referenced_table,
         array(select a.attname from unnest(fk.conkey) with ordinality k(num,pos)
               join pg_catalog.pg_attribute a on a.attrelid=fk.conrelid and a.attnum=k.num
               order by k.pos) as columns,
         array(select x from unnest(fk.conkey) x order by x) as keys
  from pg_catalog.pg_constraint fk join relations r on r.oid=fk.conrelid
  where fk.contype='f' and fk.conparentid=0
), coverage as (
  -- For equality on every FK column their order in the index prefix can vary.
  -- INCLUDE columns never count. A partial predicate needs separate plan proof.
  select f.*, match.full_indexes, match.partial_indexes
  from foreign_keys f
  left join lateral (
    select array_agg(i.index_name order by i.index_name) filter(where not i.partial) as full_indexes,
           array_agg(i.index_name order by i.index_name) filter(where i.partial) as partial_indexes
    from indexes i
    where i.relid=f.relid and i.indisvalid and i.indisready and i.indislive
      and i.amname in ('btree','hash') and i.indnkeyatts>=cardinality(f.keys)
      and array(select k.num from unnest(i.indkey) with ordinality k(num,pos)
                where k.pos<=cardinality(f.keys) order by k.num)=f.keys
  ) match on true
), app_grants as (
  -- Table or column grants, conditional on schema access. These are not proof
  -- that RLS permits any row or that a schema is served by the API.
  select r.oid, a.rolname, cmd.name as command, cmd.code
  from relations r cross join pg_catalog.pg_roles a
  cross join (values ('SELECT','r'),('INSERT','a'),('UPDATE','w'),('DELETE','d')) cmd(name,code)
  where a.rolname in ('anon','authenticated')
    and pg_catalog.has_schema_privilege(a.oid,r.schema_name,'USAGE')
    and case when cmd.name='DELETE' then pg_catalog.has_table_privilege(a.oid,r.oid,cmd.name)
             else pg_catalog.has_any_column_privilege(a.oid,r.oid,cmd.name) end
), policy_counts as (
  -- PostgreSQL ORs permissive policies. Count overlaps only when the client
  -- role has the grant and the command and effective role match (including ALL).
  select g.oid,g.rolname,g.command,
         count(*) filter(where p.polpermissive) as permissive,
         count(*) filter(where not p.polpermissive) as restrictive
  from app_grants g left join pg_catalog.pg_policy p on p.polrelid=g.oid
    and p.polcmd::text in ('*',g.code)
    and exists(select from unnest(p.polroles) role_id
               where case when role_id=0 then true else pg_catalog.pg_has_role(g.rolname,role_id,'USAGE') end)
  group by g.oid,g.rolname,g.command
), report as (
  select 'table' as category, r.oid as relid, r.table_name::text as object_name,
    jsonb_build_object('has_pk',exists(select from indexes i where i.relid=r.oid and i.indisprimary and i.indisvalid),
      'partitioned',r.relkind='p','estimated_live_rows',r.n_live_tup,
      'last_analyze',greatest(r.last_analyze,r.last_autoanalyze),'rls',r.relrowsecurity,'forced',r.relforcerowsecurity,
      'policy_count',(select count(*) from pg_catalog.pg_policy p where p.polrelid=r.oid),
      'app_grants',coalesce((select jsonb_agg(jsonb_build_object('role',g.rolname,'command',g.command,
        'permissive',g.permissive,'restrictive',g.restrictive) order by g.rolname,g.command)
        from policy_counts g where g.oid=r.oid),'[]'::jsonb)) as details
  from relations r
  union all
  select 'foreign_key', c.relid, c.conname::text,
    jsonb_build_object('columns',c.columns,'target',c.referenced_table,'validated',c.convalidated,
      'coverage',case when c.full_indexes is not null then 'full_prefix'
                      when c.partial_indexes is not null then 'partial_only' else 'no_prefix' end,
      'full',c.full_indexes,'partial',c.partial_indexes)
  from coverage c
  union all
  select 'duplicate_candidate',i.relid,min(i.index_name::text),
    jsonb_build_object('indexes',array_agg(i.index_name order by i.index_name))
  from indexes i where i.indisvalid and i.indisready and i.indislive
  group by i.relid,i.shape having count(*)>1
  union all
  select 'index',i.relid,i.index_name::text,
    jsonb_build_object('method',i.amname,'valid',i.indisvalid and i.indisready and i.indislive,
      'unique',i.indisunique,'primary',i.indisprimary,'replica_identity',i.indisreplident,
      'clustered',i.indisclustered,'predicate',i.predicate,'bytes',pg_catalog.pg_relation_size(i.indexrelid),
      'scans',s.idx_scan,'last_scan',s.last_idx_scan,'tracking',current_setting('track_counts'),
      'database_stats_reset',d.stats_reset,
      'zero_scans',case when current_setting('track_counts')='on' then s.idx_scan=0 end,
      'constraints',array(select k.conname from pg_catalog.pg_constraint k where k.conindid=i.indexrelid order by k.conname))
  from indexes i left join pg_catalog.pg_stat_user_indexes s on s.indexrelid=i.indexrelid
  left join pg_catalog.pg_stat_database d on d.datname=current_database()
)
select report.category,r.schema_name,r.table_name,report.object_name,report.details
from report join relations r on r.oid=report.relid
order by 1,2,3,4;
