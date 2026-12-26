/* PostgREST as far as the apps need it, for the local previews (invest-preview.cjs, pricing-preview.cjs): functions with
 * named arguments, and plain reads of tables and views, on an in-process PostgreSQL. It uses nothing of Node, so the same
 * code also answers inside a browser. `become(role)` sets the role and the claims of the caller before each statement. */
function postgrest({db,become}){
 // ---- PostgREST: functions
 const functions=new Map();
 const describe=async name=>{
  if(!functions.has(name))functions.set(name,(await db.query(`select p.proretset as set,p.prorettype::regtype::text as ret,p.pronargdefaults as defaults,
    array(select n from unnest(p.proargnames,coalesce(p.proargmodes,array_fill('i'::"char",array[coalesce(array_length(p.proargnames,1),0)]))) u(n,m) where m in('i','b','v')) as names,
    array(select format_type(t,null) from unnest(p.proargtypes::oid[]) t) as types
   from pg_catalog.pg_proc p where p.pronamespace='public'::regnamespace and p.proname=$1`,[name])).rows);
  return functions.get(name);
 };
 const literal=(value,type)=>{
  if(value==null)return null;
  if(/^jsonb?$/.test(type))return JSON.stringify(value);
  if(type.endsWith('[]')&&Array.isArray(value))return '{'+value.map(e=>e==null?'NULL':'"'+String(e).replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"').join(',')+'}';
  return typeof value==='object'?JSON.stringify(value):String(value);
 };
 const rpc=async(name,body,role)=>{
  if(!/^[a-z_][a-z0-9_]*$/.test(name))throw Object.assign(Error('Invalid function name'),{code:'PGRST202',status:404});
  const keys=Object.keys(body||{});
  const fn=(await describe(name)).find(f=>keys.every(k=>f.names.includes(k))&&f.names.slice(0,f.names.length-f.defaults).every(n=>keys.includes(n)));
  if(!fn)throw Object.assign(Error(`Could not find the function public.${name}(${keys.join(', ')}) in the schema cache`),{code:'PGRST202',status:404});
  const args=keys.map((k,i)=>`"${k}" => ($${i+1}::text)::${fn.types[fn.names.indexOf(k)]}`).join(', ');
  const values=keys.map(k=>literal(body[k],fn.types[fn.names.indexOf(k)]));
  await become(role);
  if(fn.ret==='void'){await db.query(`select public.${name}(${args})`,values);return null;}
  const q=fn.set?`select coalesce(jsonb_agg(to_jsonb(f)),'[]'::jsonb) v from public.${name}(${args}) f`:`select to_jsonb(f) v from public.${name}(${args}) f`;
  return (await db.query(q,values)).rows[0]?.v??null;
 };

 // ---- PostgREST: plain table and view reads (select, filters, order, limit/offset, Range)
 const columns=new Map();
 const describeTable=async table=>{
  if(!columns.has(table))columns.set(table,new Map((await db.query(`select a.attname n,format_type(a.atttypid,a.atttypmod) t from pg_catalog.pg_attribute a
   where a.attrelid=to_regclass('public.'||quote_ident($1)) and a.attnum>0 and not a.attisdropped`,[table])).rows.map(r=>[r.n,r.t])));
  return columns.get(table);
 };
 const OPS={eq:'=',neq:'<>',gt:'>',gte:'>=',lt:'<',lte:'<=',like:'like',ilike:'ilike'};
 const read=async(table,url,headers,role)=>{
  if(!/^[a-z_][a-z0-9_]*$/.test(table))throw Object.assign(Error('Invalid relation'),{code:'PGRST205',status:404});
  const cols=await describeTable(table);
  if(!cols.size)throw Object.assign(Error(`Could not find the table public.${table} in the schema cache`),{code:'PGRST205',status:404});
  const column=c=>{if(!cols.has(c))throw Object.assign(Error(`column ${table}.${c} does not exist`),{code:'42703'});return '"'+c+'"';};
  // select=a,b,other(c,d): columns, and one level of a related table through the foreign key between the two.
  const parts=[];let depth=0,piece='';
  for(const ch of url.searchParams.get('select')||'*'){if(ch==='(')depth++;if(ch===')')depth--;if(ch===','&&!depth){parts.push(piece);piece='';}else piece+=ch;}
  parts.push(piece);
  const select=(await Promise.all(parts.map(c=>c.trim()).filter(Boolean).map(async c=>{
   const embed=/^([a-z_][a-z0-9_]*)\(([a-z0-9_,*\s]+)\)$/.exec(c);
   if(!embed)return c==='*'?`"${table}".*`:`"${table}".`+column(c);
   const other=embed[1],inner=await describeTable(other),wanted=embed[2].split(',').map(x=>x.trim());
   const list=wanted.map(x=>{if(x!=='*'&&!inner.has(x))throw Object.assign(Error(`column ${other}.${x} does not exist`),{code:'42703'});return x==='*'?'r.*':'r."'+x+'"';}).join(',');
   const fk=(await db.query(`select c.conrelid::regclass::text=('public.'||quote_ident($1))::regclass::text as forward,
      (select attname from pg_catalog.pg_attribute where attrelid=c.conrelid and attnum=c.conkey[1]) as from_col,
      (select attname from pg_catalog.pg_attribute where attrelid=c.confrelid and attnum=c.confkey[1]) as to_col
     from pg_catalog.pg_constraint c where c.contype='f' and array_length(c.conkey,1)=1
      and ((c.conrelid=to_regclass('public.'||quote_ident($1)) and c.confrelid=to_regclass('public.'||quote_ident($2)))
        or (c.conrelid=to_regclass('public.'||quote_ident($2)) and c.confrelid=to_regclass('public.'||quote_ident($1)))) limit 1`,[table,other])).rows[0];
   if(!fk)throw Object.assign(Error(`Could not find a relationship between '${table}' and '${other}'`),{code:'PGRST200'});
   return fk.forward
    ?`(select to_jsonb(x) from (select ${list} from public."${other}" r where r."${fk.to_col}"="${table}"."${fk.from_col}") x) as "${other}"`
    :`(select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) from (select ${list} from public."${other}" r where r."${fk.from_col}"="${table}"."${fk.to_col}") x) as "${other}"`;
  }))).join(',');
  const where=[],values=[];
  for(const [key,raw] of url.searchParams){
   if(['select','order','limit','offset','columns','on_conflict'].includes(key))continue;
   let value=raw,negate=false;if(value.startsWith('not.')){negate=true;value=value.slice(4);}
   const dot=value.indexOf('.'),op=value.slice(0,dot),operand=value.slice(dot+1),col=column(key),type=cols.get(key);
   let clause;
   if(op==='is')clause=`${col} is ${/^(null|true|false)$/.test(operand)?operand:'null'}`;
   else if(op==='in'){const items=operand.replace(/^\(|\)$/g,'').split(',').map(s=>s.replace(/^"|"$/g,''));
    clause=items.length?`${col} in (${items.map(v=>{values.push(v);return `($${values.length}::text)::${type}`;}).join(',')})`:'false';}
   else if(OPS[op]){values.push(/like/.test(op)?operand.replaceAll('*','%'):operand);clause=`${col} ${OPS[op]} ($${values.length}::text)::${/like/.test(op)?'text':type}`;}
   else throw Object.assign(Error('Unsupported filter in the local preview: '+key+'='+raw),{code:'PGRST100'});
   where.push(negate?`not (${clause})`:clause);
  }
  const order=(url.searchParams.get('order')||'').split(',').filter(Boolean).map(part=>{
   const [c,...mods]=part.split('.');return column(c)+(mods.includes('desc')?' desc':'')+(mods.includes('nullsfirst')?' nulls first':mods.includes('nullslast')?' nulls last':'');});
  let limit=url.searchParams.get('limit'),offset=url.searchParams.get('offset')||'0';
  const range=/^(\d+)-(\d*)$/.exec(headers.range||'');
  if(range){offset=range[1];if(range[2])limit=String(Number(range[2])-Number(range[1])+1);}
  if(!/^\d+$/.test(offset)||(limit!=null&&!/^\d+$/.test(limit)))throw Object.assign(Error('Invalid range'),{code:'PGRST103'});
  await become(role);
  const inner=`select ${select} from public."${table}"`+(where.length?' where '+where.join(' and '):'')+(order.length?' order by '+order.join(','):'')+(limit!=null?' limit '+limit:'')+' offset '+offset;
  const rows=(await db.query(`select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) v from (${inner}) t`,values)).rows[0].v;
  return {rows,offset:Number(offset)};
 };
 return {describe,rpc,read};
}
module.exports={postgrest};
