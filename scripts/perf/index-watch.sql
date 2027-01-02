-- PostgreSQL 17 / Supabase. One read-only snapshot, no application rows or query text.
with tables as materialized (
  select c.oid, format('%I.%I', n.nspname, c.relname) as name, s.n_live_tup as live
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid=c.relnamespace
  left join pg_catalog.pg_stat_user_tables s on s.relid=c.oid
  where n.nspname in ('public','naturecare_private','owner_private') and c.relkind in ('r','p')
), indexes as materialized (
  select i.*, t.name || '.' || quote_ident(x.relname) as name, s.idx_scan,
         i.indisvalid and i.indisready and i.indislive as usable, a.amname
  from tables t join pg_catalog.pg_index i on i.indrelid=t.oid
  join pg_catalog.pg_class x on x.oid=i.indexrelid
  join pg_catalog.pg_am a on a.oid=x.relam
  left join pg_catalog.pg_stat_user_indexes s on s.indexrelid=i.indexrelid
), fk as (
  -- Equality across every FK column allows reordered keys, never INCLUDE.
  select t.name || '.' || quote_ident(f.conname) as name, t.live,
    (select max(case when i.indpred is null then 2 else 1 end) from indexes i
     where i.indrelid=t.oid and i.usable and i.amname in ('btree','hash')
       and i.indnkeyatts >= cardinality(f.conkey)
       and i.indkey[0:cardinality(f.conkey)-1] @> f.conkey) as prefix
  from tables t join pg_catalog.pg_constraint f on f.conrelid=t.oid
  where f.contype='f' and f.conparentid=0
), findings as (
  select 'invalid' as kind, name from indexes where not usable
  union all select 'noPk', name from tables t where not exists (
    select from indexes i where i.indrelid=t.oid and i.indisprimary and i.usable)
  union all select 'noPrefix', name from fk where prefix is null
  union all select 'largeNoPrefix', name from fk where prefix is null and live>=1000
  union all select 'partialOnly', name from fk where prefix=1
  union all select 'zeroScans', name from indexes
    where usable and not indisunique and not indisexclusion and idx_scan=0
), statements as (
  select s.queryid::text || '/' || s.userid || '/' || s.toplevel as id,
         s.stats_since, s.calls, s.total_exec_time
  from extensions.pg_stat_statements s
  where s.dbid=(select oid from pg_catalog.pg_database where datname=current_database())
)
select json_build_object(
  'version',1, 'at',statement_timestamp(), 'database',current_database(),
  'track',current_setting('track_counts'), 'dbReset',d.stats_reset,
  'tables',(select count(*) from tables), 'indexes',(select count(*) from indexes),
  'findings',coalesce((select json_object_agg(kind,names)
      from (select kind,json_agg(name order by name) names from findings group by kind) g),'{}'),
  'hidden',(select count(*) from statements where id is null),
  'statements',coalesce((select json_object_agg(id,json_build_array(stats_since,calls,total_exec_time))
      from statements where id is not null),'{}')
) as snapshot
from pg_catalog.pg_stat_database d where d.datname=current_database();
