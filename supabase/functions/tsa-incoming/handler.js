// No user-supplied wallet, URL, amount or transaction number. All work originates in the SQL lease.
const ticketPattern=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const digits=/^[0-9]{1,32}$/;
function invalid(){throw Error('shape');}
function identifier(input) {
  if(typeof input!=='string'&&!Number.isSafeInteger(input))invalid();
  if(!digits.test(String(input)))invalid();
  return String(input);
}
function date(value,offset){
  if(typeof value!=='string'||!/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d(?:Z|[+-]\d\d:\d\d)?$/.test(value)) invalid();
  const local=value.substring(0,19).replace(' ','T');
  const stamp=Date.parse(local+'Z');
  if(!Number.isFinite(stamp)||new Date(stamp).toISOString().slice(0,19)!==local)invalid();
  const at=Date.parse(local+(value.slice(19)||offset));
  if(!Number.isFinite(at))invalid();
  return new Date(at).toISOString();
}
function parse(row,offset,lookup=false){
  if(!row||(!lookup||row.direction!=null)&&row.direction!=='incoming')invalid();
  // find_tx is incoming-only and its documented response omits direction.
  if(row.status!=null&&!['success','completed',1,'1'].includes(row.status))invalid();
  if(!['number','string'].includes(typeof row.amount)||!/^\d{1,12}(?:\.\d{1,2})?$/.test(String(row.amount))||Number(row.amount)<=0)invalid();
  if(typeof row.currency!=='string'||!/^[A-Z]{3,8}$/.test(row.currency))invalid();
  if(typeof row.account!=='string'||!/^[a-zA-Z0-9_-]{16,128}$/.test(row.account))invalid();
  if(row.note!==null&&(typeof row.note!=='string'||row.note.length>256))invalid();
  return {tx:identifier(row.tran_id),amount:String(row.amount),currency:row.currency,
    sender:row.account,note:row.note??'',at:date(row.datetime,offset)};
}
export function handler({rpc,env,request=fetch}) {
  return async (req)=>{
    const done=status=>new Response(null,{status,headers:{'cache-control':'no-store'}});
    if(req.method!=='POST')return done(405);
    const direct=req.headers.get('x-tsa-lookup');
    if(direct!==null&&req.headers.has('x-tsa-ticket'))return done(403);
    const ticket=direct??req.headers.get('x-tsa-ticket');
    if(!ticketPattern.test(ticket||''))return done(403);
    let work;
    try{work=await rpc('tsa_take',{p_ticket:ticket});}catch{return done(503);}
    if(!work?.lease)return done(403);
    const {wallet,lease,claims}=work;
    // The redeemed lease, never the caller, decides which operation can run.
    const lookup=work.lookup_only===true;
    let retry=30, payload;
    const key=env('TSA_API_KEY'), destination=env('TSA_ACCOUNT_ADDRESS');
    const offset=env('TSA_TIME_OFFSET');
    const get=async(tx)=>{
      const url=new URL('https://tsa-api.com/api/v1');
      url.searchParams.set('resource','shamcash');
      url.searchParams.set('action',tx?'find_tx':'logs');
      url.searchParams.set('account_address',wallet);
      if(tx)url.searchParams.set('tx',identifier(tx));
      const response=await request(url,{headers:{'X-Api-Key':key,Accept:'application/json'},redirect:'error',
        signal:AbortSignal.timeout(tx?4500:12000)});
      if(response.status===429){
        const body=await response.json().catch(()=>({}));
        const seconds=Number(body?.retry_after??response.headers.get('retry-after'));
        retry=Number.isFinite(seconds)&&seconds>0?Math.min(86400,Math.ceil(seconds)):60;
        throw Error('limited');
      }
      if(!response.ok)throw Error('provider');
      const body=await response.json();
      if(body?.success!==true||!body.data)invalid();
      return body.data;
    };
    try {
      if(!key||!destination||destination!==wallet||!/^([+-](0\d|1[0-4]):[0-5]\d|Z)$/.test(offset||''))throw Error('config');
      let rows=[];
      if(lookup){
        if(!Array.isArray(claims)||claims.length!==1)invalid();
      }else{
        const data=await get();
        if(data.account_address!==wallet||data.log_type!=='incoming'||!Array.isArray(data.items)||data.items.length>500)invalid();
        rows=data.items.map(row=>parse(row,offset));
      }
      const known=new Map(rows.map(row=>[row.tx,row]));
      if(known.size!==rows.length)invalid();
      const lookups=[];
      for(const tx of claims.slice(0,5)){
        if(known.get(tx)?.note){lookups.push({tx,row:known.get(tx)});continue;}
        // A lookup is requested only after an explicit forgotten-code claim.
        const match=await get(tx);
        if(match.found===false){lookups.push({tx,row:null});continue;}
        if(match.found!==true||match.account?.account_address!==wallet)invalid();
        const row=parse(match.transaction,offset,true);
        if(row.tx!==tx)invalid();
        if(known.has(tx)&&JSON.stringify(known.get(tx))!==JSON.stringify(row))invalid();
        lookups.push({tx,row});
      }
      payload={wallet,rows,lookups,...(lookup?{lookup_only:true}:{})};
    } catch(e) {
      payload={retry,error:e?.name==='TimeoutError'?'timeout':
        ['config','shape','limited'].includes(e?.message)?e.message:'provider'};
    }
    try{
      const committed=await rpc('tsa_finish',{p_lease:lease,p_data:payload});
      return done(committed&&!payload.error?204:503);
    }catch{return done(503);}
  };
}
